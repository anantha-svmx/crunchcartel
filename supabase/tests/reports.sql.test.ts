// Sales reports SQL: fee and cost stamping, report functions, payout reconciliation, peak hours,
// the daily summary and its job key, against the real migrations in PGlite.
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { costItem, type Data } from "../../lib/costing";
import { all, asStranger, asUnlockedOwner, freshDb, one, setClaims } from "./harness";

let db: PGlite;
beforeEach(async () => {
  db = await freshDb();
  await asUnlockedOwner(db);
}, 60_000);

const n = (v: unknown) => (v === null ? null : Number(v));

/** Partner order straight from an import (no stock needed for these tests). */
async function order(channel: string, ext: string | null, at: string, amount: number | null, lines: { menu_code: string; qty: number }[], status = "delivered") {
  const r = await one<{ r: { inserted: number } }>(db, "select import_orders($1, $2) as r", [
    channel,
    JSON.stringify([{ external_order_id: ext ?? `X-${Math.random()}`, ordered_at: at, amount_paise: amount, status, lines }]),
  ]);
  expect(r.r.inserted).toBe(1);
  return (await one<{ id: number }>(db, "select max(id) as id from orders")).id;
}

describe("fees stamped on each order", () => {
  it("worked example 1: Swiggy Rs 500 at 30% + 18% GST on commission → Rs 177 commission, Rs 323 net", async () => {
    await db.query("update settings set commission_gst_bps = 1800");
    const id = await order("swiggy", "SW-1", "2026-12-05T14:00:00Z", 50000, [{ menu_code: "CC001", qty: 2 }]);
    const o = await one<{ commission_paise: number; gateway_paise: number }>(db, "select commission_paise, gateway_paise from orders where id = $1", [id]);
    expect(o).toEqual({ commission_paise: 17700, gateway_paise: 0 }); // 500 × 30% × 1.18
    const r = await one<{ net_paise: number }>(db, "select net_paise from report_orders where id = $1", [id]);
    expect(r.net_paise).toBe(32300);
  });

  it("direct orders pay the gateway fee only, and a later rate change leaves old orders alone", async () => {
    const id = await order("direct", "D-1", "2026-12-05T14:00:00Z", 30000, [{ menu_code: "CC001", qty: 1 }]);
    await db.query("update channels set gateway_bps = 0 where code = 'direct'");
    const o = await one(db, "select commission_paise, gateway_paise from orders where id = $1", [id]);
    expect(o).toEqual({ commission_paise: 0, gateway_paise: 300 }); // 1% at the time
  });

  it("re-stamps when the amount is corrected", async () => {
    const id = await order("zomato", "ZO-1", "2026-12-05T14:00:00Z", 10000, [{ menu_code: "CC001", qty: 1 }]);
    await db.query("select import_orders('zomato', $1)", [JSON.stringify([{ external_order_id: "ZO-1", amount_paise: 20000, status: "delivered", lines: [] }])]);
    expect((await one(db, "select commission_paise from orders where id = $1", [id])).commission_paise).toBe(6000);
  });
});

