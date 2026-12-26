import { describe, expect, it } from "vitest";
import {
  heatGrid,
  heatHours,
  heatStep,
  istToday,
  itemTotals,
  peak,
  periodLabel,
  presetRange,
  rangeLabel,
  reconStatus,
  rs,
  summaryTemplateParams,
  summaryText,
  totals,
  unsettledRuns,
  type DailySummary,
  type ItemRow,
  type SalesRow,
} from "./model";

const sale = (p: Partial<SalesRow>): SalesRow => ({
  period_start: "2026-12-07",
  channel: "swiggy",
  orders: 1,
  gross_paise: 0,
  commission_paise: 0,
  gateway_paise: 0,
  net_paise: 0,
  aov_paise: null,
  ...p,
});

describe("dates", () => {
  it("IST today rolls over at 18:30 UTC", () => {
    expect(istToday(new Date("2026-12-26T18:29:00Z"))).toBe("2026-12-26");
    expect(istToday(new Date("2026-12-26T18:30:00Z"))).toBe("2026-12-27");
  });

  it("presets", () => {
    expect(presetRange("last7", "2026-12-26")).toEqual({ from: "2026-12-20", to: "2026-12-26" });
    expect(presetRange("yesterday", "2026-03-01")).toEqual({ from: "2026-02-28", to: "2026-02-28" });
    expect(presetRange("thisMonth", "2026-12-26")).toEqual({ from: "2026-12-01", to: "2026-12-26" });
    expect(presetRange("lastMonth", "2027-01-15")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });

  it("labels", () => {
    expect(periodLabel("2026-12-07", "day")).toBe("Mon 7 Dec");
    expect(periodLabel("2026-12-07", "week")).toBe("Week of 7 Dec");
    expect(periodLabel("2026-12-01", "month")).toBe("Dec 2026");
    expect(rangeLabel("2026-12-20", "2026-12-20")).toBe("20 Dec 2026");
    expect(rangeLabel("2026-12-28", "2027-01-03")).toBe("28 Dec 2026 – 3 Jan 2027");
  });
});

describe("money", () => {
  it("formats rupees with Indian grouping and ASCII signs (PDF-safe)", () => {
    expect(rs(12345678)).toBe("Rs 1,23,457");
    expect(rs(-42000, { paise: true })).toBe("-Rs 420.00");
    expect(rs(800, { sign: true, paise: true })).toBe("+Rs 8.00");
    expect(rs(null)).toBe("–");
  });
});

describe("totals", () => {
  it("adds channels up; AOV = gross / orders; net = gross − fees", () => {
    const t = totals([
      sale({ orders: 2, gross_paise: 50000, commission_paise: 15000 }),
      sale({ channel: "direct", orders: 1, gross_paise: 20000, gateway_paise: 200 }),
    ]);
    expect(t).toEqual({ orders: 3, gross: 70000, commission: 15000, gateway: 200, fees: 15200, net: 54800, aov: 23333 });
    expect(totals([]).aov).toBeNull();
  });
});

describe("items", () => {
  const item = (p: Partial<ItemRow>): ItemRow => ({
    menu_code: "CC001",
    name: "Chicken Popcorn",
    channel: "swiggy",
    qty: 1,
    gross_paise: 0,
    fees_paise: 0,
    net_paise: 0,
    cost_paise: null,
    margin_paise: null,
    uncosted_qty: 0,
    ...p,
  });

  it("sums an item across channels; margin % on gross", () => {
    const rows = [
      item({ qty: 2, gross_paise: 30000, fees_paise: 9000, net_paise: 21000, cost_paise: 17000, margin_paise: 4000 }),
      item({ channel: "direct", qty: 1, gross_paise: 11000, net_paise: 10890, cost_paise: 8500, margin_paise: 2390 }),
      item({ menu_code: "CC009", name: "Loaded Fries", gross_paise: 99999, uncosted_qty: 1 }),
    ];
    const all = itemTotals(rows, "all");
    expect(all.map((i) => i.menu_code)).toEqual(["CC009", "CC001"]);
    expect(all[1]).toMatchObject({ qty: 3, gross_paise: 41000, margin_paise: 6390, cost_paise: 25500, marginPct: 15.6 });
    expect(all[0]).toMatchObject({ margin_paise: null, marginPct: null, uncosted_qty: 1 });
    expect(itemTotals(rows, "direct")).toHaveLength(1);
  });

  it("an item costed on one channel but not another has no margin overall", () => {
    const t = itemTotals([item({ margin_paise: 100, cost_paise: 50 }), item({ channel: "zomato", uncosted_qty: 1 })], "all");
    expect(t[0].margin_paise).toBeNull();
  });
});

describe("peak hours", () => {
  const heat = [
    { weekday: 6, hour: 20, channel: "swiggy" as const, orders: 21, gross_paise: 600000 },
    { weekday: 6, hour: 20, channel: "direct" as const, orders: 3, gross_paise: 60000 },
    { weekday: 1, hour: 23, channel: "zomato" as const, orders: 1, gross_paise: 30000 },
  ];

  it("builds a Mon..Sun × 24h grid, per channel or all", () => {
    expect(heatGrid(heat, "all")[5][20]).toBe(24);
    expect(heatGrid(heat, "swiggy")[5][20]).toBe(21);
    expect(heatGrid(heat, "all", "gross_paise")[5][20]).toBe(660000);
    expect(peak(heatGrid(heat, "all"))).toEqual({ weekday: 6, hour: 20, value: 24 });
    expect(peak(heatGrid([], "all"))).toBeNull();
  });

  it("shows opening hours, widened to any hour with orders", () => {
    expect(heatHours(heatGrid([], "all"))).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
    expect(heatHours(heatGrid(heat, "all")).at(-1)).toBe(23);
  });

  it("puts values into 5 colour steps; zero is empty", () => {
    expect([0, 1, 4, 5, 20, 21].map((v) => heatStep(v, 21))).toEqual([null, 0, 0, 1, 4, 4]);
  });
});

describe("reconciliation", () => {
  it("labels settlements", () => {
    expect(reconStatus({ diff_paise: 0, flagged: false })).toEqual({ tone: "ok", label: "Matches" });
    expect(reconStatus({ diff_paise: -2500, flagged: false }).label).toBe("Within tolerance (-Rs 25.00)");
    expect(reconStatus({ diff_paise: -42000, flagged: true })).toEqual({ tone: "warn", label: "Short by Rs 420.00" });
    expect(reconStatus({ diff_paise: 16500, flagged: true }).label).toBe("Over by Rs 165.00");
  });

  it("groups unsettled days into runs per platform", () => {
    const runs = unsettledRuns([
      { day: "2026-12-14", channel: "swiggy", orders: 7, expected_paise: 100 },
      { day: "2026-12-15", channel: "swiggy", orders: 5, expected_paise: 50 },
      { day: "2026-12-17", channel: "swiggy", orders: 1, expected_paise: 10 },
      { day: "2026-12-14", channel: "zomato", orders: 2, expected_paise: 20 },
    ]);
    expect(runs).toEqual([
      { channel: "swiggy", from: "2026-12-14", to: "2026-12-15", orders: 12, expected_paise: 150 },
      { channel: "swiggy", from: "2026-12-17", to: "2026-12-17", orders: 1, expected_paise: 10 },
      { channel: "zomato", from: "2026-12-14", to: "2026-12-14", orders: 2, expected_paise: 20 },
    ]);
  });
});

describe("daily summary", () => {
  const s: DailySummary = {
    day: "2026-12-20",
    orders: 27,
    gross_paise: 742600,
    fees_paise: 188100,
    net_paise: 554500,
    amount_missing: 0,
    cancelled: 2,
    same_day_last_week_gross_paise: 663000,
    channels: [
      { channel: "swiggy", orders: 13, gross_paise: 477800, fees_paise: 143400, net_paise: 334400 },
      { channel: "direct", orders: 7, gross_paise: 119700, fees_paise: 1200, net_paise: 118500 },
    ],
    top_items: [
      { name: "Paneer Tikka Momos", qty: 6 },
      { name: "Veg Sandwich", qty: 6 },
    ],
    peak_hour: 20,
    flagged_settlements: 2,
    low_stock: 1,
    items_off: 0,
  };

  it("reads as a short message", () => {
    expect(summaryText(s)).toBe(
      [
        "Crunch Cartel · Sun 20 Dec 2026",
        "",
        "Orders: 27 (+2 cancelled)",
        "Gross sales: Rs 7,426  ▲ 12% vs last Sun",
        "Commission & fees: Rs 1,881",
        "Net payout: Rs 5,545",
        "Avg order: Rs 275",
        "",
        "Swiggy: 13 orders · Rs 4,778 gross · Rs 3,344 net",
        "Direct: 7 orders · Rs 1,197 gross · Rs 1,185 net",
        "",
        "Top items: Paneer Tikka Momos ×6, Veg Sandwich ×6",
        "Busiest hour: 8 PM–9 PM",
        "",
        "Heads-up: 2 payouts to check · 1 ingredient low",
      ].join("\n"),
    );
  });

  it("says so on a day with no orders", () => {
    expect(summaryText({ ...s, orders: 0, channels: [], top_items: [], peak_hour: null, flagged_settlements: 0, low_stock: 0, cancelled: 0 })).toBe(
      "Crunch Cartel · Sun 20 Dec 2026\n\nNo orders today.",
    );
  });

  it("gives WhatsApp 7 single-line template parameters", () => {
    const p = summaryTemplateParams(s);
    expect(p).toHaveLength(7);
    expect(p.every((x) => !/[\n\t]/.test(x) && x.length > 0)).toBe(true);
    expect(p[0]).toBe("Sun 20 Dec");
    expect(p[6]).toBe("2 payouts to check · 1 ingredient low");
  });
});
