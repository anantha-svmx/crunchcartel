// Feedback capture and analysis, against the real migrations in PGlite: order codes, the customer
// submission function, consent and phone rules, the low-rating alert, partner reviews typed in by the
// owner, who can see what, the weekly rows (no phone numbers) and the phone purge.
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { all, asStranger, asUnlockedOwner, freshDb, one, setClaims } from "./harness";

let db: PGlite;
beforeEach(async () => {
  db = await freshDb();
  await asUnlockedOwner(db);
}, 60_000);

/** An order straight from an import; returns its id and feedback code. */
async function order(channel: "swiggy" | "zomato", ext: string, lines = [{ menu_code: "CC001", qty: 1 }], amount = 30000) {
  await db.query("select import_orders($1, $2)", [channel, JSON.stringify([{ external_order_id: ext, ordered_at: "2026-12-05T14:00:00Z", amount_paise: amount, status: "delivered", lines }])]);
  return one<{ id: number; feedback_code: string }>(db, "select id, feedback_code from orders where channel = $1 and external_order_id = $2", [channel, ext]);
}
async function directOrder(lines = [{ menu_code: "CC001", qty: 1 }]) {
  const id = (await one<{ id: number }>(db, "select create_order('direct', $1, 11900) as id", [JSON.stringify(lines)])).id;
  return one<{ id: number; feedback_code: string }>(db, "select id, feedback_code from orders where id = $1", [id]);
}

async function asRole<T>(role: "anon" | "authenticated", fn: () => Promise<T>): Promise<T> {
  await db.query(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.query("reset role");
  }
}
const submit = (args: { code?: string | null; rating?: number; aspects?: number[]; message?: string | null; phone?: string | null; consent?: boolean; channel?: string | null }) =>
  one<{ r: Record<string, unknown> }>(db, "select submit_feedback($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) as r", [
    args.code ?? null,
    args.rating ?? 4,
    args.aspects?.[0] ?? null,
    args.aspects?.[1] ?? null,
    args.aspects?.[2] ?? null,
    args.aspects?.[3] ?? null,
    args.aspects?.[4] ?? null,
    args.message ?? null,
    args.phone ?? null,
    args.consent ?? false,
    args.channel ?? null,
  ]).then((x) => x.r);
const asAnonSubmit = (args: Parameters<typeof submit>[0]) => asRole("anon", () => submit(args));

describe("order codes (the sticker link)", () => {
  it("gives every order its own random 12-character code, including old orders", async () => {
    const a = await order("swiggy", "S1");
    const b = await order("zomato", "Z1");
    const d = await directOrder();
    for (const o of [a, b, d]) expect(o.feedback_code).toMatch(/^[0-9a-f]{12}$/);
    expect(new Set([a.feedback_code, b.feedback_code, d.feedback_code]).size).toBe(3);
  });

  it("is not readable by the public", async () => {
    await order("swiggy", "S1");
    await asRole("anon", async () => {
      await expect(db.query("select feedback_code from orders")).rejects.toThrow(/permission denied/);
    });
  });
});

