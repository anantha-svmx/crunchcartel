// Order status flow, CSV import and the PIN lock, against the real migrations in PGlite.
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { buildImport, detectMapping, parseCsv, type MenuRef } from "../../lib/orders/csv";
import { all, asStranger, asUnlockedOwner, freshDb, one, setClaims } from "./harness";

let db: PGlite;
beforeEach(async () => {
  db = await freshDb();
  await asUnlockedOwner(db);
}, 60_000);

type Order = {
  id: number;
  status: string;
  amount_paise: number | null;
  accepted_at: string | null;
  preparing_at: string | null;
  ready_at: string | null;
  cancelled_at: string | null;
  source: string;
};
const getOrder = (id: number) =>
  one<Order>(db, "select id, status, amount_paise, accepted_at, preparing_at, ready_at, cancelled_at, source from orders where id = $1", [id]);
const stock = async (code: string) => Number((await one<{ q: string }>(db, "select stock_qty::text as q from ingredients where code = $1", [code])).q);
const create = async (channel: string, lines: object[], amount: number | null = null, ext: string | null = null) =>
  (await one<{ id: number }>(db, "select create_order($1, $2, $3, $4) as id", [channel, JSON.stringify(lines), amount, ext])).id;
const move = (id: number, status: string) => db.query("select set_order_status($1, $2)", [id, status]);

describe("create_order", () => {
  beforeEach(async () => {
    await db.query("select set_stock_count('ING011', 1000)"); // popcorn
    await db.query("update menu_items set direct_price_paise = 11900, swiggy_price_paise = 13900 where code = 'CC001'");
  });

  it("starts as New, prices from the channel and deducts stock", async () => {
    const id = await create("direct", [{ menu_code: "CC001", qty: 2 }]);
    expect(await getOrder(id)).toMatchObject({ status: "new", amount_paise: 23800, source: "app" });
    expect(await stock("ING011")).toBe(700);

    const sw = await create("swiggy", [{ menu_code: "CC001", qty: 1 }], null, "SW-77");
    expect((await getOrder(sw)).amount_paise).toBe(13900);
  });

  it("needs a partner order ID, and refuses one entered twice", async () => {
    await expect(create("zomato", [{ menu_code: "CC001", qty: 1 }], 15000)).rejects.toThrow(/Enter the Zomato order ID/);
    await create("zomato", [{ menu_code: "CC001", qty: 1 }], 15000, "ZO-1");
    await expect(create("zomato", [{ menu_code: "CC001", qty: 1 }], 15000, "ZO-1")).rejects.toThrow(/already entered/);
    // Same ID on another platform is a different order.
    await create("swiggy", [{ menu_code: "CC001", qty: 1 }], 15000, "ZO-1");
  });

  it("asks for the amount when an item has no price on that channel", async () => {
    await expect(create("zomato", [{ menu_code: "CC001", qty: 1 }], null, "ZO-2")).rejects.toThrow(/Enter the order amount/);
  });
});

