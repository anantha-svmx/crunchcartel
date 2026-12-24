// Runs the real migrations + seed in PGlite (Postgres in WASM) and checks the stock triggers,
// alerts and server functions against the same worked examples as lib/stock.test.ts.
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");

// The bits of Supabase the migrations rely on.
const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(auth.jwt()->>'sub', '')::uuid $$;
  create publication supabase_realtime;
`;

let db: PGlite;

async function fresh() {
  db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  const dir = join(ROOT, "migrations");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, f), "utf8"));
  }
  await db.exec(readFileSync(join(ROOT, "seed.sql"), "utf8"));
  await asOwner();
}

const asOwner = () =>
  db.exec(`select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","app_metadata":{"role":"owner"}}', false)`);
const asStranger = () => db.exec(`select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002"}', false)`);

const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const all = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

const count = (code: string, qty: number) => db.query("select set_stock_count($1, $2)", [code, qty]);
const portions = async (code: string) => (await one<{ p: number | null }>("select portions_possible($1) as p", [code])).p;
const item = (code: string) =>
  one<{ is_sold_out: boolean; stock_ok: boolean | null }>("select is_sold_out, stock_ok from menu_items where code = $1", [code]);
const openAlerts = () =>
  all<{ kind: string; menu_code: string | null; ingredient_code: string | null; message: string; swiggy_done: boolean; zomato_done: boolean }>(
    "select kind, menu_code, ingredient_code, message, swiggy_done, zomato_done from alerts where resolved_at is null order by id",
  );
const activate = (...codes: string[]) =>
  db.query("update menu_items set is_active = true, direct_price_paise = 10000 where code = any($1)", [codes]);

beforeEach(fresh, 60_000);

describe("setup", () => {
  it("starts with zero stock: tracked items sold out, no alerts", async () => {
    expect(await portions("CC001")).toBe(0);
    expect(await item("CC001")).toEqual({ is_sold_out: true, stock_ok: false });
    expect(await openAlerts()).toEqual([]);
  });

  it("seeds a default reorder level of 10 × the biggest use", async () => {
    // Popcorn: biggest use 150 g (CC001) → 1500 g.  Mayo: 30 g → 300 g.
    const rows = await all<{ code: string; reorder_level: string }>(
      "select code, reorder_level::text from ingredients where code in ('ING011','ING001') order by code",
    );
    expect(rows).toEqual([
      { code: "ING001", reorder_level: "300" },
      { code: "ING011", reorder_level: "1500" },
    ]);
  });
});

describe("worked example 1: Chicken Popcorn", () => {
  it("6 portions → on; wastage of mayo to 80 g → 2 portions → off + alert", async () => {
    await activate("CC001");
    await count("ING011", 1000);
    await count("ING001", 200);
    expect(await portions("CC001")).toBe(6);
    expect(await item("CC001")).toEqual({ is_sold_out: false, stock_ok: true });

    // Turning on from the zero-stock start raises an "ON" alert for the platforms.
    expect((await openAlerts()).map((a) => a.kind)).toEqual(["item_on"]);
    await db.exec("update alerts set swiggy_done = true, zomato_done = true where kind = 'item_on'");
    expect(await openAlerts()).toEqual([]);

    await db.query("select record_wastage('ING001', 120, 'Dropped tub')");
    expect(await portions("CC001")).toBe(2);
    expect(await item("CC001")).toEqual({ is_sold_out: true, stock_ok: false });

    const alerts = await openAlerts();
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ kind: "item_off", menu_code: "CC001", swiggy_done: false, zomato_done: false });
    expect(alerts[0].message).toBe("Turn OFF on Swiggy/Zomato: Chicken Popcorn (2 left, minimum 3)");
  });
});

describe("worked example 2: Sixer Combo", () => {
  it("4 portions → order of 2 deducts by recipe → 2 portions → off", async () => {
    await activate("CC030");
    for (const [code, qty] of [["ING002", 1100], ["ING011", 450], ["ING003", 2500], ["ING001", 1000]] as const) {
      await count(code, qty);
    }
    expect(await portions("CC030")).toBe(4);
    await db.exec("update alerts set swiggy_done = true, zomato_done = true");

    await db.query(`select record_order('swiggy', '[{"menu_code":"CC030","qty":2}]')`);

    const stock = await all<{ code: string; stock_qty: string }>(
      "select code, stock_qty::text from ingredients where code in ('ING002','ING011','ING003','ING001') order by code",
    );
    expect(Object.fromEntries(stock.map((s) => [s.code, s.stock_qty]))).toEqual({
      ING001: "940", ING002: "660", ING003: "2300", ING011: "250",
    });
    expect(await portions("CC030")).toBe(2);
    expect(await item("CC030")).toEqual({ is_sold_out: true, stock_ok: false });
    expect((await openAlerts()).filter((a) => a.menu_code === "CC030").map((a) => a.kind)).toEqual(["item_off"]);
  });

  it("voiding the order puts the stock back and cancels the unticked OFF alert", async () => {
    await activate("CC030");
    for (const [code, qty] of [["ING002", 1100], ["ING011", 450], ["ING003", 2500], ["ING001", 1000]] as const) {
      await count(code, qty);
    }
    await db.exec("update alerts set swiggy_done = true, zomato_done = true");
    const { id } = await one<{ id: number }>(`select record_order('direct', '[{"menu_code":"CC030","qty":2}]') as id`);
    await db.query("select void_order($1)", [id]);

    expect(await portions("CC030")).toBe(4);
    expect(await item("CC030")).toEqual({ is_sold_out: false, stock_ok: true });
    // Nothing was switched off on the platforms yet, so nothing needs switching back on.
    expect((await openAlerts()).filter((a) => a.menu_code === "CC030")).toEqual([]);
  });
});