describe("customer submission through the sticker", () => {
  it("links the rating to the order, its channel and its items", async () => {
    const o = await order("swiggy", "SW-1", [
      { menu_code: "CC001", qty: 2 },
      { menu_code: "CC010", qty: 1 },
    ]);
    const r = await asAnonSubmit({ code: o.feedback_code, rating: 4, aspects: [5, 2, 3, 4, 4], message: "  tasty but soggy  " });
    expect(r).toMatchObject({ rating: 4, source: "qr", channel: "swiggy", has_phone: false, order_ref: "SW-1", items: ["Chicken Popcorn", "Loaded Fries"] });

    const f = await one(db, "select order_id, source, channel, taste, crispiness, temperature, packaging, portion, message from feedback");
    expect(f).toEqual({ order_id: o.id, source: "qr", channel: "swiggy", taste: 5, crispiness: 2, temperature: 3, packaging: 4, portion: 4, message: "tasty but soggy" });
    expect((await all(db, "select menu_code from feedback_items order by 1")).map((x) => x.menu_code)).toEqual(["CC001", "CC010"]);
  });

  it("a direct (WhatsApp) order is channel 'direct'", async () => {
    const o = await directOrder();
    expect((await asAnonSubmit({ code: o.feedback_code, rating: 5 })).channel).toBe("direct");
  });

  it("takes one rating per order: the second scan is told so and nothing is added", async () => {
    const o = await order("zomato", "ZO-1");
    await asAnonSubmit({ code: o.feedback_code, rating: 5 });
    expect(await asAnonSubmit({ code: o.feedback_code, rating: 1, message: "changed my mind" })).toEqual({ duplicate: true });
    expect(Number((await one(db, "select count(*) c from feedback")).c)).toBe(1);
    expect(Number((await one(db, "select count(*) c from alerts")).c)).toBe(0); // the 1-star never got in
  });

  it("treats an unknown code as plain website feedback", async () => {
    const r = await asAnonSubmit({ code: "ffffffffffff", rating: 3, channel: "zomato" });
    expect(r).toMatchObject({ source: "website", channel: "zomato" });
    expect((await one(db, "select order_id from feedback")).order_id).toBeNull();
  });

  it("without a code, the channel is whatever the customer says, if valid", async () => {
    expect((await asAnonSubmit({ rating: 3, channel: "uber" })).channel).toBeNull();
    expect((await asAnonSubmit({ rating: 3, channel: "direct" })).channel).toBe("direct");
  });

  it("refuses a missing or out-of-range overall rating", async () => {
    for (const rating of [0, 6]) await expect(asAnonSubmit({ rating })).rejects.toThrow(/rating from 1 to 5/);
    await expect(asRole("anon", () => db.query("select submit_feedback()"))).rejects.toThrow(/rating from 1 to 5/);
    await expect(asAnonSubmit({ rating: 3, aspects: [9] })).rejects.toThrow(/check/); // a quick rating of 9
  });

  it("caps no-code submissions at 30 an hour, but never blocks a real order", async () => {
    await db.query("insert into feedback (source, rating) select 'website', 3 from generate_series(1, 30)");
    await expect(asAnonSubmit({ rating: 3 })).rejects.toThrow(/Too many/);
    const o = await order("swiggy", "SW-9");
    expect(await asAnonSubmit({ code: o.feedback_code, rating: 4 })).toMatchObject({ source: "qr" });
  });
});

describe("minimal personal data: phone and consent", () => {
  it("stores a number only with consent, and keeps no name", async () => {
    await expect(asAnonSubmit({ rating: 5, phone: "9876543210" })).rejects.toThrow(/Tick the box/);
    await expect(asAnonSubmit({ rating: 5, phone: "9876543210", consent: false })).rejects.toThrow(/Tick the box/);
    expect(Number((await one(db, "select count(*) c from feedback")).c)).toBe(0);

    const r = await asAnonSubmit({ rating: 5, phone: "9876543210", consent: true });
    expect(r.has_phone).toBe(true);
    expect(await one(db, "select phone, phone_consent, name from feedback")).toEqual({ phone: "9876543210", phone_consent: true, name: null });
  });

  it("consent without a number stores nothing", async () => {
    await asAnonSubmit({ rating: 5, consent: true });
    expect(await one(db, "select phone, phone_consent from feedback")).toEqual({ phone: null, phone_consent: false });
  });

  it("only takes a 10-digit Indian mobile", async () => {
    for (const phone of ["12345", "5876543210", "98765432101", "98765abcde"]) {
      await expect(asAnonSubmit({ rating: 5, phone, consent: true })).rejects.toThrow(/10-digit mobile/);
    }
  });

  it("the table itself refuses a number without consent, however it got there", async () => {
    await expect(db.query("insert into feedback (source, rating, phone) values ('website', 3, '9876543210')")).rejects.toThrow(/feedback_phone_needs_consent/);
  });

  it("wipes numbers older than the retention period, and only those", async () => {
    await db.query(`insert into feedback (source, rating, phone, phone_consent, created_at) values
      ('website', 3, '9876543210', true, now() - interval '40 days'),
      ('website', 3, '9876543211', true, now() - interval '5 days')`);
    expect(Number((await one(db, "select purge_feedback_phones_data(30) as n")).n)).toBe(1);
    expect(await all(db, "select phone, phone_consent from feedback order by created_at")).toEqual([
      { phone: null, phone_consent: false },
      { phone: "9876543211", phone_consent: true },
    ]);
    await expect(db.query("select purge_feedback_phones_data(0)")).rejects.toThrow(/1 to 365/);
  });
});

