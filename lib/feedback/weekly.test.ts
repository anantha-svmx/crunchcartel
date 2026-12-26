import { describe, expect, it } from "vitest";
import type { FbChannel } from "./constants";
import { buildWeekly, cleanQuote, weekLabel, weekRange, weeklyTemplateParams, weeklyText, type FeedbackRow } from "./weekly";

// Week under test: Mon 14 Dec – Sun 20 Dec 2026. The 4 weeks before it are the baseline.
const FROM = "2026-12-14";
const TO = "2026-12-20";

const FRIES = { code: "CC010", name: "Loaded Fries" };
const WINGS = { code: "CC007", name: "Chicken Wings" };
const MOMOS = { code: "CC017", name: "Chicken Momos" };

let seq = 0;
const row = (day: string, rating: number, items: { code: string; name: string }[], rest: Partial<FeedbackRow> = {}): FeedbackRow => ({
  id: `f${++seq}`,
  created_at: `${day}T14:00:00Z`,
  day,
  source: "qr",
  channel: "swiggy",
  rating,
  taste: null,
  crispiness: null,
  temperature: null,
  packaging: null,
  portion: null,
  message: null,
  items,
  ...rest,
});
const ch = (channel: FbChannel | null) => ({ channel });

describe("dates", () => {
  it("finds the Monday–Sunday week", () => {
    expect(weekRange("2026-12-17")).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(weekRange("2026-12-14")).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(weekRange("2026-12-20")).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(weekRange("2027-01-01")).toEqual({ from: "2026-12-28", to: "2027-01-03" });
  });
  it("labels it", () => {
    expect(weekLabel(FROM, TO)).toBe("Mon 14 Dec – Sun 20 Dec 2026");
  });
});

describe("worked example 1: average ratings by item and channel", () => {
  const rows = [
    row("2026-12-15", 2, [FRIES], ch("swiggy")),
    row("2026-12-16", 3, [FRIES], ch("swiggy")),
    row("2026-12-17", 5, [FRIES], ch("direct")),
    row("2026-12-18", 4, [FRIES, WINGS], ch("zomato")), // one order, two items: counts for both
    row("2026-12-19", 5, [WINGS], ch("direct")),
    row("2026-12-13", 1, [FRIES], ch("swiggy")), // last week: not in this week's numbers
  ];
  const s = buildWeekly(rows, FROM, TO);

  it("counts and averages the week", () => {
    expect(s.total).toBe(5);
    expect(s.avg).toBeCloseTo(3.8, 5); // (2+3+5+4+5) / 5
    expect(s.prevTotal).toBe(1);
    expect(s.prevAvg).toBe(1);
    expect(s.lowRatings).toBe(1);
  });

  it("averages per item, with each channel's own average and count", () => {
    const fries = s.items.find((i) => i.code === "CC010")!;
    expect(fries.n).toBe(4);
    expect(fries.avg).toBeCloseTo(3.5, 5); // (2+3+5+4) / 4
    expect(fries.byChannel.swiggy).toEqual({ n: 2, avg: 2.5 });
    expect(fries.byChannel.direct).toEqual({ n: 1, avg: 5 });
    expect(fries.byChannel.zomato).toEqual({ n: 1, avg: 4 });
    expect(fries.byChannel.other).toBeNull();
    const wings = s.items.find((i) => i.code === "CC007")!;
    expect(wings).toMatchObject({ n: 2 });
    expect(wings.avg).toBeCloseTo(4.5, 5);
  });

  it("lists the lowest-rated item first", () => {
    expect(s.items.map((i) => i.code)).toEqual(["CC010", "CC007"]);
  });

  it("averages per channel", () => {
    expect(s.byChannel.map((c) => [c.channel, c.n, c.avg])).toEqual([
      ["direct", 2, 5],
      ["swiggy", 2, 2.5],
      ["zomato", 1, 4],
    ]);
  });

  it("feedback with no channel counts as Other", () => {
    const o = buildWeekly([row("2026-12-15", 4, [], { channel: null, source: "website" })], FROM, TO);
    expect(o.byChannel).toEqual([{ channel: "other", label: "Other", n: 1, avg: 4 }]);
  });
});