describe("worked example 3: Veg Burger", () => {
  it("2 portions → off; purchase of 12 buns → 5 portions → on + alert", async () => {
    await activate("CC011");
    await count("ING014", 2);
    await count("ING015", 10);
    await count("ING017", 5);
    expect(await portions("CC011")).toBe(2);
    expect(await item("CC011")).toEqual({ is_sold_out: true, stock_ok: false });

    // Simulate: platforms were switched OFF earlier.
    await db.exec("update menu_items set stock_ok = false where code = 'CC011'");
    await db.exec("insert into alerts (kind, menu_code, message, swiggy_done, zomato_done) values ('item_off', 'CC011', 'x', true, true)");

    await db.query(`select add_purchase('[{"ingredient_code":"ING014","qty":12,"cost_paise":12000}]', 'Bakery')`);
    expect(await portions("CC011")).toBe(5);
    expect(await item("CC011")).toEqual({ is_sold_out: false, stock_ok: true });

    const alerts = (await openAlerts()).filter((a) => a.menu_code === "CC011");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ kind: "item_on", swiggy_done: false, zomato_done: false });
    expect(alerts[0].message).toBe("Turn ON on Swiggy/Zomato: Veg Burger (5 portions in stock)");
  });
});

describe("alert rules", () => {
  it("off → on with only Swiggy switched: the ON alert asks for Swiggy only", async () => {
    await activate("CC001");
    await count("ING011", 1000);
    await count("ING001", 200);
    await db.exec("update alerts set swiggy_done = true, zomato_done = true");

    await db.query("select record_wastage('ING001', 120, 'Spilt')"); // → off
    await db.exec("update alerts set swiggy_done = true where kind = 'item_off' and resolved_at is null");
    await count("ING001", 500); // → on before Zomato was switched

    const alerts = await openAlerts();
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ kind: "item_on", swiggy_done: false, zomato_done: true });
    const superseded = await one<{ n: number }>("select count(*)::int as n from alerts where resolution = 'superseded'");
    expect(superseded.n).toBe(1);
  });

  it("inactive items change website state but raise no platform alert", async () => {
    await count("ING011", 1000);
    await count("ING001", 200);
    expect(await item("CC001")).toEqual({ is_sold_out: false, stock_ok: true });
    expect((await openAlerts()).filter((a) => a.menu_code)).toEqual([]);
  });

  it("low stock: one alert when crossing the reorder level, cleared when restocked", async () => {
    await count("ING001", 1000); // above 300: is_low clears
    await db.query("select record_wastage('ING001', 700, 'Expired')"); // 300 → at the level → low
    let low = (await openAlerts()).filter((a) => a.kind === "low_stock");
    expect(low).toHaveLength(1);
    expect(low[0].message).toBe("Low stock: Eggless mayonnaise, 300 g left (reorder at 300 g)");

    await db.query("select record_wastage('ING001', 50, 'Expired')"); // still low: no second alert
    expect((await openAlerts()).filter((a) => a.kind === "low_stock")).toHaveLength(1);

    await db.query(`select add_purchase('[{"ingredient_code":"ING001","qty":1000}]')`);
    low = (await openAlerts()).filter((a) => a.kind === "low_stock");
    expect(low).toEqual([]);
  });

  it("raising min_portions re-checks every item", async () => {
    await activate("CC001");
    await count("ING011", 1000);
    await count("ING001", 200); // 6 portions
    await db.exec("update alerts set swiggy_done = true, zomato_done = true");
    await db.exec("update settings set min_portions = 7");
    expect(await item("CC001")).toEqual({ is_sold_out: true, stock_ok: false });
    expect((await openAlerts()).map((a) => a.kind)).toEqual(["item_off"]);
  });
});

describe("ledger and access", () => {
  it("every movement records the stock after it", async () => {
    await count("ING011", 1000);
    await db.query(`select record_order('zomato', '[{"menu_code":"CC001","qty":1}]')`);
    const rows = await all<{ kind: string; delta: string; stock_after: string }>(
      "select kind, delta::text, stock_after::text from stock_movements where ingredient_code = 'ING011' order by id",
    );
    expect(rows).toEqual([
      { kind: "count", delta: "1000", stock_after: "1000" },
      { kind: "order", delta: "-150", stock_after: "850" },
    ]);
  });

  it("rejects bad input", async () => {
    await expect(db.query("select record_wastage('ING001', 0, 'x')")).rejects.toThrow(/more than 0/);
    await expect(db.query("select record_wastage('ING001', 5, '  ')")).rejects.toThrow(/reason/);
    await expect(db.query("select set_stock_count('ING001', -1)")).rejects.toThrow(/0 or more/);
    await expect(db.query("select add_purchase('[]')")).rejects.toThrow(/at least one/);
  });

  it("non-owners cannot call the stock functions", async () => {
    await asStranger();
    await expect(db.query("select set_stock_count('ING001', 10)")).rejects.toThrow(/Owner only/);
    await expect(db.query(`select record_order('direct', '[{"menu_code":"CC001","qty":1}]')`)).rejects.toThrow(/Owner only/);
  });
});