describe("alert on a rating of 2 or less", () => {
  it("raises one, naming channel, order and comment", async () => {
    const o = await order("swiggy", "SW-77");
    await asAnonSubmit({ code: o.feedback_code, rating: 1, message: "cold and soggy" });
    const a = await one(db, "select kind, message, feedback_id is not null as linked, resolved_at from alerts");
    expect(a).toEqual({ kind: "low_rating", message: '1-star feedback on Swiggy (order SW-77): "cold and soggy"', linked: true, resolved_at: null });
  });

  it("2 raises one, 3 does not, and the owner can mark it handled", async () => {
    await asAnonSubmit({ rating: 3 });
    expect(Number((await one(db, "select count(*) c from alerts")).c)).toBe(0);
    await asAnonSubmit({ rating: 2, channel: "direct" });
    expect((await one(db, "select message from alerts")).message).toBe("2-star feedback on WhatsApp");

    await asRole("authenticated", async () => {
      await db.query("update alerts set resolved_at = now(), resolution = 'done' where kind = 'low_rating'");
    });
    expect((await one(db, "select resolution from alerts")).resolution).toBe("done");
  });

  it("does not close itself the way the item checklist does", async () => {
    await asAnonSubmit({ rating: 1 });
    await db.query("update alerts set swiggy_done = true, zomato_done = true");
    expect((await one(db, "select resolved_at from alerts")).resolved_at).toBeNull();
  });

  it("deleting the feedback removes its alert", async () => {
    await asAnonSubmit({ rating: 1 });
    await db.query("delete from feedback");
    expect(Number((await one(db, "select count(*) c from alerts")).c)).toBe(0);
  });

  it("other alert kinds still obey their own rules", async () => {
    await expect(db.query("insert into alerts (kind, message) values ('low_rating', 'x')")).rejects.toThrow(/alerts_target_check/);
    await expect(db.query("insert into alerts (kind, menu_code, message) values ('low_stock', 'CC001', 'x')")).rejects.toThrow(/alerts_target_check/);
    await db.query("insert into alerts (kind, menu_code, message) values ('item_off', 'CC001', 'x')");
  });
});