describe("item cost", () => {
  it("matches the Costing screen (lib/costing.ts) for every seeded item", async () => {
    const data: Data = {
      items: await all(db, "select code, name, portion, benchmark_price_paise, direct_price_paise, swiggy_price_paise, zomato_price_paise from menu_items"),
      ingredients: (await all<Data["ingredients"][number]>(db, "select code, name, unit, pack_qty::float8 as pack_qty, pack_price_paise, is_minor from ingredients")),
      recipes: await all(db, "select menu_code, ingredient_code, qty::float8 as qty from recipes"),
      channels: await all(db, "select code, commission_bps, gateway_bps from channels"),
      settings: await one(db, "select * from settings"),
    };
    const sql = await all<{ code: string; food: number | null }>(db, "select code, item_food_cost_paise(code)::float8 as food from menu_items");
    let costed = 0;
    for (const r of sql) {
      const ts = costItem(data.items.find((i) => i.code === r.code)!, data).food;
      if (ts === null) expect(r.food).toBeNull();
      else {
        expect(r.food).toBeCloseTo(ts, 6);
        costed++;
      }
    }
    expect(costed).toBeGreaterThan(10);
  });

  it("stamps list price and unit cost on each line when ordered, and keeps them", async () => {
    await db.query("update menu_items set swiggy_price_paise = 13900 where code = 'CC001'");
    const id = await order("swiggy", "SW-2", "2026-12-05T14:00:00Z", 27800, [{ menu_code: "CC001", qty: 2 }]);
    const before = await one<{ list_price_paise: number; unit_cost_paise: number }>(db, "select list_price_paise, unit_cost_paise from order_lines where order_id = $1", [id]);
    expect(before.list_price_paise).toBe(13900);
    expect(before.unit_cost_paise).toBe(Math.round(Number((await one(db, "select item_food_cost_paise('CC001') as f")).f) + 1500 + 1000));

    await db.query("update ingredients set pack_price_paise = pack_price_paise * 2");
    await db.query("update menu_items set swiggy_price_paise = 99900 where code = 'CC001'");
    expect(await one(db, "select list_price_paise, unit_cost_paise from order_lines where order_id = $1", [id])).toEqual(before);
  });
});

describe("report_sales", () => {
  beforeEach(async () => {
    // IST day boundary: 2 Dec 00:30 IST is 1 Dec 19:00 UTC.
    await order("swiggy", "S1", "2026-12-01T18:00:00Z", 30000, [{ menu_code: "CC001", qty: 1 }]); // 1 Dec 23:30 IST
    await order("swiggy", "S2", "2026-12-01T19:00:00Z", 50000, [{ menu_code: "CC001", qty: 1 }]); // 2 Dec 00:30 IST
    await order("direct", "D1", "2026-12-02T08:00:00Z", 20000, [{ menu_code: "CC001", qty: 1 }]);
    await order("zomato", "Z1", "2026-12-08T08:00:00Z", 40000, [{ menu_code: "CC001", qty: 1 }]);
    await order("zomato", "Z2", "2026-12-08T09:00:00Z", 99900, [{ menu_code: "CC001", qty: 1 }], "cancelled");
  });

  it("groups by IST day and channel, leaving out cancelled orders", async () => {
    const rows = await all(db, "select period_start::text as d, channel, orders, gross_paise::int as g, net_paise::int as net, aov_paise from report_sales('2026-12-01', '2026-12-31', 'day')");
    expect(rows).toEqual([
      { d: "2026-12-01", channel: "swiggy", orders: 1, g: 30000, net: 21000, aov_paise: 30000 },
      { d: "2026-12-02", channel: "direct", orders: 1, g: 20000, net: 19800, aov_paise: 20000 },
      { d: "2026-12-02", channel: "swiggy", orders: 1, g: 50000, net: 35000, aov_paise: 50000 },
      { d: "2026-12-08", channel: "zomato", orders: 1, g: 40000, net: 28000, aov_paise: 40000 },
    ]);
  });

  it("weeks start on Monday; months on the 1st; the range is inclusive", async () => {
    const weeks = await all(db, "select period_start::text as d, sum(orders)::int as o from report_sales('2026-12-01', '2026-12-31', 'week') group by 1 order by 1");
    expect(weeks).toEqual([
      { d: "2026-11-30", o: 3 },
      { d: "2026-12-07", o: 1 },
    ]);
    const months = await all(db, "select period_start::text as d, sum(orders)::int as o from report_sales('2026-12-01', '2026-12-31', 'month') group by 1");
    expect(months).toEqual([{ d: "2026-12-01", o: 4 }]);
    expect((await all(db, "select * from report_sales('2026-12-02', '2026-12-02', 'day')")).length).toBe(2);
  });

  it("the daily / weekly / monthly views agree with the function", async () => {
    for (const g of ["daily", "weekly", "monthly"]) {
      const v = await one(db, `select sum(gross_paise)::int as g, sum(orders)::int as o from report_sales_${g}`);
      expect(v).toEqual({ g: 140000, o: 4 });
    }
  });
});

