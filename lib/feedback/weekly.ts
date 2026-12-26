// Weekly feedback summary: averages by item and channel, top 3 complaint themes, items trending down,
// and suggested fixes. Pure functions: rows in, summary out. Used by the owner screen, the Monday
// email / WhatsApp job and the tests. Rows never contain phone numbers.

import { addDays, fmtDay, WEEKDAYS } from "../reports/model";
import { ASPECTS, FB_CHANNELS, FB_CHANNEL_NAME, type AspectKey, type FbChannel, type FbSource } from "./constants";
import { THEME_BY_ID, THEMES, themesOf, type ThemeId } from "./themes";

export type FeedbackRow = {
  id: string;
  created_at: string;
  day: string; // IST date, YYYY-MM-DD
  source: FbSource;
  channel: FbChannel | null;
  rating: number;
  taste: number | null;
  crispiness: number | null;
  temperature: number | null;
  packaging: number | null;
  portion: number | null;
  message: string | null;
  items: { code: string; name: string }[];
};

// ── Tunables (also written up in docs/feedback.md) ──
export const MIN_WEEK_RATINGS = 3; // an item needs this many ratings this week to be called "trending"
export const MIN_BASE_RATINGS = 5; // ... and this many in the 4 weeks before
export const TREND_DROP = 0.5; // ... and its average must fall by at least this much
export const REL_DROP = 0.5; // ... and it must have fallen this much MORE than the other items sold on the same channels
export const ITEM_SHARE_MIN = 0.4; // "mostly on <item>" only when that item is in at least this share of a theme's complaints
export const SKEW_MIN = 0.6; // a theme is "mostly partner" / "mostly direct" at this share, and
export const SKEW_OVER = 0.15; // at least this much above the share of all feedback that week

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round2 = (n: number) => Math.round(n * 100) / 100;
export const fmtAvg = (n: number | null) => (n === null ? "–" : n.toFixed(1));
const chan = (r: FeedbackRow): FbChannel => r.channel ?? "other";

export function weekRange(day: string): { from: string; to: string } {
  const dow = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday
  const from = addDays(day, -dow);
  return { from, to: addDays(from, 6) };
}