describe("Swiggy / Zomato reviews typed in by the owner", () => {
  const add = (args: unknown[]) => one<{ id: string }>(db, "select add_partner_review($1, $2, $3, $4, $5, $6) as id", args).then((x) => x.id);

  it("links to the order by its partner ID and takes its items", async () => {
    const o = await order("swiggy", "SW-5", [{ menu_code: "CC010", qty: 1 }]);
    await add(["swiggy", 2, "fries were limp", "2026-12-06", "SW-5", null]);
    expect(await one(db, "select source, channel, rating, message, order_id from feedback")).toEqual({ source: "swiggy", channel: "swiggy", rating: 2, message: "fries were limp", order_id: o.id });
    expect((await all(db, "select menu_code from feedback_items")).map((x) => x.menu_code)).toEqual(["CC010"]);
    expect(Number((await one(db, "select count(*) c from alerts where kind = 'low_rating'")).c)).toBe(1);
  });

  it("an order we never entered still counts, with the items the owner picked", async () => {
    await add(["zomato", 5, null, null, "ZO-NEW", ["CC001", "CC017"]]);
    expect((await all(db, "select menu_code from feedback_items order by 1")).map((x) => x.menu_code)).toEqual(["CC001", "CC017"]);
    expect((await one(db, "select order_id from feedback")).order_id).toBeNull();
  });

  it("a review needs no order and no items at all", async () => {
    await add(["swiggy", 4, "nice", null, null, null]);
    expect(Number((await one(db, "select count(*) c from feedback_items")).c)).toBe(0);
  });

  it("is dated by the review date (noon IST), never in the future", async () => {
    await add(["swiggy", 4, null, "2026-12-06", null, null]);
    expect((await one(db, "select (created_at at time zone 'Asia/Kolkata')::text as t from feedback")).t).toBe("2026-12-06 12:00:00");
    await add(["swiggy", 4, null, "2099-01-01", null, null]);
    expect(Number((await one(db, "select count(*) c from feedback where created_at > now()")).c)).toBe(0);
  });

  it("won't enter the same platform review of an order twice, but a QR scan of it is separate", async () => {
    const o = await order("swiggy", "SW-6");
    await add(["swiggy", 4, null, null, "SW-6", null]);
    await expect(add(["swiggy", 5, null, null, "SW-6", null])).rejects.toThrow(/already entered/);
    expect(await asAnonSubmit({ code: o.feedback_code, rating: 5 })).toMatchObject({ source: "qr" });
  });

  it("only for Swiggy or Zomato, with a rating from 1 to 5", async () => {
    await expect(add(["direct", 4, null, null, null, null])).rejects.toThrow(/Swiggy or Zomato/);
    await expect(add(["swiggy", 0, null, null, null, null])).rejects.toThrow(/1 to 5/);
  });

  it("is for the unlocked owner only", async () => {
    await asStranger(db);
    await expect(asRole("authenticated", () => add(["swiggy", 4, null, null, null, null]))).rejects.toThrow(/Owner only/);
    await asRole("anon", async () => {
      await expect(db.query("select add_partner_review('swiggy', 4)")).rejects.toThrow(/permission denied/);
    });
  });
});

describe("who can read feedback", () => {
  beforeEach(async () => {
    const o = await order("swiggy", "SW-1");
    await asAnonSubmit({ code: o.feedback_code, rating: 4, phone: "9876543210", consent: true, message: "nice" });
  });

  it("the public can submit but can't read, change or delete anything", async () => {
    await asRole("anon", async () => {
      for (const sql of ["select * from feedback", "select * from feedback_items", "update feedback set rating = 1", "delete from feedback", "insert into feedback (rating) values (3)"]) {
        await expect(db.query(sql)).rejects.toThrow(/permission denied/);
      }
      await expect(db.query("select * from feedback_rows('2026-01-01', '2026-12-31')")).rejects.toThrow(/permission denied/);
    });
  });

  it("an owner who hasn't entered the PIN, or a signed-in stranger, sees nothing", async () => {
    for (const who of [() => asStranger(db), () => setClaims(db, { session: "00000000-0000-0000-0000-0000000000ff" })]) {
      await who();
      await asRole("authenticated", async () => {
        expect(await all(db, "select * from feedback")).toEqual([]);
        expect(await all(db, "select * from feedback_items")).toEqual([]);
        await expect(db.query("select feedback_rows('2026-01-01', '2026-12-31')")).rejects.toThrow(/Owner only/);
      });
    }
  });

  it("the unlocked owner sees the phone, can mark a coupon sent, and can change nothing else", async () => {
    await asRole("authenticated", async () => {
      expect((await one(db, "select phone from feedback")).phone).toBe("9876543210");
      await db.query("update feedback set coupon_sent_at = now()");
      await expect(db.query("update feedback set rating = 1")).rejects.toThrow(/permission denied/);
      await expect(db.query("update feedback set phone = '9000000000'")).rejects.toThrow(/permission denied/);
    });
    expect((await one(db, "select coupon_sent_at is not null as sent from feedback")).sent).toBe(true);
  });
});

