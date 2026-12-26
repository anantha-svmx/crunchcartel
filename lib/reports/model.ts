// Sales reports: shapes of the rows the database returns, and the pure logic shared by the screen,
// the Excel / PDF exports and the daily WhatsApp / email summary. No imports from the app, so the
// sample-report script and tests can use it as is.

export type Channel = "direct" | "swiggy" | "zomato";
export const CHANNELS: Channel[] = ["direct", "swiggy", "zomato"];
export const CHANNEL_NAME: Record<Channel, string> = { direct: "Direct", swiggy: "Swiggy", zomato: "Zomato" };
export type Grain = "day" | "week" | "month";

/** Fixed colour per channel (validated as a set on the owner surface; never re-ordered by rank). */
export const CHANNEL_COLOR: Record<Channel, string> = { direct: "#338ced", swiggy: "#e76624", zomato: "#00a888" };

export type SalesRow = {
  period_start: string; // YYYY-MM-DD
  channel: Channel;
  orders: number;
  gross_paise: number;
  commission_paise: number;
  gateway_paise: number;
  net_paise: number;
  aov_paise: number | null;
};

export type ItemRow = {
  menu_code: string;
  name: string;
  channel: Channel;
  qty: number;
  gross_paise: number;
  fees_paise: number;
  net_paise: number;
  cost_paise: number | null;
  margin_paise: number | null; // null when some portions had no cost
  uncosted_qty: number;
};

export type HeatRow = { weekday: number; hour: number; channel: Channel; orders: number; gross_paise: number };

export type SettlementRow = {
  id: number;
  channel: "swiggy" | "zomato";
  period_start: string;
  period_end: string;
  paid_on: string | null;
  reference: string | null;
  note: string | null;
  actual_paise: number;
  orders: number;
  expected_paise: number;
  diff_paise: number;
  flagged: boolean;
};

export type UnsettledRow = { day: string; channel: "swiggy" | "zomato"; orders: number; expected_paise: number };

export type ReportBundle = {
  from: string;
  to: string;
  grain: Grain;
  generatedAt: string; // ISO
  reconTolPaise: number;
  redFlagBps: number;
  sales: SalesRow[];
  items: ItemRow[];
  heat: HeatRow[];
  settlements: SettlementRow[];
  unsettled: UnsettledRow[];
};

// ── Numbers from PostgREST: bigint columns can arrive as strings ──

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const date = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

export function normalizeBundle(b: ReportBundle): ReportBundle {
  return {
    ...b,
    sales: b.sales.map((r) => ({
      ...r,
      period_start: date(r.period_start),
      orders: Number(r.orders),
      gross_paise: Number(r.gross_paise),
      commission_paise: Number(r.commission_paise),
      gateway_paise: Number(r.gateway_paise),
      net_paise: Number(r.net_paise),
      aov_paise: num(r.aov_paise),
    })),
    items: b.items.map((r) => ({
      ...r,
      qty: Number(r.qty),
      gross_paise: Number(r.gross_paise),
      fees_paise: Number(r.fees_paise),
      net_paise: Number(r.net_paise),
      cost_paise: num(r.cost_paise),
      margin_paise: num(r.margin_paise),
      uncosted_qty: Number(r.uncosted_qty),
    })),
    heat: b.heat.map((r) => ({ ...r, weekday: Number(r.weekday), hour: Number(r.hour), orders: Number(r.orders), gross_paise: Number(r.gross_paise) })),
    settlements: b.settlements.map((r) => ({
      ...r,
      period_start: date(r.period_start),
      period_end: date(r.period_end),
      paid_on: r.paid_on === null ? null : date(r.paid_on),
      actual_paise: Number(r.actual_paise),
      orders: Number(r.orders),
      expected_paise: Number(r.expected_paise),
      diff_paise: Number(r.diff_paise),
    })),
    unsettled: b.unsettled.map((r) => ({ ...r, day: date(r.day), orders: Number(r.orders), expected_paise: Number(r.expected_paise) })),
  };
}

// ── Dates (IST calendar days as YYYY-MM-DD strings) ──