describe("report_items: worked example 2 (discount shared by menu value)", () => {
  it("splits a discounted order across its lines and adds up exactly", async () => {
    // Menu: CC001 Rs 109 ×2 + CC004 benchmark. Customer paid Rs 300 after a discount.
    const p4 = Number((await one(db, "select benchmark_price_paise as p from menu_items where code = 'CC004'")).p);
    await order("swiggy", "SW-9", "2026-12-05T14:00:00Z", 30000, [
      { menu_code: "CC001", qty: 2 },
      { menu_code: "CC004", qty: 1 },
    ]);
    const rows = await all<{ menu_code: string; qty: number; gross_paise: string; net_paise: string; margin_paise: string | null; cost_paise: string }>(
      db,
      "select * from report_items('2026-12-01', '2026-12-31') order by menu_code",
    );
    const list = 2 * 10900 + p4;
    expect(n(rows[0].gross_paise)).toBe(Math.round((30000 * 21800) / list));
    expect(n(rows[0].gross_paise)! + n(rows[1].gross_paise)!).toBe(30000);
    expect(n(rows[0].net_paise)! + n(rows[1].net_paise)!).toBe(21000);
    // Margin = net − cost.
    expect(n(rows[0].margin_paise)).toBe(n(rows[0].net_paise)! - n(rows[0].cost_paise)!);
  });

  it("leaves margin blank when an item's recipe isn't fully costed", async () => {
    await db.query("update recipes set qty = null where menu_code = 'CC001' and ingredient_code = 'ING011'");
    await order("direct", "D-9", "2026-12-05T14:00:00Z", 10900, [{ menu_code: "CC001", qty: 1 }]);
    const r = await one(db, "select margin_paise, uncosted_qty from report_items('2026-12-01', '2026-12-31')");
    expect(r).toEqual({ margin_paise: null, uncosted_qty: 1 });
  });
});

describe("payout reconciliation: worked example 3", () => {
  beforeEach(async () => {
    // Week of Mon 7 Dec: two Swiggy orders, Rs 400 + Rs 600 gross → Rs 700 expected (30% commission).
    await order("swiggy", "A", "2026-12-07T08:00:00Z", 40000, [{ menu_code: "CC001", qty: 1 }]);
    await order("swiggy", "B", "2026-12-13T08:00:00Z", 60000, [{ menu_code: "CC001", qty: 1 }]);
    await order("swiggy", "C", "2026-12-14T08:00:00Z", 10000, [{ menu_code: "CC001", qty: 1 }]); // next week
  });
  const add = (start: string, end: string, amount: number, channel = "swiggy") =>
    db.query("insert into settlements (channel, period_start, period_end, amount_paise) values ($1, $2, $3, $4)", [channel, start, end, amount]);

  it("flags a difference beyond RECON_TOL (default Rs 50), not one within it", async () => {
    await add("2026-12-07", "2026-12-13", 70000 - 4000); // Rs 40 short: within
    let s = await one(db, "select orders, expected_paise::int as e, actual_paise as a, diff_paise::int as d, flagged from report_settlements");
    expect(s).toEqual({ orders: 2, e: 70000, a: 66000, d: -4000, flagged: false });

    await db.query("update settlements set amount_paise = 70000 - 42000");
    s = await one(db, "select diff_paise::int as d, flagged from report_settlements");
    expect(s).toEqual({ d: -42000, flagged: true });

    await db.query("update settings set recon_tol_paise = 50000"); // owner raises tolerance to Rs 500
    expect((await one(db, "select flagged from report_settlements")).flagged).toBe(false);
  });

  it("lists days no statement covers as awaiting payout", async () => {
    await add("2026-12-07", "2026-12-13", 70000);
    expect(await all(db, "select day::text as d, channel, orders, expected_paise::int as e from report_unsettled")).toEqual([
      { d: "2026-12-14", channel: "swiggy", orders: 1, e: 7000 },
    ]);
  });

  it("refuses overlapping statements for the same platform, and direct-channel settlements", async () => {
    await add("2026-12-07", "2026-12-13", 70000);
    await expect(add("2026-12-13", "2026-12-19", 1000)).rejects.toThrow(/already covers/);
    await add("2026-12-13", "2026-12-19", 1000, "zomato"); // other platform is fine
    await expect(add("2026-12-01", "2026-12-02", 1000, "direct")).rejects.toThrow(/check/);
  });
});