describe("rows for the weekly analysis", () => {
  beforeEach(async () => {
    const o = await order("swiggy", "SW-1", [{ menu_code: "CC010", qty: 1 }]);
    // 5 Dec 20:00 UTC is 6 Dec 01:30 IST.
    await db.query("update orders set ordered_at = '2026-12-05T10:00:00Z' where id = $1", [o.id]);
    await asAnonSubmit({ code: o.feedback_code, rating: 2, aspects: [4, 1, 2, 5, 5], message: "soggy", phone: "9876543210", consent: true });
    await db.query("update feedback set created_at = '2026-12-05T20:00:00Z'");
  });

  it("have no phone numbers, and the IST day", async () => {
    const rows = (await one<{ r: Record<string, unknown>[] }>(db, "select feedback_rows('2026-12-06', '2026-12-06') as r")).r;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      day: "2026-12-06",
      source: "qr",
      channel: "swiggy",
      rating: 2,
      taste: 4,
      crispiness: 1,
      temperature: 2,
      packaging: 5,
      portion: 5,
      message: "soggy",
      items: [{ code: "CC010", name: "Loaded Fries" }],
    });
    expect(JSON.stringify(rows)).not.toMatch(/9876543210|phone/);
    expect((await one<{ r: unknown[] }>(db, "select feedback_rows('2026-12-05', '2026-12-05') as r")).r).toEqual([]);
  });

  it("are reachable by the weekly job only with the current key", async () => {
    const key = (await one<{ k: string }>(db, "select new_report_job_key() as k")).k;
    await db.query("select set_config('request.jwt.claims', '', false)");
    await asRole("anon", async () => {
      expect((await one<{ r: unknown[] }>(db, "select feedback_rows_for_job($1, '2026-12-06', '2026-12-06') as r", [key])).r).toHaveLength(1);
      await expect(db.query("select feedback_rows_for_job($1, '2026-12-06', '2026-12-06')", ["0".repeat(48)])).rejects.toThrow(/Invalid report job key/);
      await expect(db.query("select feedback_rows_for_job(null, '2026-12-06', '2026-12-06')")).rejects.toThrow(/Invalid report job key/);
      await expect(db.query("select purge_feedback_phones_for_job($1, 30)", ["short"])).rejects.toThrow(/Invalid report job key/);
      await expect(db.query("select feedback_rows_data('2026-12-06', '2026-12-06')")).rejects.toThrow(/permission denied/);
      await expect(db.query("select purge_feedback_phones_data(1)")).rejects.toThrow(/permission denied/);
      expect(Number((await one(db, "select purge_feedback_phones_for_job($1, 1) as n", [key])).n)).toBe(1);
    });
  });
});

describe("dummy feedback script", () => {
  it("loads on top of the dummy sales, tells a story, and cleans up", async () => {
    await db.exec(readFileSync(join(__dirname, "..", "samples", "dummy_sales.sql"), "utf8"));
    const sql = readFileSync(join(__dirname, "..", "samples", "dummy_feedback.sql"), "utf8");
    await db.exec(sql);
    expect(Number((await one(db, "select count(*) c from feedback where name = '[dummy]'")).c)).toBeGreaterThan(80);
    expect(Number((await one(db, "select count(*) c from alerts where kind = 'low_rating'")).c)).toBeGreaterThan(3);
    expect(Number((await one(db, "select count(*) c from feedback where phone is not null and phone_consent")).c)).toBe(0); // no numbers in demo data
    await expect(db.exec(sql)).rejects.toThrow(/already loaded/);

    await db.exec("delete from feedback where name = '[dummy]';");
    expect(Number((await one(db, "select count(*) c from feedback")).c)).toBe(0);
    expect(Number((await one(db, "select count(*) c from alerts where kind = 'low_rating'")).c)).toBe(0);
  }, 60_000);
});