describe("worked example 2: top 3 complaints by theme", () => {
  // 10 ratings. Cold ×4 (3 on Swiggy), soggy ×3, packaging ×2, portion ×1 (4 happy ones are in the 10).
  const rows = [
    row("2026-12-14", 2, [FRIES], { ...ch("swiggy"), message: "arrived cold, sad", temperature: 1 }),
    row("2026-12-14", 1, [FRIES], { ...ch("swiggy"), message: "stone cold and soggy. 98765 43210 call me" }),
    row("2026-12-15", 3, [WINGS], { ...ch("swiggy"), temperature: 2 }),
    row("2026-12-16", 2, [MOMOS], { ...ch("direct"), message: "lukewarm" }),
    row("2026-12-17", 3, [FRIES], { ...ch("zomato"), crispiness: 2 }),
    row("2026-12-18", 2, [FRIES], { ...ch("swiggy"), message: "limp fries" }),
    row("2026-12-18", 2, [MOMOS], { ...ch("zomato"), packaging: 1, message: "gravy leaked all over" }),
    row("2026-12-19", 3, [MOMOS], { ...ch("direct"), message: "box was torn" }),
    row("2026-12-19", 3, [WINGS], { ...ch("direct"), portion: 2 }),
    row("2026-12-20", 5, [FRIES], { ...ch("direct"), message: "not soggy at all, great" }),
    row("2026-12-20", 5, [WINGS], ch("direct")),
    row("2026-12-20", 4, [MOMOS], ch("direct")),
    row("2026-12-20", 5, [FRIES], ch("direct")),
  ];
  const s = buildWeekly(rows, FROM, TO);

  it("ranks the themes by how many ratings mention them", () => {
    expect(s.complaints.map((c) => [c.theme, c.count])).toEqual([
      ["cold", 4],
      ["soggy", 3],
      ["packaging", 2],
    ]); // portion (1) is 4th, so it is left out
  });

  it("shares are out of all of the week's ratings", () => {
    expect(s.total).toBe(13);
    expect(s.complaints[0].share).toBeCloseTo(4 / 13, 5);
  });

  it("names the items and channels behind a theme", () => {
    const cold = s.complaints[0];
    expect(cold.items[0]).toEqual({ code: "CC010", name: "Loaded Fries", n: 2 });
    expect(cold.channels[0]).toEqual({ channel: "swiggy", n: 3 });
  });

  it("says when a theme is mostly partner deliveries", () => {
    // 3 of 4 cold complaints are Swiggy (75%), against 6 of 13 (46%) of all feedback that is Swiggy or Zomato.
    expect(s.complaints[0].skew).toBe("partner");
    expect(s.complaints[2].skew).toBeNull(); // packaging: too few for a call
  });

  it("quotes the unhappiest comments first, with phone numbers blanked", () => {
    const q = s.complaints[0].quotes;
    expect(q.map((x) => x.rating)).toEqual([1, 2]);
    expect(q[0].text).toBe("stone cold and soggy. … call me");
    expect(JSON.stringify(s)).not.toMatch(/98765/);
  });

  it("does not count 'not soggy' in a 5-star comment", () => {
    expect(s.complaints.find((c) => c.theme === "soggy")!.count).toBe(3); // soggy ×2 (words), crispiness 2 ×1, limp ×1 → see rows above
  });

  it("turns each complaint into a fix, partner advice first when it applies", () => {
    expect(s.fixes[0].title).toBe("Fix: Arrived cold");
    expect(s.fixes[0].why).toBe("4 of 13 ratings this week (31%). Mostly on Loaded Fries (2).");
    expect(s.fixes[0].steps[0]).toMatch(/Swiggy \/ Zomato/);
    expect(s.fixes[0].steps).toHaveLength(4);
    expect(s.fixes[2].title).toBe("Fix: Packaging (leaks, spills, crushed)");
  });
});

describe("worked example 3: items trending down", () => {
  const base = (item: typeof FRIES, ratings: number[], rest: Partial<FeedbackRow> = {}) =>
    ratings.map((r, i) => row(`2026-11-${17 + i * 2}`, r, [item], rest));
  const wk = (item: typeof FRIES, ratings: number[], rest: Partial<FeedbackRow> = {}) =>
    ratings.map((r, i) => row(`2026-12-${15 + i}`, r, [item], rest));

  const rows = [
    // Loaded Fries: 4.5 over 6 ratings before, 3.0 over 3 this week. Crispiness fell from 4.5 to 2.
    ...base(FRIES, [5, 4, 5, 4, 5, 4], { crispiness: 5 }).map((r, i) => (i % 2 ? { ...r, crispiness: 4 } : r)),
    ...wk(FRIES, [3, 3, 3], { crispiness: 2 }),
    // Wings: 4.0 over 5 before, 2 this week: too few this week to call it.
    ...base(WINGS, [4, 4, 4, 4, 4]),
    ...wk(WINGS, [2, 2]),
    // Momos: 4.4 over 5 before, 4.0 over 3 this week: a drop of only 0.4.
    ...base(MOMOS, [5, 4, 5, 4, 4]),
    ...wk(MOMOS, [4, 4, 4]),
    // Popcorn: steady at 4, so the fries' drop is not just "everything is worse this week".
    ...base({ code: "CC001", name: "Chicken Popcorn" }, [4, 4, 4, 4, 4]),
    ...wk({ code: "CC001", name: "Chicken Popcorn" }, [4, 4, 4]),
  ];
  const s = buildWeekly(rows, FROM, TO);

  it("flags an item whose average fell by 0.5 or more with enough ratings", () => {
    expect(s.trending).toEqual([
      { code: "CC010", name: "Loaded Fries", weekAvg: 3, weekN: 3, baseAvg: 4.5, baseN: 6, delta: -1.5, worstAspect: "crispiness" },
    ]);
  });

  it("leaves out items with too few ratings or a small drop", () => {
    expect(s.trending.map((t) => t.code)).not.toContain("CC007");
    expect(s.trending.map((t) => t.code)).not.toContain("CC017");
  });

  it("adds a 'look into' fix that points at the aspect that fell most", () => {
    const f = s.fixes.find((x) => x.title === "Look into Loaded Fries")!;
    expect(f.why).toBe("Average fell from 4.5 (6 ratings) to 3.0 (3 ratings).");
    expect(f.steps[1]).toMatch(/^Crispiness fell the most\. Use vented boxes/);
  });
});