export function weekLabel(from: string, to: string): string {
  const wd = (d: string) => WEEKDAYS[(new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7];
  return `${wd(from)} ${fmtDay(from)} – ${wd(to)} ${fmtDay(to, true)}`;
}

// ── Types of the result ──

export type ChannelCell = { n: number; avg: number } | null;
export type ItemStat = {
  code: string;
  name: string;
  n: number;
  avg: number;
  byChannel: Record<FbChannel, ChannelCell>;
  aspects: Record<AspectKey, number | null>;
};
export type Complaint = {
  theme: ThemeId;
  label: string;
  count: number;
  share: number; // of this week's ratings
  channels: { channel: FbChannel; n: number }[];
  items: { code: string; name: string; n: number }[];
  quotes: { text: string; rating: number; channel: FbChannel }[];
  skew: "partner" | "direct" | null;
};
export type Trending = {
  code: string;
  name: string;
  weekAvg: number;
  weekN: number;
  baseAvg: number;
  baseN: number;
  delta: number;
  worstAspect: AspectKey | null;
};
export type ChannelDown = { channel: FbChannel; label: string; weekAvg: number; weekN: number; baseAvg: number; baseN: number; delta: number };
export type Fix = { title: string; why: string; steps: string[]; urgent?: boolean };

export type WeeklySummary = {
  from: string;
  to: string;
  total: number;
  avg: number | null;
  prevTotal: number;
  prevAvg: number | null;
  lowRatings: number; // overall 1 or 2
  aspects: { key: AspectKey; label: string; avg: number | null; n: number }[];
  byChannel: { channel: FbChannel; label: string; n: number; avg: number }[];
  items: ItemStat[];
  complaints: Complaint[]; // top 3
  trending: Trending[];
  channelsDown: ChannelDown[];
  fixes: Fix[];
};

// ── Building blocks ──

function itemStats(rows: FeedbackRow[]): Map<string, ItemStat> {
  const groups = new Map<string, { name: string; rows: FeedbackRow[] }>();
  for (const r of rows) {
    for (const it of r.items) {
      const g = groups.get(it.code) ?? { name: it.name, rows: [] };
      g.rows.push(r);
      groups.set(it.code, g);
    }
  }
  const out = new Map<string, ItemStat>();
  for (const [code, g] of groups) {
    const byChannel = Object.fromEntries(
      FB_CHANNELS.map((c) => {
        const rs = g.rows.filter((r) => chan(r) === c);
        return [c, rs.length ? { n: rs.length, avg: mean(rs.map((r) => r.rating))! } : null];
      }),
    ) as Record<FbChannel, ChannelCell>;
    const aspects = Object.fromEntries(
      ASPECTS.map(({ key }) => [key, mean(g.rows.flatMap((r) => (r[key] === null ? [] : [r[key]!])))]),
    ) as Record<AspectKey, number | null>;
    out.set(code, { code, name: g.name, n: g.rows.length, avg: mean(g.rows.map((r) => r.rating))!, byChannel, aspects });
  }
  return out;
}

const ASPECT_THEME: Record<AspectKey, ThemeId> = { taste: "taste", crispiness: "soggy", temperature: "cold", packaging: "packaging", portion: "portion" };

/** Quotes are for the owner's eyes only, but never repeat anything that looks like a phone number. */
export function cleanQuote(text: string, max = 140): string {
  const t = text.replace(/\s+/g, " ").trim().replace(/(?:\+?\d[\s-]?){9,}\d/g, "…");
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** The item behind most of a theme's complaints, if there is one: at least 2 ratings and ITEM_SHARE_MIN of them. */
const mostlyItem = (c: Complaint) => c.items[0] !== undefined && c.items[0].n >= 2 && c.items[0].n / c.count >= ITEM_SHARE_MIN;

function complaintsOf(rows: FeedbackRow[]): { all: Map<ThemeId, FeedbackRow[]>; top: Complaint[] } {
  const all = new Map<ThemeId, FeedbackRow[]>();
  for (const r of rows) for (const t of themesOf(r)) all.set(t, [...(all.get(t) ?? []), r]);

  const partnerShareAll = rows.length ? rows.filter((r) => chan(r) === "swiggy" || chan(r) === "zomato").length / rows.length : 0;
  const order = new Map(THEMES.map((t, i) => [t.id, i]));

  const top = [...all.entries()]
    .sort(([a, ra], [b, rb]) => rb.length - ra.length || order.get(a)! - order.get(b)!)
    .slice(0, 3)
    .map(([theme, rs]): Complaint => {
      const chCount = new Map<FbChannel, number>();
      const itCount = new Map<string, { name: string; n: number }>();
      for (const r of rs) {
        chCount.set(chan(r), (chCount.get(chan(r)) ?? 0) + 1);
        for (const it of r.items) itCount.set(it.code, { name: it.name, n: (itCount.get(it.code)?.n ?? 0) + 1 });
      }
      const partnerShare = rs.filter((r) => chan(r) === "swiggy" || chan(r) === "zomato").length / rs.length;
      const directShare = rs.filter((r) => chan(r) === "direct").length / rs.length;
      const skew =
        rs.length >= 3 && partnerShare >= SKEW_MIN && partnerShare - partnerShareAll >= SKEW_OVER
          ? "partner"
          : rs.length >= 3 && directShare >= SKEW_MIN && directShare - (rows.filter((r) => chan(r) === "direct").length / rows.length) >= SKEW_OVER
            ? "direct"
            : null;
      return {
        theme,
        label: THEME_BY_ID[theme].label,
        count: rs.length,
        share: rs.length / rows.length,
        channels: [...chCount.entries()].map(([channel, n]) => ({ channel, n })).sort((a, b) => b.n - a.n),
        items: [...itCount.entries()]
          .map(([code, v]) => ({ code, ...v }))
          .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
          .slice(0, 3),
        quotes: rs
          .filter((r) => r.message)
          .sort((a, b) => a.rating - b.rating || b.created_at.localeCompare(a.created_at))
          .slice(0, 2)
          .map((r) => ({ text: cleanQuote(r.message!), rating: r.rating, channel: chan(r) })),
        skew,
      };
    });
  return { all, top };
}

const hasItem = (r: FeedbackRow, code: string) => r.items.some((i) => i.code === code);

/** Average rating per channel (only channels with at least 3 ratings, so a couple of stray ratings can't set the bar). */
function channelAvgs(rows: FeedbackRow[]): Map<FbChannel, number> {
  const out = new Map<FbChannel, number>();
  for (const c of FB_CHANNELS) {
    const rs = rows.filter((r) => chan(r) === c);
    if (rs.length >= 3) out.set(c, mean(rs.map((r) => r.rating))!);
  }
  return out;
}

/** How far this item's ratings sit above or below the OTHER items sold on the same channels. null = can't tell. */
function itemEffect(itemRows: FeedbackRow[], allRows: FeedbackRow[], code: string): number | null {
  const others = channelAvgs(allRows.filter((r) => !hasItem(r, code)));
  const diffs = itemRows.flatMap((r) => (others.has(chan(r)) ? [r.rating - others.get(chan(r))!] : []));
  return mean(diffs);
}

/**
 * Items whose average fell by TREND_DROP or more against the 4 weeks before, AND by at least REL_DROP more than
 * the other items on their channels. The second test keeps a channel-wide problem (say, every Zomato order
 * arriving cold) from being reported as a dozen item problems: that shows up under channelsDown instead.
 */
function trendingOf(week: ItemStat[], base: Map<string, ItemStat>, weekRows: FeedbackRow[], baseRows: FeedbackRow[]): Trending[] {
  const aspectN = (rows: FeedbackRow[], code: string, key: AspectKey) => rows.filter((r) => hasItem(r, code) && r[key] !== null).length;

  return week
    .flatMap((w): Trending[] => {
      const b = base.get(w.code);
      if (!b || w.n < MIN_WEEK_RATINGS || b.n < MIN_BASE_RATINGS) return [];
      const delta = w.avg - b.avg;
      if (delta > -TREND_DROP) return [];

      const effWeek = itemEffect(weekRows.filter((r) => hasItem(r, w.code)), weekRows, w.code);
      const effBase = itemEffect(baseRows.filter((r) => hasItem(r, w.code)), baseRows, w.code);
      if (effWeek !== null && effBase !== null && effWeek - effBase > -REL_DROP) return [];

      let worst: { key: AspectKey; drop: number } | null = null;
      for (const { key } of ASPECTS) {
        const wa = w.aspects[key];
        const ba = b.aspects[key];
        if (wa === null || ba === null || aspectN(weekRows, w.code, key) < MIN_WEEK_RATINGS || aspectN(baseRows, w.code, key) < MIN_WEEK_RATINGS) continue;
        const drop = wa - ba;
        if (drop <= -TREND_DROP && (!worst || drop < worst.drop)) worst = { key, drop };
      }
      return [{ code: w.code, name: w.name, weekAvg: round2(w.avg), weekN: w.n, baseAvg: round2(b.avg), baseN: b.n, delta: round2(delta), worstAspect: worst?.key ?? null }];
    })
    .sort((a, b) => a.delta - b.delta);
}

/** Channels whose overall average fell by TREND_DROP or more against the 4 weeks before. */
function channelsDownOf(weekRows: FeedbackRow[], baseRows: FeedbackRow[]): ChannelDown[] {
  return FB_CHANNELS.flatMap((channel): ChannelDown[] => {
    const w = weekRows.filter((r) => chan(r) === channel);
    const b = baseRows.filter((r) => chan(r) === channel);
    if (w.length < MIN_WEEK_RATINGS || b.length < MIN_BASE_RATINGS) return [];
    const wa = mean(w.map((r) => r.rating))!;
    const ba = mean(b.map((r) => r.rating))!;
    if (wa - ba > -TREND_DROP) return [];
    return [{ channel, label: FB_CHANNEL_NAME[channel], weekAvg: round2(wa), weekN: w.length, baseAvg: round2(ba), baseN: b.length, delta: round2(wa - ba) }];
  }).sort((a, b) => a.delta - b.delta);
}

function fixesOf(total: number, top: Complaint[], all: Map<ThemeId, FeedbackRow[]>, trending: Trending[], down: ChannelDown[], weekRows: FeedbackRow[]): Fix[] {
  const fixes: Fix[] = [];
  const pct = (c: Complaint) => `${Math.round(c.share * 100)}%`;

  // Hygiene / quality is urgent whatever its rank.
  const quality = all.get("quality");
  if (quality && !top.some((c) => c.theme === "quality")) {
    fixes.push({
      title: "Food quality / hygiene",
      why: `${quality.length} rating${quality.length > 1 ? "s" : ""} this week mention${quality.length > 1 ? "" : "s"} raw, stale, hair, smell or stomach trouble.`,
      steps: THEME_BY_ID.quality.fixes,
      urgent: true,
    });
  }

  for (const c of top) {
    const theme = THEME_BY_ID[c.theme];
    const why = [`${c.count} of ${total} ratings this week (${pct(c)}).`];
    if (mostlyItem(c)) why.push(`Mostly on ${c.items[0].name} (${c.items[0].n}).`);
    const steps = [...theme.fixes.slice(0, 3)];
    if (c.skew === "partner" && theme.partnerFix) steps.unshift(theme.partnerFix);
    if (c.skew === "direct" && theme.directFix) steps.unshift(theme.directFix);
    fixes.push({ title: `Fix: ${theme.label}`, why: why.join(" "), steps, urgent: c.theme === "quality" });
  }

  // A whole channel getting worse is likelier to be handling or delivery than a recipe, so it comes before item fixes.
  for (const d of down) {
    const rows = weekRows.filter((r) => chan(r) === d.channel);
    const counts = new Map<ThemeId, number>();
    for (const r of rows) for (const t of themesOf(r)) counts.set(t, (counts.get(t) ?? 0) + 1);
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    const theme = best ? THEME_BY_ID[best[0]] : null;
    const steps = theme
      ? [(d.channel === "direct" ? theme.directFix : theme.partnerFix) ?? theme.fixes[0], ...(d.channel === "direct" ? [] : [theme.fixes[0]])].filter((x, i, a) => a.indexOf(x) === i)
      : ["Read this channel's low ratings in the Inbox and look for what they have in common."];
    fixes.push({
      title: `${d.label} ratings fell`,
      why: `${d.label} average fell from ${fmtAvg(d.baseAvg)} (${d.baseN} ratings) to ${fmtAvg(d.weekAvg)} (${d.weekN} ratings).${theme ? ` Most common complaint there: ${theme.label} (${best[1]}).` : ""}`,
      steps,
    });
  }

  for (const t of trending) {
    const steps = ["Compare this week with the 4 weeks before: did the supplier batch, recipe quantity, cook or packing method change for this item?"];
    if (t.worstAspect) {
      const theme = THEME_BY_ID[ASPECT_THEME[t.worstAspect]];
      steps.push(`${ASPECTS.find((a) => a.key === t.worstAspect)!.label} fell the most. ${theme.fixes[0]}`);
    }
    fixes.push({
      title: `Look into ${t.name}`,
      why: `Average fell from ${fmtAvg(t.baseAvg)} (${t.baseN} ratings) to ${fmtAvg(t.weekAvg)} (${t.weekN} ratings).`,
      steps,
    });
  }
  return fixes.slice(0, 5);
}

// ── The summary ──

/**
 * @param rows  all feedback rows from (from − 28 days) to `to`: the week, last week, and the 4 weeks before it
 * @param from  Monday of the week
 * @param to    Sunday of the week
 */
export function buildWeekly(rows: FeedbackRow[], from: string, to: string): WeeklySummary {
  const inRange = (r: FeedbackRow, a: string, b: string) => r.day >= a && r.day <= b;
  const week = rows.filter((r) => inRange(r, from, to));
  const prev = rows.filter((r) => inRange(r, addDays(from, -7), addDays(to, -7)));
  const baseRows = rows.filter((r) => inRange(r, addDays(from, -28), addDays(from, -1)));

  const weekItems = itemStats(week);
  const baseItems = itemStats(baseRows);
  const { all, top } = complaintsOf(week);
  const trending = trendingOf([...weekItems.values()], baseItems, week, baseRows);
  const channelsDown = channelsDownOf(week, baseRows);

  return {
    from,
    to,
    total: week.length,
    avg: mean(week.map((r) => r.rating)),
    prevTotal: prev.length,
    prevAvg: mean(prev.map((r) => r.rating)),
    lowRatings: week.filter((r) => r.rating <= 2).length,
    aspects: ASPECTS.map(({ key, label }) => {
      const xs = week.flatMap((r) => (r[key] === null ? [] : [r[key]!]));
      return { key, label, avg: mean(xs), n: xs.length };
    }),
    byChannel: FB_CHANNELS.flatMap((channel) => {
      const rs = week.filter((r) => chan(r) === channel);
      return rs.length ? [{ channel, label: FB_CHANNEL_NAME[channel], n: rs.length, avg: mean(rs.map((r) => r.rating))! }] : [];
    }),
    items: [...weekItems.values()].sort((a, b) => a.avg - b.avg || b.n - a.n || a.name.localeCompare(b.name)),
    complaints: top,
    trending,
    channelsDown,
    fixes: fixesOf(week.length, top, all, trending, channelsDown, week),
  };
}

// ── Text for the email, the WhatsApp message and "Copy summary" ──

function deltaText(s: WeeklySummary): string {
  if (s.avg === null || s.prevAvg === null) return s.prevTotal ? "" : " (no ratings last week to compare)";
  const d = s.avg - s.prevAvg;
  if (Math.abs(d) < 0.05) return ` (same as last week, ${s.prevTotal} ratings)`;
  return ` (${d > 0 ? "▲" : "▼"} ${Math.abs(d).toFixed(1)} vs last week, ${s.prevTotal} ratings)`;
}

export function weeklyText(s: WeeklySummary): string {
  const lines = [`Crunch Cartel · Feedback · ${weekLabel(s.from, s.to)}`, ""];
  if (!s.total) {
    lines.push("No feedback this week.", "Put the QR sticker on every package: it is the easiest way to get ratings.");
    return lines.join("\n");
  }
  lines.push(`Average ${fmtAvg(s.avg)} from ${s.total} rating${s.total > 1 ? "s" : ""}${deltaText(s)}`);
  lines.push(`Low ratings (1 or 2 stars): ${s.lowRatings}`);
  lines.push(`Channels: ${s.byChannel.map((c) => `${c.label} ${fmtAvg(c.avg)} (${c.n})`).join(" · ")}`);

  lines.push("", "Top complaints");
  if (!s.complaints.length) lines.push("None this week. Nice.");
  s.complaints.forEach((c, i) => {
    const where = mostlyItem(c) ? ` Mostly ${c.items[0].name} (${c.items[0].n}).` : "";
    lines.push(`${i + 1}. ${c.label}: ${c.count} of ${s.total} (${Math.round(c.share * 100)}%).${where}`);
    for (const q of c.quotes) lines.push(`   "${q.text}" (${q.rating}/5, ${FB_CHANNEL_NAME[q.channel]})`);
  });

  if (s.channelsDown.length) {
    lines.push("", "Channels trending down");
    for (const d of s.channelsDown) lines.push(`- ${d.label}: ${fmtAvg(d.baseAvg)} → ${fmtAvg(d.weekAvg)} (▼ ${Math.abs(d.delta).toFixed(1)})`);
  }

  lines.push("", "Items trending down");
  if (!s.trending.length) lines.push("None.");
  for (const t of s.trending) {
    const why = t.worstAspect ? `, ${ASPECTS.find((a) => a.key === t.worstAspect)!.label.toLowerCase()} fell most` : "";
    lines.push(`- ${t.name}: ${fmtAvg(t.baseAvg)} → ${fmtAvg(t.weekAvg)} (▼ ${Math.abs(t.delta).toFixed(1)})${why}`);
  }

  if (s.fixes.length) {
    lines.push("", "Suggested fixes");
    s.fixes.forEach((f, i) => {
      lines.push(`${i + 1}. ${f.urgent ? "URGENT: " : ""}${f.title}. ${f.why}`);
      for (const step of f.steps) lines.push(`   - ${step}`);
    });
  }
  return lines.join("\n");
}

/** Seven-or-fewer single-line parameters for the WhatsApp template (see docs/feedback.md). */
export function weeklyTemplateParams(s: WeeklySummary): string[] {
  const first = s.fixes[0];
  return [
    weekLabel(s.from, s.to),
    s.total ? `${fmtAvg(s.avg)} average from ${s.total} ratings${deltaText(s)}; ${s.lowRatings} low` : "No feedback this week",
    s.complaints.map((c) => `${c.label} ${c.count}`).join(" | ") || "None",
    [...s.channelsDown.map((d) => `${d.label} ${fmtAvg(d.baseAvg)} to ${fmtAvg(d.weekAvg)}`), ...s.trending.map((t) => `${t.name} ${fmtAvg(t.baseAvg)} to ${fmtAvg(t.weekAvg)}`)].join(" | ") || "None",
    first ? `${first.urgent ? "URGENT: " : ""}${first.title}: ${first.steps[0]}` : "Keep going",
  ];
}