describe("set_order_status", () => {
  it("stamps each status, allows one step back, and refuses bigger jumps back", async () => {
    const id = await create("direct", [{ menu_code: "CC001", qty: 1 }], 11900);
    await move(id, "accepted");
    await move(id, "preparing");
    let o = await getOrder(id);
    expect(o.status).toBe("preparing");
    expect(o.accepted_at).not.toBeNull();
    expect(o.preparing_at).not.toBeNull();

    await move(id, "accepted"); // undo a mis-tap
    o = await getOrder(id);
    expect(o).toMatchObject({ status: "accepted", preparing_at: null });
    expect(o.accepted_at).not.toBeNull();

    await move(id, "ready"); // forward jump is fine
    await expect(move(id, "new")).rejects.toThrow(/Can't move order/);
  });

  it("cancel before prep returns stock; cancel during prep does not", async () => {
    await db.query("select set_stock_count('ING011', 1000)");
    const a = await create("direct", [{ menu_code: "CC001", qty: 1 }], 11900);
    const b = await create("direct", [{ menu_code: "CC001", qty: 1 }], 11900);
    expect(await stock("ING011")).toBe(700);

    await move(a, "accepted");
    await move(a, "cancelled");
    expect(await stock("ING011")).toBe(850); // a's 150 g back

    await move(b, "preparing");
    await move(b, "cancelled");
    expect(await stock("ING011")).toBe(850); // b was being cooked: used
    expect((await getOrder(b)).cancelled_at).not.toBeNull();
  });

  it("delivered and cancelled are final", async () => {
    const id = await create("direct", [{ menu_code: "CC001", qty: 1 }], 11900);
    await move(id, "delivered");
    await expect(move(id, "cancelled")).rejects.toThrow(/already delivered/);
    const c = await create("direct", [{ menu_code: "CC001", qty: 1 }], 11900);
    await move(c, "cancelled");
    await expect(move(c, "accepted")).rejects.toThrow(/is cancelled/);
  });
});

describe("import_orders with the sample CSV", () => {
  const sampleOrders = async () => {
    const menu = await all<MenuRef>(db, "select code, name from menu_items");
    const rows = parseCsv(readFileSync(join(__dirname, "../../public/samples/partner-orders-sample.csv"), "utf8"));
    const built = buildImport(rows, detectMapping(rows[0]), menu);
    expect(built.errors).toEqual([]);
    return built.orders;
  };
  const runImport = async (orders: object[]) =>
    (await one<{ r: Record<string, number> }>(db, "select import_orders('swiggy', $1) as r", [JSON.stringify(orders)])).r;

  it("inserts new orders, deducts stock except for cancelled ones, and is safe to re-run", async () => {
    await db.query("select set_stock_count('ING007', 1000)"); // strips: only in cancelled SAMPLE-1003
    await db.query("select set_stock_count('ING002', 1000)"); // wings: SAMPLE-1002 (4 × 220) + SAMPLE-1005 (220)
    const orders = await sampleOrders();

    expect(await runImport(orders)).toEqual({ inserted: 5, updated: 0, unchanged: 0 });
    expect(await stock("ING007")).toBe(1000);
    expect(await stock("ING002")).toBe(1000 - 880 - 220);

    const rows = await all<{ external_order_id: string; status: string; source: string; delivered_at: string | null }>(
      db,
      "select external_order_id, status, source, delivered_at::text from orders order by external_order_id",
    );
    expect(rows.map((r) => [r.external_order_id, r.status])).toEqual([
      ["SAMPLE-1001", "delivered"],
      ["SAMPLE-1002", "delivered"],
      ["SAMPLE-1003", "cancelled"],
      ["SAMPLE-1004", "delivered"],
      ["SAMPLE-1005", "delivered"],
    ]);
    expect(rows.every((r) => r.source === "import")).toBe(true);

    // Same file again: nothing changes, nothing deducted twice.
    expect(await runImport(orders)).toEqual({ inserted: 0, updated: 0, unchanged: 5 });
    expect(await stock("ING002")).toBe(1000 - 880 - 220);
  });

  it("updates an order that was quick-entered earlier without deducting stock again", async () => {
    await db.query("select set_stock_count('ING002', 2000)");
    const id = await create("swiggy", [{ menu_code: "CC030", qty: 4 }], 100000, "SAMPLE-1002");
    const afterQuickEntry = await stock("ING002");

    const result = await runImport(await sampleOrders());
    expect(result).toEqual({ inserted: 4, updated: 1, unchanged: 0 });
    expect(await getOrder(id)).toMatchObject({ status: "delivered", amount_paise: 119600, source: "app" });
    expect(await stock("ING002")).toBe(afterQuickEntry - 220); // only SAMPLE-1005's wings
  });

  it("a CSV saying Cancelled cancels a quick-entered New order and returns its stock", async () => {
    await db.query("select set_stock_count('ING007', 1000)");
    const id = await create("swiggy", [{ menu_code: "CC004", qty: 1 }], 24800, "SAMPLE-1003");
    expect(await stock("ING007")).toBe(820);
    await runImport(await sampleOrders());
    expect((await getOrder(id)).status).toBe("cancelled");
    expect(await stock("ING007")).toBe(1000);
  });

  it("rejects the whole file if a row is bad", async () => {
    const orders = await sampleOrders();
    orders[2] = { ...orders[2], lines: [{ menu_code: "NOPE", qty: 1 }] };
    await expect(runImport(orders)).rejects.toThrow();
    expect((await one<{ n: number }>(db, "select count(*)::int as n from orders")).n).toBe(0);
  });
});

describe("PIN lock", () => {
  const status = async () => (await one<{ s: Record<string, unknown> }>(db, "select pin_status() as s")).s;
  const unlock = async (pin: string) => (await one<{ r: Record<string, unknown> }>(db, "select unlock_with_pin($1) as r", [pin])).r;
  const ownerSees = async () => (await one<{ n: number }>(db, "select count(*)::int as n from ingredients")).n;

  beforeEach(async () => {
    await db.exec("delete from owner_unlocks");
  });

  it("first PIN can be set from any owner session and unlocks it", async () => {
    await setClaims(db, { passwordLoginSecondsAgo: 86_400 });
    expect(await status()).toMatchObject({ has_pin: false, unlocked: false, can_set_pin: true });
    await db.query("select set_owner_pin('4321')");
    expect(await status()).toMatchObject({ has_pin: true, unlocked: true, can_set_pin: false });
  });

  it("owner functions refuse a locked session", async () => {
    await setClaims(db);
    await db.query("select set_owner_pin('4321')");
    await db.query("select lock_owner()");
    expect(await status()).toMatchObject({ unlocked: false });
    await expect(db.query("select set_stock_count('ING001', 5)")).rejects.toThrow(/Owner only/);

    expect(await unlock("4321")).toEqual({ ok: true });
    await db.query("select set_stock_count('ING001', 5)");
  });

  it("locks for 15 minutes after 5 wrong PINs, even with the right one", async () => {
    await setClaims(db);
    await db.query("select set_owner_pin('4321')");
    await db.query("select lock_owner()");
    expect(await unlock("0000")).toEqual({ ok: false, attempts_left: 4 });
    for (let i = 0; i < 3; i++) await unlock("0000");
    const fifth = await unlock("0000");
    expect(fifth).toMatchObject({ ok: false, attempts_left: 0 });
    expect(fifth.locked_until).toBeTruthy();
    expect(await unlock("4321")).toMatchObject({ ok: false, attempts_left: 0 });
    expect(await status()).toMatchObject({ unlocked: false });
  });

  it("changing the PIN needs a password sign-in within 10 minutes", async () => {
    await setClaims(db);
    await db.query("select set_owner_pin('4321')");
    await expect(db.query("select set_owner_pin('9999')")).rejects.toThrow(/sign in with your password/);

    await setClaims(db, { passwordLoginSecondsAgo: 60 });
    expect(await status()).toMatchObject({ can_set_pin: true });
    await db.query("select set_owner_pin('9999')");
    await db.query("select lock_owner()");
    expect(await unlock("4321")).toMatchObject({ ok: false });
    expect(await unlock("9999")).toEqual({ ok: true });
  });

  it("rejects PINs that aren't 4–8 digits", async () => {
    await setClaims(db);
    for (const bad of ["123", "123456789", "12a4", ""]) {
      await expect(db.query("select set_owner_pin($1)", [bad])).rejects.toThrow(/4 to 8 digits/);
    }
  });

  it("row-level security hides owner data from a locked session", async () => {
    await setClaims(db);
    await db.query("select set_owner_pin('4321')");
    await db.exec("set role authenticated"); // tests normally run as superuser, which skips RLS
    try {
      expect(await ownerSees()).toBe(29);
      await db.query("select lock_owner()");
      expect(await ownerSees()).toBe(0);
      expect((await one<{ n: number }>(db, "select count(*)::int as n from orders")).n).toBe(0);
      await expect(db.query("select * from owner_pins")).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
  });

  it("an unlock belongs to one device session", async () => {
    await setClaims(db);
    await db.query("select set_owner_pin('4321')");
    expect((await one<{ ok: boolean }>(db, "select is_owner() as ok")).ok).toBe(true);
    await setClaims(db, { session: "00000000-0000-0000-0000-0000000000c3" });
    expect((await one<{ ok: boolean }>(db, "select is_owner() as ok")).ok).toBe(false);
  });

  it("non-owners get nothing", async () => {
    await asStranger(db);
    await expect(db.query("select pin_status()")).rejects.toThrow(/Owner only/);
    await expect(db.query("select set_owner_pin('4321')")).rejects.toThrow(/Owner only/);
  });
});