describe("worked example 4: a channel-wide problem is not an item problem", () => {
  const POP = { code: "CC001", name: "Chicken Popcorn" };
  const items = [POP, FRIES, MOMOS];
  // Four weeks before: 12 Zomato and 12 Swiggy ratings, all 4 stars, spread over three items.
  const before = (channel: FbChannel) => items.flatMap((it, k) => [1, 2, 3, 4].map((i) => row(`2026-11-${16 + k * 3 + i}`, 4, [it], ch(channel))));
  // This week: every Zomato order arrives cold (2 stars), Swiggy is as good as ever.
  const thisWeek = (channel: FbChannel, rating: number, message?: string) =>
    items.flatMap((it, k) => [0, 1, 2].map((i) => row(`2026-12-${15 + k + i}`, rating, [it], { ...ch(channel), message: message ?? null })));
  const rows = [...before("zomato"), ...before("swiggy"), ...thisWeek("zomato", 2, "arrived cold"), ...thisWeek("swiggy", 4)];
  const s = buildWeekly(rows, FROM, TO);

  it("every item's average fell by 1.0, but no item is called out", () => {
    for (const it of s.items) expect(it.avg).toBe(3);
    expect(s.trending).toEqual([]);
  });

  it("the channel is called out instead", () => {
    expect(s.channelsDown).toEqual([{ channel: "zomato", label: "Zomato", weekAvg: 2, weekN: 9, baseAvg: 4, baseN: 12, delta: -2 }]);
  });

  it("with a fix that names the likely cause and the channel advice", () => {
    const fix = s.fixes.find((f) => f.title === "Zomato ratings fell")!;
    expect(fix.why).toBe("Zomato average fell from 4.0 (12 ratings) to 2.0 (9 ratings). Most common complaint there: Arrived cold (9).");
    expect(fix.steps[0]).toMatch(/Swiggy \/ Zomato: long pickup waits/);
    expect(s.fixes.some((f) => f.title.startsWith("Look into"))).toBe(false);
  });

  it("an item that fell on its own, on a steady channel, is still caught", () => {
    const own = [
      ...before("swiggy"),
      row("2026-11-30", 4, [FRIES], ch("swiggy")), // a 5th baseline rating: the rule needs 5 before it will call a trend
      // This week Swiggy is steady for popcorn and momos, but fries drop to 2.
      ...[POP, MOMOS].flatMap((it, k) => [0, 1, 2].map((i) => row(`2026-12-${15 + k + i}`, 4, [it], ch("swiggy")))),
      ...[0, 1, 2].map((i) => row(`2026-12-${15 + i}`, 2, [FRIES], ch("swiggy"))),
    ];
    const t = buildWeekly(own, FROM, TO).trending;
    expect(t.map((x) => x.code)).toEqual(["CC010"]);
    expect(t[0]).toMatchObject({ weekAvg: 2, baseAvg: 4, delta: -2 });
  });

  it("the text and WhatsApp message list the channel first", () => {
    expect(weeklyText(s)).toContain("Channels trending down\n- Zomato: 4.0 → 2.0 (▼ 2.0)");
    expect(weeklyTemplateParams(s)[3]).toBe("Zomato 4.0 to 2.0");
  });
});