describe("report_heatmap", () => {
  it("buckets by IST weekday (1 = Monday) and hour", async () => {
    await order("direct", "H1", "2026-12-07T14:45:00Z", 10000, [{ menu_code: "CC001", qty: 1 }]); // Mon 20:15 IST
    await order("swiggy", "H2", "2026-12-13T14:35:00Z", 20000, [{ menu_code: "CC001", qty: 1 }]); // Sun 20:05 IST
    await order("swiggy", "H3", "2026-12-13T14:59:00Z", 20000, [{ menu_code: "CC001", qty: 1 }]); // Sun 20:29 IST
    expect(await all(db, "select weekday, hour, channel, orders, gross_paise::int as g from report_heatmap('2026-12-01', '2026-12-31')")).toEqual([
      { weekday: 1, hour: 20, channel: "direct", orders: 1, g: 10000 },
      { weekday: 7, hour: 20, channel: "swiggy", orders: 2, g: 40000 },
    ]);
  });
});

describe("who can see reports", () => {
  beforeEach(async () => {
    await order("swiggy", "P1", "2026-12-05T14:00:00Z", 30000, [{ menu_code: "CC001", qty: 1 }]);
    await db.query("insert into settlements (channel, period_start, period_end, amount_paise) values ('swiggy', '2026-12-01', '2026-12-07', 1)");
  });

  async function asRole(role: "anon" | "authenticated", fn: () => Promise<void>) {
    await db.query(`set role ${role}`);
    try {
      await fn();
    } finally {
      await db.query("reset role");
    }
  }

  it("a signed-in non-owner, or an owner who hasn't entered the PIN, sees nothing", async () => {
    for (const who of [() => asStranger(db), () => setClaims(db, { session: "00000000-0000-0000-0000-0000000000ff" })]) {
      await who();
      await asRole("authenticated", async () => {
        expect(await all(db, "select * from report_sales('2026-12-01', '2026-12-31')")).toEqual([]);
        expect(await all(db, "select * from report_settlements")).toEqual([]);
        await expect(db.query("insert into settlements (channel, period_start, period_end, amount_paise) values ('zomato', '2026-12-01', '2026-12-07', 1)")).rejects.toThrow(
          /row-level security/,
        );
        await expect(db.query("select daily_summary('2026-12-05')")).rejects.toThrow(/Owner only/);
        await expect(db.query("select new_report_job_key()")).rejects.toThrow(/Owner only/);
      });
    }
  });

  it("the public (anon) can't read report views or call report functions", async () => {
    await asRole("anon", async () => {
      await expect(db.query("select * from report_orders")).rejects.toThrow(/permission denied/);
      await expect(db.query("select * from report_sales('2026-12-01', '2026-12-31')")).rejects.toThrow(/permission denied/);
      await expect(db.query("select * from settlements")).rejects.toThrow(/permission denied/);
    });
  });

  it("the unlocked owner sees it all", async () => {
    await asRole("authenticated", async () => {
      expect((await all(db, "select * from report_sales('2026-12-01', '2026-12-31')")).length).toBe(1);
      expect((await all(db, "select * from report_settlements")).length).toBe(1);
    });
  });
});

