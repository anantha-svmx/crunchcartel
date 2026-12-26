"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ErrorText, Loading, PageHeader, field } from "@/components/owner/ui";
import { useLive } from "@/components/owner/useLive";
import { useOrderAlarm } from "@/components/owner/useOrderAlarm";
import { CHANNEL_LABEL, must, rpc, rs, type Channel } from "@/lib/owner/data";
import {
  ADVANCE_LABEL,
  cancelReturnsStock,
  fmtMinutes,
  istDayStart,
  nextStatus,
  OPEN,
  prepMinutes,
  previousStatus,
  slaState,
  STATUS_LABEL,
  todayKpis,
  type OrderTimes,
  type Status,
} from "@/lib/orders/status";
import { supabase } from "@/lib/supabase/client";
import { btn, card } from "@/lib/ui";

type Order = OrderTimes & {
  id: number;
  channel: Channel;
  external_order_id: string | null;
  note: string | null;
  source: "app" | "import";
  picked_up_at: string | null;
  delivered_at: string | null;
  order_lines: { menu_code: string; qty: number }[];
};

const OPEN_LIST = OPEN.join(",");

async function load() {
  const since = new Date(istDayStart(Date.now())).toISOString();
  const [orders, menu, settings] = await Promise.all([
    supabase
      .from("orders")
      .select("id, channel, external_order_id, note, source, status, amount_paise, ordered_at, accepted_at, preparing_at, ready_at, picked_up_at, delivered_at, cancelled_at, order_lines(menu_code, qty)")
      .or(`ordered_at.gte.${since},ready_at.gte.${since},status.in.(${OPEN_LIST})`)
      .order("ordered_at"),
    supabase.from("menu_items").select("code, name"),
    supabase.from("settings").select("sla_minutes").maybeSingle(),
  ]);
  return {
    orders: must<Order[]>(orders),
    names: new Map(must<{ code: string; name: string }[]>(menu).map((m) => [m.code, m.name])),
    sla: must<{ sla_minutes: number } | null>(settings)?.sla_minutes ?? 20,
  };
}