describe("naming an item behind a complaint", () => {
  const cold = (day: string, items: { code: string; name: string }[]) => row(day, 2, items, { ...ch("swiggy"), message: "cold" });

  it("only when it is most of the complaints", () => {
    const some = buildWeekly([cold("2026-12-14", [FRIES]), cold("2026-12-15", [FRIES]), cold("2026-12-16", [WINGS]), cold("2026-12-17", [MOMOS]), cold("2026-12-18", [MOMOS])], FROM, TO);
    // Fries and Momos tie at 2 of 5 (40%): named. 
    expect(weeklyText(some)).toContain("Arrived cold: 5 of 5 (100%). Mostly Chicken Momos (2).");
    const spread = buildWeekly(
      [cold("2026-12-14", [FRIES]), cold("2026-12-15", [FRIES]), cold("2026-12-16", [WINGS]), cold("2026-12-17", [MOMOS]), cold("2026-12-18", [{ code: "CC001", name: "Chicken Popcorn" }]), cold("2026-12-19", [{ code: "CC002", name: "Peri Popcorn" }])],
      FROM,
      TO,
    );
    // 2 of 6 (33%) is spread too thin to blame one item.
    expect(weeklyText(spread)).toContain("Arrived cold: 6 of 6 (100%).\n");
    expect(spread.fixes[0].why).toBe("6 of 6 ratings this week (100%).");
  });
});

describe("urgent quality complaints", () => {
  it("always get a fix, even when they are not in the top 3", () => {
    const rows = [
      ...Array.from({ length: 4 }, (_, i) => row(`2026-12-1${5 + i}`, 2, [WINGS], { message: "arrived cold" })),
      ...Array.from({ length: 3 }, (_, i) => row(`2026-12-1${5 + i}`, 2, [WINGS], { message: "very soggy" })),
      ...Array.from({ length: 2 }, (_, i) => row(`2026-12-1${5 + i}`, 2, [WINGS], { message: "box leaking" })),
      row("2026-12-19", 1, [MOMOS], { message: "found a hair" }),
    ];
    const s = buildWeekly(rows, FROM, TO);
    expect(s.complaints.map((c) => c.theme)).toEqual(["cold", "soggy", "packaging"]);
    expect(s.fixes[0]).toMatchObject({ title: "Food quality / hygiene", urgent: true });
    expect(weeklyText(s)).toContain("1. URGENT: Food quality / hygiene.");
  });
});

describe("text for the owner", () => {
  const rows = [
    ...Array.from({ length: 6 }, (_, i) => row(`2026-11-${17 + i * 2}`, 5, [FRIES], { crispiness: 5 })),
    row("2026-12-15", 2, [FRIES], { message: "soggy fries", crispiness: 2 }),
    row("2026-12-16", 3, [FRIES], { crispiness: 2 }),
    row("2026-12-17", 3, [FRIES], { crispiness: 1 }),
    row("2026-12-09", 4, [WINGS]),
  ];
  const s = buildWeekly(rows, FROM, TO);
  const text = weeklyText(s);

  it("reads as a short message", () => {
    expect(text).toContain("Crunch Cartel · Feedback · Mon 14 Dec – Sun 20 Dec 2026");
    expect(text).toContain("Average 2.7 from 3 ratings (▼ 1.3 vs last week, 1 ratings)");
    expect(text).toContain("Low ratings (1 or 2 stars): 1");
    expect(text).toContain("1. Not crispy / soggy: 3 of 3 (100%). Mostly Loaded Fries (3).");
    expect(text).toContain('"soggy fries" (2/5, Swiggy)');
    expect(text).toContain("- Loaded Fries: 5.0 → 2.7 (▼ 2.3), crispiness fell most");
  });

  it("gives WhatsApp 5 single-line parameters", () => {
    const p = weeklyTemplateParams(s);
    expect(p).toHaveLength(5);
    expect(p.every((x) => x.length > 0 && !/[\n\t]/.test(x))).toBe(true);
    expect(p[2]).toBe("Not crispy / soggy 3");
    expect(p[3]).toBe("Swiggy 4.9 to 2.7 | Loaded Fries 5.0 to 2.7"); // everything here is on Swiggy, so the channel fell too
  });

  it("copes with a week with no feedback", () => {
    const empty = buildWeekly([], FROM, TO);
    expect(empty).toMatchObject({ total: 0, avg: null, complaints: [], trending: [], fixes: [] });
    expect(weeklyText(empty)).toContain("No feedback this week.");
    expect(weeklyTemplateParams(empty)[1]).toBe("No feedback this week");
  });

  it("a happy week has no complaints", () => {
    const happy = buildWeekly([row("2026-12-15", 5, [FRIES]), row("2026-12-16", 4, [WINGS])], FROM, TO);
    expect(happy.complaints).toEqual([]);
    expect(weeklyText(happy)).toContain("None this week. Nice.");
  });
});

describe("cleanQuote", () => {
  it("blanks phone numbers, squeezes spaces, and shortens", () => {
    expect(cleanQuote("call   me on +91 98765-43210 pls")).toBe("call me on … pls");
    expect(cleanQuote("x".repeat(200)).length).toBe(140);
    expect(cleanQuote("order 1234 was late")).toBe("order 1234 was late");
  });
});