export function istToday(now = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const PRESETS = ["today", "yesterday", "last7", "last30", "thisMonth", "lastMonth"] as const;
export type Preset = (typeof PRESETS)[number];
export const PRESET_LABEL: Record<Preset, string> = {
  today: "Today",
  yesterday: "Yesterday",
  last7: "Last 7 days",
  last30: "Last 30 days",
  thisMonth: "This month",
  lastMonth: "Last month",
};

export function presetRange(p: Preset, today: string): { from: string; to: string } {
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (p) {
    case "today":
      return { from: today, to: today };
    case "yesterday":
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case "last7":
      return { from: addDays(today, -6), to: today };
    case "last30":
      return { from: addDays(today, -29), to: today };
    case "thisMonth":
      return { from: monthStart, to: today };
    case "lastMonth": {
      const end = addDays(monthStart, -1);
      return { from: `${end.slice(0, 7)}-01`, to: end };
    }
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function fmtDay(day: string, withYear = false): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
}

export function periodLabel(start: string, grain: Grain): string {
  if (grain === "month") return `${MONTHS[Number(start.slice(5, 7)) - 1]} ${start.slice(0, 4)}`;
  if (grain === "week") return `Week of ${fmtDay(start)}`;
  const wd = WEEKDAYS[(new Date(`${start}T00:00:00Z`).getUTCDay() + 6) % 7];
  return `${wd} ${fmtDay(start)}`;
}

export function rangeLabel(from: string, to: string): string {
  return from === to ? fmtDay(from, true) : `${fmtDay(from, from.slice(0, 4) !== to.slice(0, 4))} – ${fmtDay(to, true)}`;
}

export const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}`;

// ── Money ──

/**
 * "Rs 1,23,456" (Indian grouping). Whole rupees unless `paise` is set.
 * Plain ASCII "Rs" and "-": the PDF's built-in font has neither "₹" nor the Unicode minus.
 */
export function rs(paise: number | null, { paise: showPaise = false, sign = false } = {}): string {
  if (paise === null || Number.isNaN(paise)) return "–";
  const v = paise / 100;
  const s = Math.abs(v).toLocaleString("en-IN", {
    minimumFractionDigits: showPaise ? 2 : 0,
    maximumFractionDigits: showPaise ? 2 : 0,
  });
  return `${v < 0 ? "-" : sign && v > 0 ? "+" : ""}Rs ${s}`;
}

export const pct = (part: number | null, whole: number) =>
  part === null || whole === 0 ? null : Math.round((part / whole) * 1000) / 10;

// ── Sales ──

export type Totals = { orders: number; gross: number; commission: number; gateway: number; fees: number; net: number; aov: number | null };

export function totals(rows: SalesRow[]): Totals {
  const t = rows.reduce(
    (a, r) => ({
      orders: a.orders + r.orders,
      gross: a.gross + r.gross_paise,
      commission: a.commission + r.commission_paise,
      gateway: a.gateway + r.gateway_paise,
    }),
    { orders: 0, gross: 0, commission: 0, gateway: 0 },
  );
  const fees = t.commission + t.gateway;
  return { ...t, fees, net: t.gross - fees, aov: t.orders ? Math.round(t.gross / t.orders) : null };
}

export function totalsByChannel(rows: SalesRow[]): Record<Channel, Totals> {
  return Object.fromEntries(CHANNELS.map((c) => [c, totals(rows.filter((r) => r.channel === c))])) as Record<Channel, Totals>;
}

/** One entry per period, with each channel's gross: the stacked column chart. */
export function periodSeries(rows: SalesRow[]) {
  const by = new Map<string, Record<Channel, number> & { orders: number }>();
  for (const r of rows) {
    const p = by.get(r.period_start) ?? { direct: 0, swiggy: 0, zomato: 0, orders: 0 };
    p[r.channel] += r.gross_paise;
    p.orders += r.orders;
    by.set(r.period_start, p);
  }
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([period, v]) => ({ period, ...v }));
}

// ── Items ──

export type ItemTotal = Omit<ItemRow, "channel"> & { marginPct: number | null };

/** Items for one channel, or summed across channels ("all"). Sorted by gross sales. */
export function itemTotals(rows: ItemRow[], channel: Channel | "all"): ItemTotal[] {
  const by = new Map<string, ItemTotal>();
  for (const r of rows) {
    if (channel !== "all" && r.channel !== channel) continue;
    const t = by.get(r.menu_code);
    if (!t) {
      by.set(r.menu_code, { ...r, marginPct: null });
      continue;
    }
    t.qty += r.qty;
    t.gross_paise += r.gross_paise;
    t.fees_paise += r.fees_paise;
    t.net_paise += r.net_paise;
    t.cost_paise = t.cost_paise === null && r.cost_paise === null ? null : (t.cost_paise ?? 0) + (r.cost_paise ?? 0);
    t.margin_paise = t.margin_paise === null || r.margin_paise === null ? null : t.margin_paise + r.margin_paise;
    t.uncosted_qty += r.uncosted_qty;
  }
  return [...by.values()]
    .map((t) => ({ ...t, marginPct: t.margin_paise === null ? null : pct(t.margin_paise, t.gross_paise) }))
    .sort((a, b) => b.gross_paise - a.gross_paise || a.name.localeCompare(b.name));
}

// ── Peak hours ──

/** 7 × 24 grid (Mon..Sun × 0..23) of orders or gross, for one channel or all. */
export function heatGrid(rows: HeatRow[], channel: Channel | "all", metric: "orders" | "gross_paise" = "orders"): number[][] {
  const g = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const r of rows) if (channel === "all" || r.channel === channel) g[r.weekday - 1][r.hour] += r[metric];
  return g;
}

/** Hours to show: at least opening hours (12 PM – 10 PM), widened to any hour with orders. */
export function heatHours(grid: number[][], open = 12, close = 22): number[] {
  let lo = open;
  let hi = close - 1;
  grid.forEach((row) => row.forEach((v, h) => v > 0 && ((lo = Math.min(lo, h)), (hi = Math.max(hi, h)))));
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}

/**
 * Blue sequential ramp for the dark owner screens, few → many orders: the quiet end recedes into the
 * surface, the busy end is brightest. Each step carries the ink that reads on it.
 */
export const HEAT_RAMP = [
  { fill: "#0f4a96", ink: "#efefef" },
  { fill: "#1b64be", ink: "#efefef" },
  { fill: "#338ced", ink: "#0b0b0b" },
  { fill: "#6aabf1", ink: "#0b0b0b" },
  { fill: "#b6d5f8", ink: "#0b0b0b" },
];

/** The same ramp for white paper (PDF / Excel): few → many runs light → dark there. */
export const HEAT_RAMP_LIGHT = [...HEAT_RAMP].reverse().map((s, i) => ({ fill: s.fill, ink: i < 3 ? "#0b0b0b" : "#ffffff" }));

/** Ramp step for a value: 5 equal bins over (0, max]; 0 → null (empty cell). */
export function heatStep(v: number, max: number): number | null {
  if (v <= 0 || max <= 0) return null;
  return Math.min(4, Math.floor((v / max) * 5 - 1e-9));
}

export function peak(grid: number[][]): { weekday: number; hour: number; value: number } | null {
  let best: { weekday: number; hour: number; value: number } | null = null;
  grid.forEach((row, d) => row.forEach((v, h) => v > (best?.value ?? 0) && (best = { weekday: d + 1, hour: h, value: v })));
  return best;
}

// ── Payout reconciliation ──

export function reconStatus(s: Pick<SettlementRow, "diff_paise" | "flagged">): { tone: "ok" | "warn"; label: string } {
  if (!s.flagged) return { tone: "ok", label: s.diff_paise === 0 ? "Matches" : `Within tolerance (${rs(s.diff_paise, { sign: true, paise: true })})` };
  return { tone: "warn", label: `${s.diff_paise < 0 ? "Short" : "Over"} by ${rs(Math.abs(s.diff_paise), { paise: true })}` };
}

/** Days no statement covers yet, grouped into runs per channel. */
export function unsettledRuns(rows: UnsettledRow[]) {
  const out: { channel: "swiggy" | "zomato"; from: string; to: string; orders: number; expected_paise: number }[] = [];
  for (const r of [...rows].sort((a, b) => a.channel.localeCompare(b.channel) || a.day.localeCompare(b.day))) {
    const last = out.at(-1);
    if (last && last.channel === r.channel && addDays(last.to, 1) === r.day) {
      last.to = r.day;
      last.orders += r.orders;
      last.expected_paise += r.expected_paise;
    } else out.push({ channel: r.channel, from: r.day, to: r.day, orders: r.orders, expected_paise: r.expected_paise });
  }
  return out;
}

// ── Daily summary (WhatsApp / email) ──

export type DailySummary = {
  day: string;
  orders: number;
  gross_paise: number;
  fees_paise: number;
  net_paise: number;
  amount_missing: number;
  cancelled: number;
  same_day_last_week_gross_paise: number;
  channels: { channel: Channel; orders: number; gross_paise: number; fees_paise: number; net_paise: number }[];
  top_items: { name: string; qty: number }[];
  peak_hour: number | null;
  flagged_settlements: number;
  low_stock: number;
  items_off: number;
};

function vsLastWeek(s: DailySummary): string | null {
  const last = Number(s.same_day_last_week_gross_paise);
  if (!last) return null;
  const change = Math.round(((Number(s.gross_paise) - last) / last) * 100);
  return `${change >= 0 ? "▲" : "▼"} ${Math.abs(change)}% vs last ${WEEKDAYS[(new Date(`${s.day}T00:00:00Z`).getUTCDay() + 6) % 7]}`;
}

function heads(s: DailySummary): string[] {
  const out: string[] = [];
  if (s.flagged_settlements) out.push(`${s.flagged_settlements} payout${s.flagged_settlements > 1 ? "s" : ""} to check`);
  if (s.low_stock) out.push(`${s.low_stock} ingredient${s.low_stock > 1 ? "s" : ""} low`);
  if (s.items_off) out.push(`${s.items_off} item${s.items_off > 1 ? "s" : ""} sold out`);
  if (s.amount_missing) out.push(`${s.amount_missing} order${s.amount_missing > 1 ? "s" : ""} with no amount`);
  return out;
}

/** Plain-text summary: the email body, and what the owner screen previews. */
export function summaryText(s: DailySummary): string {
  const lines = [`Crunch Cartel · ${periodLabel(s.day, "day")} ${s.day.slice(0, 4)}`, ""];
  if (!s.orders) {
    lines.push("No orders today.");
  } else {
    const vs = vsLastWeek(s);
    lines.push(`Orders: ${s.orders}${s.cancelled ? ` (+${s.cancelled} cancelled)` : ""}`);
    lines.push(`Gross sales: ${rs(s.gross_paise)}${vs ? `  ${vs}` : ""}`);
    lines.push(`Commission & fees: ${rs(s.fees_paise)}`);
    lines.push(`Net payout: ${rs(s.net_paise)}`);
    lines.push(`Avg order: ${rs(Math.round(s.gross_paise / s.orders))}`);
    lines.push("");
    for (const c of s.channels) lines.push(`${CHANNEL_NAME[c.channel]}: ${c.orders} orders · ${rs(c.gross_paise)} gross · ${rs(c.net_paise)} net`);
    if (s.top_items.length) lines.push("", `Top items: ${s.top_items.map((t) => `${t.name} ×${t.qty}`).join(", ")}`);
    if (s.peak_hour !== null) lines.push(`Busiest hour: ${hourLabel(s.peak_hour)}–${hourLabel((s.peak_hour + 1) % 24)}`);
  }
  const h = heads(s);
  if (h.length) lines.push("", `Heads-up: ${h.join(" · ")}`);
  return lines.join("\n");
}

/**
 * Body parameters for the WhatsApp template (docs/sales-reports.md has the template text).
 * WhatsApp refuses new lines and tabs inside a parameter, so each one is a single line.
 */
export function summaryTemplateParams(s: DailySummary): string[] {
  const clean = (t: string) => t.replace(/[\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim() || "–";
  const vs = vsLastWeek(s);
  return [
    periodLabel(s.day, "day"),
    `${s.orders}${s.cancelled ? ` (+${s.cancelled} cancelled)` : ""}`,
    `${rs(s.gross_paise)}${vs ? ` (${vs})` : ""}`,
    rs(s.net_paise),
    s.channels.map((c) => `${CHANNEL_NAME[c.channel]} ${c.orders} · ${rs(c.gross_paise)}`).join(" | ") || "No orders",
    s.top_items.map((t) => `${t.name} ×${t.qty}`).join(", ") || "–",
    heads(s).join(" · ") || "All clear",
  ].map(clean);
}
