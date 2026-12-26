"use client";

import { useEffect, useMemo, useState } from "react";
import { HBars } from "@/components/owner/charts";
import { ErrorText, Loading } from "@/components/owner/ui";
import { useLive } from "@/components/owner/useLive";
import { ASPECTS, FB_CHANNEL_NAME, FB_CHANNELS } from "@/lib/feedback/constants";
import { loadFeedbackRows } from "@/lib/feedback/load";
import { buildWeekly, fmtAvg, weekLabel, weekRange, weeklyText, type FeedbackRow } from "@/lib/feedback/weekly";
import { addDays, CHANNEL_COLOR, istToday, type Channel } from "@/lib/reports/model";
import { btn, card } from "@/lib/ui";

const LOW_AVG = 3.5; // an average below this is marked
const th = "px-3 py-2 text-left text-caption font-semibold uppercase tracking-wider text-muted";
const td = "px-3 py-2 tabular-nums";

const colorOf = (c: string) => (c in CHANNEL_COLOR ? CHANNEL_COLOR[c as Channel] : "#9c9c9c");

/** An average with its count; marked (not only coloured) when it is low. */
function Avg({ avg, n }: { avg: number; n: number }) {
  const low = avg < LOW_AVG;
  return (
    <span className={low ? "font-semibold text-warning" : ""}>
      {low && <span aria-hidden="true">▼ </span>}
      {fmtAvg(avg)}
      <span className="font-normal text-muted"> ({n})</span>
      {low && <span className="sr-only"> low</span>}
    </span>
  );
}