export default function DashboardPage() {
  const { data, error, reload } = useLive(load, ["orders", "settings"]);
  const [now, setNow] = useState(() => Date.now());
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const newIds = useMemo(() => (data?.orders ?? []).filter((o) => o.status === "new").map((o) => o.id), [data]);
  const alarm = useOrderAlarm(newIds);

  useEffect(() => {
    document.title = newIds.length ? `(${newIds.length}) New order${newIds.length > 1 ? "s" : ""} | Crunch Cartel` : "Dashboard | Crunch Cartel owner";
  }, [newIds.length]);

  async function move(o: Order, to: Status) {
    if (to === "cancelled") {
      const stockNote = cancelReturnsStock(o.status) ? "Its stock goes back." : "Prep has started, so its stock stays used.";
      if (!confirm(`Cancel ${label(o)}? ${stockNote}`)) return;
    }
    setBusy(o.id);
    setActionError("");
    try {
      await rpc("set_order_status", { p_order_id: o.id, p_status: to });
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function saveSla(text: string) {
    const n = Number(text);
    if (!Number.isInteger(n) || n < 1 || n > 240 || n === data?.sla) return;
    try {
      must(await supabase.from("settings").update({ sla_minutes: n }).eq("id", 1));
    } catch (e) {
      setActionError(`SLA not saved: ${e instanceof Error ? e.message : e}`);
    }
  }

  const kpis = data ? todayKpis(data.orders, now) : null;
  const done = data?.orders.filter((o) => !OPEN.includes(o.status) && new Date(o.ordered_at).getTime() >= istDayStart(now)) ?? [];

  return (
    <>
      <PageHeader title="Today">
        <div className="flex flex-wrap items-center gap-2">
          {alarm.needsTap ? (
            <button type="button" onClick={alarm.enable} className={btn.primary}>
              🔔 Tap to enable sound
            </button>
          ) : (
            <button type="button" onClick={alarm.toggle} aria-pressed={alarm.enabled} className={btn.ghost}>
              {alarm.enabled ? "🔔 Sound on" : "🔕 Sound off"}
            </button>
          )}
          <Link href="/owner/orders" className={btn.ghost}>
            + New order
          </Link>
        </div>
      </PageHeader>
      <ErrorText>{error || actionError}</ErrorText>

      {!data || !kpis ? (
        <Loading what="orders" />
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="Orders" value={String(kpis.orders)} />
            <Kpi label="Revenue" value={rs(kpis.revenuePaise)} hint="excl. cancelled" />
            <Kpi
              label="Avg prep"
              value={kpis.avgPrepMinutes === null ? "–" : `${Math.round(kpis.avgPrepMinutes)} min`}
              tone={kpis.avgPrepMinutes !== null && kpis.avgPrepMinutes > data.sla ? "text-danger" : undefined}
              hint={
                <span className="inline-flex items-center gap-1">
                  SLA
                  <input
                    key={data.sla}
                    aria-label="Prep time limit in minutes"
                    defaultValue={data.sla}
                    inputMode="numeric"
                    onBlur={(e) => saveSla(e.target.value)}
                    className={`${field} h-7 w-12 px-1 text-center text-caption`}
                  />
                  min
                </span>
              }
            />
            <Kpi label="Cancelled" value={String(kpis.cancellations)} tone={kpis.cancellations ? "text-danger" : undefined} />
          </dl>

          <div className="-mx-4 mt-6 flex snap-x gap-4 overflow-x-auto px-4 pb-4 md:mx-0 md:grid md:grid-cols-5 md:overflow-visible md:px-0">
            {OPEN.map((status) => {
              const list = data.orders.filter((o) => o.status === status);
              return (
                <section key={status} aria-labelledby={`col-${status}`} className="w-72 shrink-0 snap-start md:w-auto">
                  <h2 id={`col-${status}`} className="flex items-center justify-between font-display text-h4">
                    {STATUS_LABEL[status]}
                    <span className={`rounded-full px-2 text-small tabular-nums ${status === "new" && list.length ? "bg-danger text-bg" : "bg-surface-2 text-muted"}`}>
                      {list.length}
                    </span>
                  </h2>
                  <ul className="mt-3 space-y-3">
                    {list.map((o) => (
                      <li key={o.id}>
                        <OrderCard order={o} names={data.names} now={now} sla={data.sla} busy={busy === o.id} onMove={(to) => move(o, to)} />
                      </li>
                    ))}
                    {!list.length && <li className="rounded-card border border-dashed border-surface-2 p-4 text-center text-caption text-muted">Empty</li>}
                  </ul>
                </section>
              );
            })}
          </div>

          {done.length > 0 && (
            <details className={`${card} mt-6`}>
              <summary className="cursor-pointer font-display text-h4">Done today ({done.length})</summary>
              <ul className="mt-3 space-y-2 text-small">
                {done
                  .slice()
                  .reverse()
                  .map((o) => (
                    <li key={o.id} className="flex flex-wrap justify-between gap-2 border-t border-surface-2 pt-2">
                      <span>
                        <span className="font-semibold">{label(o)}</span> · {items(o, data.names)}
                      </span>
                      <span className={`tabular-nums ${o.status === "cancelled" ? "text-danger" : "text-muted"}`}>
                        {STATUS_LABEL[o.status]} · {rs(o.amount_paise)}
                        {(() => {
                          const p = prepMinutes(o, now);
                          return p === null ? "" : ` · prep ${Math.round(p)} min`;
                        })()}
                      </span>
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </>
      )}
    </>
  );
}

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: React.ReactNode; tone?: string }) {
  return (
    <div className={`${card} !p-4`}>
      <dt className="text-caption uppercase tracking-wider text-muted">{label}</dt>
      <dd className={`mt-1 font-display text-h3 tabular-nums ${tone ?? ""}`}>{value}</dd>
      {hint && <dd className="mt-1 text-caption text-muted">{hint}</dd>}
    </div>
  );
}

const label = (o: Order) => (o.external_order_id ? `${CHANNEL_LABEL[o.channel].split(" ")[0]} ${o.external_order_id}` : `#${o.id}`);
const items = (o: Order, names: Map<string, string>) => o.order_lines.map((l) => `${l.qty} × ${names.get(l.menu_code) ?? l.menu_code}`).join(", ");

const SLA_STYLE = { ok: "text-success", warn: "text-warning", late: "text-danger" } as const;

function OrderCard({
  order: o,
  names,
  now,
  sla,
  busy,
  onMove,
}: {
  order: Order;
  names: Map<string, string>;
  now: number;
  sla: number;
  busy: boolean;
  onMove: (to: Status) => void;
}) {
  const next = nextStatus(o.status);
  const back = previousStatus(o.status);
  const prep = prepMinutes(o, now);
  const state = slaState(o, now, sla);
  const waiting = (now - new Date(o.ordered_at).getTime()) / 60_000;

  return (
    <article
      className={`rounded-card bg-surface p-4 shadow-neu ${state === "late" ? "ring-2 ring-danger" : o.status === "new" ? "ring-2 ring-accent" : ""}`}
      aria-label={`${label(o)}, ${STATUS_LABEL[o.status]}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{label(o)}</p>
          <p className="text-caption text-muted">
            {CHANNEL_LABEL[o.channel]} · {new Date(o.ordered_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}
          </p>
        </div>
        <p className="font-display text-h4 tabular-nums text-accent">{rs(o.amount_paise)}</p>
      </div>

      <ul className="mt-2 text-small">
        {o.order_lines.map((l) => (
          <li key={l.menu_code}>
            <span className="tabular-nums font-semibold">{l.qty} ×</span> {names.get(l.menu_code) ?? l.menu_code}
          </li>
        ))}
      </ul>
      {o.note && <p className="mt-1 text-caption text-muted">“{o.note}”</p>}

      {o.status === "new" && (
        <p className={`mt-2 text-caption tabular-nums ${waiting > 5 ? "text-warning" : "text-muted"}`}>Waiting {fmtMinutes(waiting)}</p>
      )}
      {prep !== null && (
        <p className={`mt-2 font-display text-h4 tabular-nums ${state ? SLA_STYLE[state] : "text-muted"}`} role={state === "late" ? "alert" : undefined}>
          ⏱ {fmtMinutes(prep)}
          {state === "late" && <span className="ml-2 text-caption">over {sla} min</span>}
          {!state && <span className="ml-2 text-caption">prep</span>}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {next && ADVANCE_LABEL[o.status] && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onMove(next)}
            className={`${o.status === "new" ? btn.primary : "inline-flex h-12 items-center justify-center rounded-control bg-surface-2 px-4 font-bold text-accent hover:bg-line/40 focus-visible:outline-none focus-visible:ring-2 ring-accent"} flex-1 disabled:opacity-60`}
          >
            {ADVANCE_LABEL[o.status]}
          </button>
        )}
        {back && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onMove(back)}
            title={`Back to ${STATUS_LABEL[back]}`}
            className="min-h-12 rounded-control px-3 text-small text-muted hover:bg-surface-2 hover:text-text"
          >
            Undo<span className="sr-only"> to {STATUS_LABEL[back]}</span>
          </button>
        )}
        {o.status !== "cancelled" && (
          <Link
            href={`/owner/feedback/sticker?order=${o.id}`}
            target="_blank"
            title="Print this order's feedback QR sticker"
            className="inline-flex min-h-12 items-center rounded-control px-3 text-small text-muted hover:bg-surface-2 hover:text-text"
          >
            Sticker<span className="sr-only"> (opens in a new tab)</span>
          </Link>
        )}
        <button type="button" disabled={busy} onClick={() => onMove("cancelled")} className="min-h-12 rounded-control px-3 text-small text-muted hover:bg-surface-2 hover:text-danger">
          Cancel<span className="sr-only"> order</span>
        </button>
      </div>
    </article>
  );
}
