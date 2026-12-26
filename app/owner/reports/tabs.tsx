"use client";

import { useState } from "react";
import { ChannelLegend, Heatmap, HBars, StackedColumns } from "@/components/owner/charts";
import { ErrorText, field, label, Notice } from "@/components/owner/ui";
import { must, rpc } from "@/lib/owner/data";
import { loadDailySummary } from "@/lib/reports/load";
import {
  addDays,
  CHANNEL_COLOR,
  CHANNEL_NAME,
  CHANNELS,
  heatGrid,
  heatHours,
  hourLabel,
  istToday,
  itemTotals,
  peak,
  periodLabel,
  rangeLabel,
  reconStatus,
  rs,
  summaryText,
  totals,
  totalsByChannel,
  unsettledRuns,
  WEEKDAYS,
  type Channel,
  type Grain,
  type ReportBundle,
} from "@/lib/reports/model";
import { supabase } from "@/lib/supabase/client";
import { btn, card } from "@/lib/ui";

const th = "px-3 py-2 text-left text-caption font-semibold uppercase tracking-wider text-muted";
const thR = `${th} text-right`;
const td = "px-3 py-2";
const tdR = `${td} whitespace-nowrap text-right tabular-nums`;

function Segmented<T extends string>({ value, options, onChange, name }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; name: string }) {
  return (
    <div role="radiogroup" aria-label={name} className="inline-flex rounded-control bg-surface p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`min-h-10 rounded-control px-3 text-small font-semibold focus-visible:outline-none focus-visible:ring-2 ring-accent ${
            value === o.id ? "bg-surface-2 text-text shadow-neu" : "text-muted hover:text-text"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const CHANNEL_OPTIONS: { id: Channel | "all"; label: string }[] = [{ id: "all", label: "All" }, ...CHANNELS.map((c) => ({ id: c, label: CHANNEL_NAME[c] }))];

function Stat({ label: l, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className={card}>
      <p className="text-small text-muted">{l}</p>
      <p className="mt-1 whitespace-nowrap font-body text-h4 font-bold sm:text-h3">{value}</p>
      {sub && <p className="mt-1 text-caption text-muted">{sub}</p>}
    </div>
  );
}

function Empty({ children = "No orders in this period." }: { children?: React.ReactNode }) {
  return <p className={`${card} text-muted`}>{children}</p>;
}

// ── Sales ────────────────────────────────────────────────────────────────────

export function SalesTab({ data, grain, setGrain }: { data: ReportBundle; grain: Grain; setGrain: (g: Grain) => void }) {
  const all = totals(data.sales);
  const byCh = totalsByChannel(data.sales);
  const periods = [...new Set(data.sales.map((r) => r.period_start))].sort();
  const columns = periods.map((p) => {
    const rows = data.sales.filter((r) => r.period_start === p);
    const v = Object.fromEntries(CHANNELS.map((c) => [c, rows.find((r) => r.channel === c)?.gross_paise ?? 0])) as Record<Channel, number>;
    return { key: p, label: grain === "day" ? periodLabel(p, "day").split(" ").slice(1).join(" ") : periodLabel(p, grain).replace("Week of ", ""), total: CHANNELS.reduce((a, c) => a + v[c], 0), ...v };
  });

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <Stat label="Orders" value={all.orders.toLocaleString("en-IN")} />
        <Stat label="Gross sales" value={rs(all.gross)} />
        <Stat label="Commission & fees" value={rs(all.fees)} sub={all.gross ? `${((all.fees / all.gross) * 100).toFixed(1)}% of gross` : undefined} />
        <Stat label="Net payout" value={rs(all.net)} />
        <Stat label="Avg order value" value={rs(all.aov)} />
      </div>

      {all.orders === 0 ? (
        <Empty />
      ) : (
        <>
          <section className={card}>
            <h2 className="font-display text-h4">By channel</h2>
            <div className="relative mt-3 overflow-x-auto">
              <table className="w-full min-w-[40rem] text-small">
                <thead>
                  <tr className="border-b border-surface-2">
                    <th className={th}>Channel</th>
                    <th className={thR}>Orders</th>
                    <th className={thR}>Gross sales</th>
                    <th className={thR}>Commission</th>
                    <th className={thR}>Gateway</th>
                    <th className={thR}>Net payout</th>
                    <th className={thR}>Avg order</th>
                  </tr>
                </thead>
                <tbody>
                  {CHANNELS.filter((c) => byCh[c].orders).map((c) => (
                    <tr key={c} className="border-b border-surface-2">
                      <td className={td}>
                        <span className="flex items-center gap-2">
                          <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: CHANNEL_COLOR[c] }} />
                          {CHANNEL_NAME[c]}
                        </span>
                      </td>
                      <td className={tdR}>{byCh[c].orders}</td>
                      <td className={tdR}>{rs(byCh[c].gross)}</td>
                      <td className={tdR}>{rs(byCh[c].commission)}</td>
                      <td className={tdR}>{rs(byCh[c].gateway)}</td>
                      <td className={tdR}>{rs(byCh[c].net)}</td>
                      <td className={tdR}>{rs(byCh[c].aov)}</td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td className={td}>Total</td>
                    <td className={tdR}>{all.orders}</td>
                    <td className={tdR}>{rs(all.gross)}</td>
                    <td className={tdR}>{rs(all.commission)}</td>
                    <td className={tdR}>{rs(all.gateway)}</td>
                    <td className={tdR}>{rs(all.net)}</td>
                    <td className={tdR}>{rs(all.aov)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-caption text-muted">
              Net payout = gross − commission (incl. GST on it) − gateway fees, at the rates on the Costing screen when each order came in.
            </p>
          </section>

          <section className={card}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-h4">Gross sales by {grain}</h2>
              <Segmented
                name="Group by"
                value={grain}
                onChange={setGrain}
                options={[
                  { id: "day", label: "Daily" },
                  { id: "week", label: "Weekly" },
                  { id: "month", label: "Monthly" },
                ]}
              />
            </div>
            <div className="mt-3">
              <ChannelLegend />
            </div>
            {/* Scrolls sideways on a phone rather than shrinking the labels. */}
            <div className="relative -mx-2 mt-2 overflow-x-auto px-2">
              <div className="min-w-[36rem]">
                <StackedColumns data={columns} format={(p) => rs(p)} />
              </div>
            </div>

            <div className="relative mt-6 overflow-x-auto">
              <table className="w-full min-w-[44rem] text-small">
                <thead>
                  <tr className="border-b border-surface-2">
                    <th className={th}>{grain === "day" ? "Day" : grain === "week" ? "Week" : "Month"}</th>
                    <th className={th}>Channel</th>
                    <th className={thR}>Orders</th>
                    <th className={thR}>Gross</th>
                    <th className={thR}>Commission & fees</th>
                    <th className={thR}>Net payout</th>
                    <th className={thR}>Avg order</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sales.map((r, i) => (
                    <tr key={`${r.period_start}-${r.channel}`} className={data.sales[i + 1]?.period_start !== r.period_start ? "border-b border-surface-2" : ""}>
                      <td className={`${td} whitespace-nowrap`}>{data.sales[i - 1]?.period_start === r.period_start ? "" : periodLabel(r.period_start, grain)}</td>
                      <td className={td}>{CHANNEL_NAME[r.channel]}</td>
                      <td className={tdR}>{r.orders}</td>
                      <td className={tdR}>{rs(r.gross_paise)}</td>
                      <td className={tdR}>{rs(r.commission_paise + r.gateway_paise)}</td>
                      <td className={tdR}>{rs(r.net_paise)}</td>
                      <td className={tdR}>{rs(r.aov_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <DailySummaryCard />
    </div>
  );
}

function DailySummaryCard() {
  const [day, setDay] = useState(istToday());
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function preview(d = day) {
    setError("");
    setCopied(false);
    try {
      setText(summaryText(await loadDailySummary(d)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section className={card}>
      <h2 className="font-display text-h4">Daily summary</h2>
      <p className="mt-1 text-small text-muted">
        What the nightly WhatsApp / email summary says. It goes out automatically once it is set up (see docs/sales-reports.md).
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className={label}>Day</span>
          <input type="date" className={`${field} mt-1`} value={day} max={istToday()} onChange={(e) => e.target.value && setDay(e.target.value)} />
        </label>
        <button type="button" className={btn.ghost} onClick={() => preview()}>
          Preview
        </button>
        {text && (
          <button
            type="button"
            className={btn.ghost}
            onClick={async () => {
              await navigator.clipboard.writeText(text);
              setCopied(true);
            }}
          >
            {copied ? "Copied" : "Copy text"}
          </button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      {text && <pre className="mt-4 whitespace-pre-wrap rounded-control bg-bg p-4 font-body text-small">{text}</pre>}
      <JobKeySetup />
    </section>
  );
}

/** Creates the narrow key the nightly job uses (REPORT_JOB_KEY). Shown once; only its hash is stored. */
function JobKeySetup() {
  const [created, setCreated] = useState<string | null | undefined>(undefined);
  const [key, setKey] = useState("");
  const [error, setError] = useState("");

  async function check() {
    try {
      setCreated(await rpc<string | null>("report_job_key_created", {}));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function create() {
    if (created && !confirm("Make a new key? The old one stops working until you update REPORT_JOB_KEY in Vercel.")) return;
    try {
      setKey(await rpc<string>("new_report_job_key", {}));
      setCreated(new Date().toISOString());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <details className="mt-6 border-t border-surface-2 pt-4" onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && created === undefined && check()}>
      <summary className="min-h-11 cursor-pointer font-semibold">Set up automatic sending</summary>
      <div className="mt-2 space-y-3 text-small">
        <p className="text-muted">
          The summary is sent every night at 11 PM IST by a scheduled job on Vercel. That job needs a key that can only read this summary (it can&apos;t see
          or change anything else).
        </p>
        <p>
          {created === undefined ? "Checking…" : created ? `A key was made on ${new Date(created).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}.` : "No key yet."}
        </p>
        <button type="button" className={btn.ghost} onClick={create}>
          {created ? "Make a new key" : "Make the key"}
        </button>
        {key && (
          <div className="rounded-control bg-bg p-4">
            <p className="font-semibold text-warning">Copy it now: it is shown only once.</p>
            <code className="mt-2 block break-all font-mono text-small">{key}</code>
            <p className="mt-2 text-muted">
              In Vercel → Settings → Environment Variables, set <code>REPORT_JOB_KEY</code> to this value, then redeploy. Email / WhatsApp settings:
              docs/sales-reports.md.
            </p>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </details>
  );
}

// ── Items & margin ──────────────────────────────────────────────────────────

export function ItemsTab({ data }: { data: ReportBundle }) {
  const [channel, setChannel] = useState<Channel | "all">("all");
  const [sort, setSort] = useState<"gross" | "qty" | "margin">("gross");
  const items = itemTotals(data.items, channel);
  const red = data.redFlagBps / 100;
  const sorted = [...items].sort((a, b) =>
    sort === "qty" ? b.qty - a.qty : sort === "margin" ? (a.marginPct ?? Infinity) - (b.marginPct ?? Infinity) : b.gross_paise - a.gross_paise,
  );
  const uncosted = items.filter((i) => i.margin_paise === null);
  const sum = items.reduce(
    (a, i) => ({ qty: a.qty + i.qty, gross: a.gross + i.gross_paise, fees: a.fees + i.fees_paise, net: a.net + i.net_paise }),
    { qty: 0, gross: 0, fees: 0, net: 0 },
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented name="Channel" value={channel} onChange={setChannel} options={CHANNEL_OPTIONS} />
      </div>
      {!items.length ? (
        <Empty />
      ) : (
        <>
          <section className={card}>
            <h2 className="font-display text-h4">Top 10 by gross sales{channel === "all" ? "" : ` on ${CHANNEL_NAME[channel]}`}</h2>
            <div className="mt-4">
              <HBars
                color={channel === "all" ? CHANNEL_COLOR.direct : CHANNEL_COLOR[channel]}
                rows={items.slice(0, 10).map((i) => ({ key: i.menu_code, label: i.name, value: i.gross_paise, display: rs(i.gross_paise), note: `${i.qty} sold` }))}
              />
            </div>
          </section>

          <section className={card}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-h4">All items</h2>
              <Segmented
                name="Sort by"
                value={sort}
                onChange={setSort}
                options={[
                  { id: "gross", label: "Sales" },
                  { id: "qty", label: "Qty" },
                  { id: "margin", label: "Lowest margin" },
                ]}
              />
            </div>
            <div className="relative mt-3 overflow-x-auto">
              <table className="w-full min-w-[48rem] text-small">
                <thead>
                  <tr className="border-b border-surface-2">
                    <th className={th}>Item</th>
                    <th className={thR}>Qty</th>
                    <th className={thR}>Gross</th>
                    <th className={thR}>Commission & fees</th>
                    <th className={thR}>Net</th>
                    <th className={thR}>Cost</th>
                    <th className={thR}>Margin</th>
                    <th className={thR}>Margin %</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((i) => {
                    const low = i.marginPct !== null && i.marginPct < red;
                    return (
                      <tr key={i.menu_code} className="border-b border-surface-2">
                        <td className={td}>{i.name}</td>
                        <td className={tdR}>{i.qty}</td>
                        <td className={tdR}>{rs(i.gross_paise)}</td>
                        <td className={tdR}>{rs(i.fees_paise)}</td>
                        <td className={tdR}>{rs(i.net_paise)}</td>
                        <td className={tdR}>{i.margin_paise === null ? "–" : rs(i.cost_paise)}</td>
                        <td className={tdR}>{rs(i.margin_paise)}</td>
                        <td className={`${tdR} whitespace-nowrap`}>
                          {i.marginPct === null ? (
                            <span className="text-muted">not costed</span>
                          ) : low ? (
                            <span className="font-semibold text-warning">
                              <span aria-hidden="true">▼ </span>
                              {i.marginPct.toFixed(1)}%<span className="sr-only"> (below {red}%)</span>
                            </span>
                          ) : (
                            `${i.marginPct.toFixed(1)}%`
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="font-bold">
                    <td className={td}>Total</td>
                    <td className={tdR}>{sum.qty}</td>
                    <td className={tdR}>{rs(sum.gross)}</td>
                    <td className={tdR}>{rs(sum.fees)}</td>
                    <td className={tdR}>{rs(sum.net)}</td>
                    <td className={tdR} />
                    <td className={tdR} />
                    <td className={tdR} />
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-caption text-muted">
              ▼ = margin below {red}% (the Costing screen&apos;s red flag). Each order&apos;s amount and fees are shared across its items by menu price. Cost = food
              incl. wastage + packaging + utilities, as costed when the order came in.
              {uncosted.length > 0 && ` ${uncosted.length} item${uncosted.length > 1 ? "s have" : " has"} no margin because the recipe isn't fully costed (Costing screen).`}
            </p>
          </section>
        </>
      )}
    </div>
  );
}

// ── Payouts ──────────────────────────────────────────────────────────────────

function lastWeek(today: string) {
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday
  const start = addDays(today, -dow - 7);
  return { start, end: addDays(start, 6) };
}

/** Rupees typed by the owner → paise. Negative allowed (adjustments). Undefined = not a number. */
function toPaise(t: string): number | undefined {
  const n = Number(t.replace(/[,\s]/g, "").replace(/^Rs\.?/i, ""));
  return t.trim() === "" || !Number.isFinite(n) ? undefined : Math.round(n * 100);
}

export function PayoutsTab({ data, onChange }: { data: ReportBundle; onChange: () => void }) {
  const lw = lastWeek(istToday());
  const [form, setForm] = useState({ channel: "swiggy", start: lw.start, end: lw.end, paid_on: "", amount: "", reference: "", note: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tol, setTol] = useState(String(data.reconTolPaise / 100));
  const runs = unsettledRuns(data.unsettled);
  const flagged = data.settlements.filter((s) => s.flagged);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const amount = toPaise(form.amount);
    if (amount === undefined) return setMsg({ ok: false, text: "Enter the amount credited, in rupees." });
    if (form.end < form.start) return setMsg({ ok: false, text: "The period ends before it starts." });
    const { error } = await supabase.from("settlements").insert({
      channel: form.channel,
      period_start: form.start,
      period_end: form.end,
      paid_on: form.paid_on || null,
      amount_paise: amount,
      reference: form.reference.trim() || null,
      note: form.note.trim() || null,
    });
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: `${CHANNEL_NAME[form.channel as Channel]} settlement for ${rangeLabel(form.start, form.end)} saved.` });
    setForm({ ...form, amount: "", reference: "", note: "", paid_on: "" });
    onChange();
  }

  async function remove(id: number, what: string) {
    if (!confirm(`Delete the ${what} settlement?`)) return;
    const { error } = await supabase.from("settlements").delete().eq("id", id);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Settlement deleted." });
    onChange();
  }

  async function saveTol() {
    const p = toPaise(tol);
    if (p === undefined || p < 0) return setMsg({ ok: false, text: "Tolerance must be 0 or more rupees." });
    try {
      must(await supabase.from("settings").update({ recon_tol_paise: p }).eq("id", 1));
      setMsg({ ok: true, text: `Tolerance set to ${rs(p)}.` });
      onChange();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  }

  return (
    <div className="space-y-6">
      {msg && (msg.ok ? <Notice>{msg.text}</Notice> : <ErrorText>{msg.text}</ErrorText>)}

      <section className={card}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-h4">Settlements in this period</h2>
            <p className="mt-1 text-small text-muted">
              Expected = our net payout for the orders on those days. Off by more than {rs(data.reconTolPaise)} is flagged.
              {flagged.length > 0 && <strong className="text-warning"> {flagged.length} to check.</strong>}
            </p>
          </div>
          <label className="flex items-end gap-2">
            <span className="block">
              <span className={label}>Tolerance (Rs)</span>
              <input className={`${field} mt-1 w-28`} inputMode="decimal" value={tol} onChange={(e) => setTol(e.target.value)} />
            </span>
            <button type="button" className={btn.ghost} onClick={saveTol}>
              Save
            </button>
          </label>
        </div>
        {!data.settlements.length ? (
          <p className="mt-4 text-muted">No settlements entered for these dates. Add one from a Swiggy / Zomato statement below.</p>
        ) : (
          <div className="relative mt-4 overflow-x-auto">
            <table className="w-full min-w-[52rem] text-small">
              <thead>
                <tr className="border-b border-surface-2">
                  <th className={th}>Channel</th>
                  <th className={th}>Order days</th>
                  <th className={th}>Paid on · ref</th>
                  <th className={thR}>Orders</th>
                  <th className={thR}>Expected</th>
                  <th className={thR}>Actual</th>
                  <th className={thR}>Difference</th>
                  <th className={th}>Status</th>
                  <th className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.settlements.map((s) => {
                  const st = reconStatus(s);
                  return (
                    <tr key={s.id} className="border-b border-surface-2 align-top">
                      <td className={td}>{CHANNEL_NAME[s.channel]}</td>
                      <td className={`${td} whitespace-nowrap`}>{rangeLabel(s.period_start, s.period_end)}</td>
                      <td className={`${td} text-muted`}>
                        {s.paid_on ?? "–"}
                        {s.reference && <span className="block text-caption">{s.reference}</span>}
                        {s.note && <span className="block text-caption">{s.note}</span>}
                      </td>
                      <td className={tdR}>{s.orders}</td>
                      <td className={tdR}>{rs(s.expected_paise, { paise: true })}</td>
                      <td className={tdR}>{rs(s.actual_paise, { paise: true })}</td>
                      <td className={`${tdR} ${s.flagged ? "font-semibold text-warning" : ""}`}>{rs(s.diff_paise, { paise: true, sign: true })}</td>
                      <td className={td}>
                        <span className={`inline-flex items-center gap-1 whitespace-nowrap ${st.tone === "warn" ? "font-semibold text-warning" : "text-success"}`}>
                          <span aria-hidden="true">{st.tone === "warn" ? "⚠" : "✓"}</span>
                          {st.label}
                        </span>
                      </td>
                      <td className={td}>
                        <button type="button" className="min-h-11 text-small text-muted hover:text-danger" onClick={() => remove(s.id, `${CHANNEL_NAME[s.channel]} ${rangeLabel(s.period_start, s.period_end)}`)}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={card}>
        <h2 className="font-display text-h4">Awaiting payout</h2>
        <p className="mt-1 text-small text-muted">Partner order days that no settlement covers yet (all dates, not just this period).</p>
        {!runs.length ? (
          <p className="mt-4 text-muted">Nothing outstanding.</p>
        ) : (
          <ul className="mt-4 divide-y divide-surface-2">
            {runs.map((r) => (
              <li key={`${r.channel}-${r.from}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-small">
                <span>
                  {CHANNEL_NAME[r.channel]} · {rangeLabel(r.from, r.to)} · {r.orders} orders
                </span>
                <span className="tabular-nums">{rs(r.expected_paise)} expected</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={add} className={`${card} space-y-4`}>
        <h2 className="font-display text-h4">Add a settlement</h2>
        <p className="text-small text-muted">From the Swiggy / Zomato payout statement: the order days it covers and the amount credited to the bank.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className={label}>Platform</span>
            <select className={`${field} mt-1`} value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>
              <option value="swiggy">Swiggy</option>
              <option value="zomato">Zomato</option>
            </select>
          </label>
          <label className="block">
            <span className={label}>Orders from</span>
            <input type="date" required className={`${field} mt-1`} value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} />
          </label>
          <label className="block">
            <span className={label}>Orders to</span>
            <input type="date" required className={`${field} mt-1`} value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} />
          </label>
          <label className="block">
            <span className={label}>Paid on (optional)</span>
            <input type="date" className={`${field} mt-1`} value={form.paid_on} onChange={(e) => setForm({ ...form, paid_on: e.target.value })} />
          </label>
          <label className="block">
            <span className={label}>Amount credited (Rs)</span>
            <input className={`${field} mt-1`} inputMode="decimal" placeholder="e.g. 9688.50" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </label>
          <label className="block">
            <span className={label}>UTR / statement no. (optional)</span>
            <input className={`${field} mt-1`} maxLength={100} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
          </label>
          <label className="block sm:col-span-2">
            <span className={label}>Note (optional)</span>
            <input className={`${field} mt-1`} maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </label>
        </div>
        <button type="submit" className={btn.primary}>
          Save settlement
        </button>
      </form>
    </div>
  );
}

// ── Peak hours ───────────────────────────────────────────────────────────────

export function PeakTab({ data }: { data: ReportBundle }) {
  const [channel, setChannel] = useState<Channel | "all">("all");
  const [metric, setMetric] = useState<"orders" | "gross_paise">("orders");
  const grid = heatGrid(data.heat, channel, metric);
  const hours = heatHours(grid);
  const top = peak(grid);
  const describe = (v: number) => (metric === "orders" ? `${v} order${v === 1 ? "" : "s"}` : rs(v));
  const display = metric === "orders" ? grid : grid.map((r) => r.map((v) => Math.round(v / 100)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented name="Channel" value={channel} onChange={setChannel} options={CHANNEL_OPTIONS} />
        <Segmented
          name="Measure"
          value={metric}
          onChange={setMetric}
          options={[
            { id: "orders", label: "Orders" },
            { id: "gross_paise", label: "Sales (Rs)" },
          ]}
        />
      </div>
      {!top ? (
        <Empty />
      ) : (
        <section className={card}>
          <h2 className="font-display text-h4">
            Busiest: {WEEKDAYS[top.weekday - 1]} {hourLabel(top.hour)}–{hourLabel((top.hour + 1) % 24)}
            <span className="ml-2 font-body text-body font-normal text-muted">({describe(top.value)})</span>
          </h2>
          <p className="mt-1 text-small text-muted">Order time in IST, {rangeLabel(data.from, data.to)}. Hover a cell for details.</p>
          <div className="mt-4">
            <Heatmap grid={display} hours={hours} describe={(v) => (metric === "orders" ? describe(v) : `Rs ${v.toLocaleString("en-IN")}`)} />
          </div>
        </section>
      )}
    </div>
  );
}