export function WeeklyTab() {
  const today = istToday();
  const thisWeek = weekRange(today).from;
  const [from, setFrom] = useState(weekRange(addDays(today, -7)).from); // last full week
  const to = addDays(from, 6);

  const { data, error, reload } = useLive<FeedbackRow[]>(() => loadFeedbackRows(addDays(from, -28), to), ["feedback"]);
  useEffect(() => {
    reload();
  }, [from, reload]);

  const s = useMemo(() => (data ? buildWeekly(data, from, to) : null), [data, from, to]);
  const [copied, setCopied] = useState(false);

  if (!s) return error ? <ErrorText>{error}</ErrorText> : <Loading what="summary" />;

  const delta = s.avg !== null && s.prevAvg !== null ? s.avg - s.prevAvg : null;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={`${btn.ghost} px-4`} aria-label="Previous week" onClick={() => setFrom(addDays(from, -7))}>
            ←
          </button>
          <p className="min-w-0 text-center font-semibold">{weekLabel(from, to)}</p>
          <button type="button" className={`${btn.ghost} px-4`} aria-label="Next week" disabled={from >= thisWeek} onClick={() => setFrom(addDays(from, 7))}>
            →
          </button>
          {from !== thisWeek && (
            <button type="button" className="min-h-11 px-2 text-small font-semibold text-accent hover:underline" onClick={() => setFrom(thisWeek)}>
              This week
            </button>
          )}
        </div>
        <button
          type="button"
          className={btn.ghost}
          onClick={async () => {
            await navigator.clipboard.writeText(weeklyText(s));
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy summary"}
        </button>
      </div>
      <ErrorText>{error}</ErrorText>

      {!s.total ? (
        <p className={`${card} text-muted`}>No feedback in this week. Put the QR sticker on every package, and type in Swiggy / Zomato reviews.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Average rating" value={`${fmtAvg(s.avg)} / 5`} sub={delta === null ? undefined : Math.abs(delta) < 0.05 ? "same as last week" : `${delta > 0 ? "▲" : "▼"} ${Math.abs(delta).toFixed(1)} vs last week`} />
            <Stat label="Ratings" value={String(s.total)} sub={`${s.prevTotal} last week`} />
            <Stat label="Low ratings (1–2)" value={String(s.lowRatings)} sub={s.lowRatings ? "see Inbox → Needs attention" : "none"} warn={s.lowRatings > 0} />
            <Stat label="Complaint themes" value={String(s.complaints.length)} sub="top 3 below" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className={card}>
              <h2 className="font-display text-h4">Ratings by aspect</h2>
              <p className="mt-1 text-caption text-muted">Average of the quick taps, out of 5.</p>
              <div className="mt-4">
                <HBars
                  max={5}
                  rows={s.aspects
                    .filter((a) => a.avg !== null)
                    .map((a) => ({ key: a.key, label: a.label, value: a.avg!, display: `${fmtAvg(a.avg)} (${a.n})` }))}
                />
                {s.aspects.every((a) => a.avg === null) && <p className="text-small text-muted">No quick taps this week.</p>}
              </div>
            </section>
            <section className={card}>
              <h2 className="font-display text-h4">Overall by channel</h2>
              <p className="mt-1 text-caption text-muted">Average overall rating, out of 5.</p>
              <div className="mt-4">
                <HBars max={5} rows={s.byChannel.map((c) => ({ key: c.channel, label: c.label, value: c.avg, display: `${fmtAvg(c.avg)} (${c.n})`, color: colorOf(c.channel) }))} />
              </div>
            </section>
          </div>

          <section className={card}>
            <h2 className="font-display text-h4">Average rating by item and channel</h2>
            <p className="mt-1 text-caption text-muted">Lowest first. In brackets: how many ratings. ▼ = below {LOW_AVG}.</p>
            <div className="relative mt-3 overflow-x-auto">
              <table className="w-full min-w-[40rem] text-small">
                <thead>
                  <tr className="border-b border-surface-2">
                    <th className={th}>Item</th>
                    <th className={th}>All</th>
                    {FB_CHANNELS.filter((c) => s.byChannel.some((b) => b.channel === c)).map((c) => (
                      <th key={c} className={th}>
                        {FB_CHANNEL_NAME[c]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.items.map((i) => (
                    <tr key={i.code} className="border-b border-surface-2">
                      <td className="px-3 py-2">{i.name}</td>
                      <td className={td}>
                        <Avg avg={i.avg} n={i.n} />
                      </td>
                      {FB_CHANNELS.filter((c) => s.byChannel.some((b) => b.channel === c)).map((c) => (
                        <td key={c} className={td}>
                          {i.byChannel[c] ? <Avg avg={i.byChannel[c]!.avg} n={i.byChannel[c]!.n} /> : <span className="text-muted">–</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {!s.items.length && <p className="p-3 text-muted">No ratings are linked to items yet. QR stickers printed from an order, and Swiggy / Zomato reviews with an order ID, link automatically.</p>}
            </div>
            <p className="mt-3 text-caption text-muted">
              An order&apos;s rating counts toward every item in it, so look for patterns across many orders rather than one score.
            </p>
          </section>

          <section className={card}>
            <h2 className="font-display text-h4">Top complaints</h2>
            {!s.complaints.length ? (
              <p className="mt-3 text-success">None this week. Nice.</p>
            ) : (
              <ol className="mt-4 space-y-5">
                {s.complaints.map((c, i) => (
                  <li key={c.theme} className="border-l-4 border-warning pl-4">
                    <p className="font-semibold">
                      {i + 1}. {c.label} <span className="font-normal text-muted">· {c.count} of {s.total} ({Math.round(c.share * 100)}%)</span>
                    </p>
                    <p className="mt-1 text-small text-muted">
                      {c.items.length > 0 && <>Items: {c.items.map((x) => `${x.name} (${x.n})`).join(", ")}. </>}
                      Channels: {c.channels.map((x) => `${FB_CHANNEL_NAME[x.channel]} ${x.n}`).join(", ")}.
                      {c.skew === "partner" && " Mostly Swiggy / Zomato."}
                      {c.skew === "direct" && " Mostly our own deliveries."}
                    </p>
                    {c.quotes.map((q, k) => (
                      <p key={k} className="mt-2 text-small">
                        “{q.text}” <span className="text-muted">({q.rating}/5, {FB_CHANNEL_NAME[q.channel]})</span>
                      </p>
                    ))}
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-4 text-caption text-muted">
              A complaint is a quick rating of 1–2 on that aspect, or comment words on an overall rating of 3 or less. The word lists are in lib/feedback/themes.ts.
            </p>
          </section>

          <section className={card}>
            <h2 className="font-display text-h4">Trending down</h2>
            <p className="mt-1 text-caption text-muted">
              Average fell by 0.5 or more against the 4 weeks before. An item is listed only if it fell more than the other items on its channels, so a
              delivery problem isn&apos;t blamed on the food.
            </p>
            {!s.channelsDown.length && !s.trending.length ? (
              <p className="mt-3 text-muted">None.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {s.channelsDown.map((d) => (
                  <li key={d.channel} className="flex flex-wrap items-baseline justify-between gap-2 rounded-control bg-surface-2 px-4 py-3">
                    <span className="font-semibold">
                      {d.label} <span className="font-normal text-muted">(channel)</span>
                    </span>
                    <span className="tabular-nums">
                      {fmtAvg(d.baseAvg)} → {fmtAvg(d.weekAvg)}{" "}
                      <span className="font-semibold text-warning">
                        <span aria-hidden="true">▼ </span>
                        {Math.abs(d.delta).toFixed(1)}
                      </span>
                      <span className="text-muted"> ({d.baseN} → {d.weekN} ratings)</span>
                    </span>
                  </li>
                ))}
                {s.trending.map((t) => (
                  <li key={t.code} className="flex flex-wrap items-baseline justify-between gap-2 rounded-control bg-surface-2 px-4 py-3">
                    <span className="font-semibold">{t.name}</span>
                    <span className="tabular-nums">
                      {fmtAvg(t.baseAvg)} → {fmtAvg(t.weekAvg)}{" "}
                      <span className="font-semibold text-warning">
                        <span aria-hidden="true">▼ </span>
                        {Math.abs(t.delta).toFixed(1)}
                      </span>
                      <span className="text-muted"> ({t.baseN} → {t.weekN} ratings)</span>
                      {t.worstAspect && <span className="text-muted"> · {ASPECTS.find((a) => a.key === t.worstAspect)!.label.toLowerCase()} fell most</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={card}>
            <h2 className="font-display text-h4">Suggested fixes</h2>
            {!s.fixes.length ? (
              <p className="mt-3 text-muted">Nothing to fix from this week&apos;s feedback.</p>
            ) : (
              <ol className="mt-4 space-y-5">
                {s.fixes.map((f, i) => (
                  <li key={f.title}>
                    <p className="font-semibold">
                      {i + 1}. {f.urgent && <span className="text-danger">Urgent: </span>}
                      {f.title}
                    </p>
                    <p className="text-small text-muted">{f.why}</p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-small">
                      {f.steps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className={card}>
      <p className="text-small text-muted">{label}</p>
      <p className={`mt-1 whitespace-nowrap font-body text-h4 font-bold sm:text-h3 ${warn ? "text-warning" : ""}`}>{value}</p>
      {sub && <p className="mt-1 text-caption text-muted">{sub}</p>}
    </div>
  );
}