describe("daily summary and the job key", () => {
  beforeEach(async () => {
    await order("swiggy", "T1", "2026-12-20T08:00:00Z", 30000, [{ menu_code: "CC001", qty: 2 }]);
    await order("direct", "T2", "2026-12-20T14:30:00Z", 20000, [{ menu_code: "CC002", qty: 1 }]);
    await order("zomato", "T3", "2026-12-20T09:00:00Z", 15000, [{ menu_code: "CC001", qty: 1 }], "cancelled");
    await order("direct", "T0", "2026-12-13T08:00:00Z", 25000, [{ menu_code: "CC001", qty: 1 }]); // same day last week
  });

  it("adds up the day for the owner", async () => {
    const s = (await one<{ s: Record<string, unknown> }>(db, "select daily_summary('2026-12-20') as s")).s;
    expect(s).toMatchObject({
      day: "2026-12-20",
      orders: 2,
      gross_paise: 50000,
      fees_paise: 9000 + 200,
      net_paise: 40800,
      cancelled: 1,
      same_day_last_week_gross_paise: 25000,
      peak_hour: 13,
      top_items: [
        { name: "Chicken Popcorn", qty: 2 },
        { name: "Chicken Peri Peri Popcorn", qty: 1 },
      ],
    });
  });

  it("the job can read it only with the current key; the key is stored hashed", async () => {
    const key = (await one<{ k: string }>(db, "select new_report_job_key() as k")).k;
    expect(key).toMatch(/^[0-9a-f]{48}$/);
    expect((await one<{ h: string }>(db, "select key_hash as h from report_job_key")).h).not.toContain(key);

    await db.query("select set_config('request.jwt.claims', '', false)");
    await db.query("set role anon");
    try {
      expect((await one<{ s: { orders: number } }>(db, "select daily_summary_for_job($1, '2026-12-20') as s", [key])).s.orders).toBe(2);
      await expect(db.query("select daily_summary_for_job($1, '2026-12-20')", ["0".repeat(48)])).rejects.toThrow(/Invalid report job key/);
      await expect(db.query("select daily_summary_for_job(null, '2026-12-20')")).rejects.toThrow(/Invalid report job key/);
      await expect(db.query("select daily_summary('2026-12-20')")).rejects.toThrow(/permission denied/);
      await expect(db.query("select * from report_job_key")).rejects.toThrow(/permission denied/);
    } finally {
      await db.query("reset role");
    }

    await asUnlockedOwner(db);
    await db.query("select new_report_job_key()"); // replaced: the old key stops working
    await expect(db.query("select daily_summary_for_job($1, '2026-12-20')", [key])).rejects.toThrow(/Invalid report job key/);
  });
});

describe("dummy data script", () => {
  it("loads, reconciles as designed, and refuses to load twice", async () => {
    const sql = readFileSync(join(__dirname, "..", "samples", "dummy_sales.sql"), "utf8");
    await db.exec(sql);
    const flagged = await all(db, "select channel, period_start::text as d, diff_paise::int as diff from report_settlements where flagged order by 2, 1");
    expect(flagged).toEqual([
      { channel: "swiggy", d: "2026-11-30", diff: -42000 },
      { channel: "zomato", d: "2026-12-07", diff: 16500 },
    ]);
    expect((await all(db, "select distinct channel from report_unsettled where day between '2026-12-14' and '2026-12-20'")).length).toBe(2);
    expect(Number((await one(db, "select count(*) as c from stock_movements")).c)).toBe(0);
    await expect(db.exec(sql)).rejects.toThrow(/already loaded/);

    await db.exec("delete from settlements where reference like 'DUMMY-%'; delete from orders where note = '[dummy]';");
    expect(Number((await one(db, "select count(*) as c from orders")).c)).toBe(0);
  });
});
