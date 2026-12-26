"use client";

import { useState } from "react";
import { ErrorText, field, label, Loading, Notice } from "@/components/owner/ui";
import { useLive } from "@/components/owner/useLive";
import { ASPECTS, FB_CHANNEL_NAME, FB_CHANNELS, LOW_RATING_MAX, PHONE_KEEP_DAYS, SOURCE_NAME, type FbChannel, type FbSource } from "@/lib/feedback/constants";
import { must, when } from "@/lib/owner/data";
import { supabase } from "@/lib/supabase/client";
import { btn, card } from "@/lib/ui";

type Item = { menu_code: string; menu_items: { name: string } | null };
type InboxRow = {
  id: string;
  created_at: string;
  source: FbSource;
  channel: FbChannel | null;
  rating: number;
  taste: number | null;
  crispiness: number | null;
  temperature: number | null;
  packaging: number | null;
  portion: number | null;
  message: string | null;
  phone: string | null;
  coupon_sent_at: string | null;
  feedback_items: Item[];
  orders: { external_order_id: string | null } | null;
};

const LIMIT = 100;

async function load() {
  const [rows, alerts, settings] = await Promise.all([
    supabase
      .from("feedback")
      .select(
        "id, created_at, source, channel, rating, taste, crispiness, temperature, packaging, portion, message, phone, coupon_sent_at, feedback_items(menu_code, menu_items(name)), orders(external_order_id)",
      )
      .order("created_at", { ascending: false })
      .limit(LIMIT),
    supabase.from("alerts").select("feedback_id").eq("kind", "low_rating").is("resolved_at", null),
    supabase.from("settings").select("coupon_note").single(),
  ]);
  return {
    rows: must<unknown>(rows) as InboxRow[],
    open: new Set(must<{ feedback_id: string }[]>(alerts).map((a) => a.feedback_id)),
    couponNote: must<{ coupon_note: string | null }>(settings).coupon_note ?? "",
  };
}

const chip = (on: boolean) =>
  `inline-flex min-h-11 items-center rounded-control px-4 text-small font-semibold focus-visible:outline-none focus-visible:ring-2 ring-accent ${
    on ? "bg-accent text-accent-on" : "bg-surface text-text hover:bg-surface-2"
  }`;

export function Inbox({ initialView }: { initialView: "all" | "low" }) {
  const { data, error } = useLive(load, ["feedback", "alerts", "settings"]);
  const [view, setView] = useState<"all" | "low" | "coupon">(initialView);
  const [channel, setChannel] = useState<FbChannel | "all">("all");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(what: () => PromiseLike<{ error: { message: string } | null }>, okText: string) {
    const { error: e } = await what();
    setMsg(e ? { ok: false, text: e.message } : { ok: true, text: okText });
  }

  if (!data) return error ? <ErrorText>{error}</ErrorText> : <Loading what="feedback" />;

  const rows = data.rows.filter(
    (r) =>
      (channel === "all" || (r.channel ?? "other") === channel) &&
      (view === "all" || (view === "low" ? r.rating <= LOW_RATING_MAX : !!r.phone && !r.coupon_sent_at)),
  );
  const lowOpen = data.rows.filter((r) => data.open.has(r.id)).length;
  const toSend = data.rows.filter((r) => r.phone && !r.coupon_sent_at).length;

  return (
    <div className="space-y-6">
      {msg && (msg.ok ? <Notice>{msg.text}</Notice> : <ErrorText>{msg.text}</ErrorText>)}

      <CouponNote value={data.couponNote} onSaved={(m) => setMsg(m)} />

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={view === "all"} className={chip(view === "all")} onClick={() => setView("all")}>
          All
        </button>
        <button type="button" aria-pressed={view === "low"} className={chip(view === "low")} onClick={() => setView("low")}>
          Needs attention (1–{LOW_RATING_MAX}){lowOpen ? ` · ${lowOpen} open` : ""}
        </button>
        <button type="button" aria-pressed={view === "coupon"} className={chip(view === "coupon")} onClick={() => setView("coupon")}>
          Coupons to send{toSend ? ` · ${toSend}` : ""}
        </button>
        <span className="mx-1 hidden h-6 w-px bg-surface-2 sm:block" aria-hidden="true" />
        <label className="flex items-center gap-2 text-small">
          <span className="text-muted">Channel</span>
          <select className={`${field} h-11 w-auto`} value={channel} onChange={(e) => setChannel(e.target.value as FbChannel | "all")}>
            <option value="all">All</option>
            {FB_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {FB_CHANNEL_NAME[c]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!rows.length ? (
        <p className={`${card} text-muted`}>
          {view === "low" ? "No low ratings. Nice." : view === "coupon" ? "No coupons waiting." : "No feedback yet. Put the QR sticker on every package."}
        </p>
      ) : (
        <ul className="space-y-4">
          {rows.map((r) => {
            const low = r.rating <= LOW_RATING_MAX;
            const open = data.open.has(r.id);
            const items = r.feedback_items.map((i) => i.menu_items?.name ?? i.menu_code);
            return (
              <li key={r.id} className={`${card} ${low ? "border-l-4 border-danger" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className={`font-display text-h3 tabular-nums ${low ? "text-danger" : ""}`}>
                        {low && <span aria-hidden="true">▼ </span>}
                        {r.rating}
                        <span className="text-body text-muted"> / 5</span>
                      </span>
                      {open && <span className="rounded-full bg-danger px-2 py-0.5 text-caption font-semibold text-bg">Needs follow-up</span>}
                    </p>
                    <p className="text-caption text-muted">
                      {SOURCE_NAME[r.source]} · {FB_CHANNEL_NAME[r.channel ?? "other"]} · {when(r.created_at)}
                      {r.orders?.external_order_id ? ` · order ${r.orders.external_order_id}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="min-h-11 px-2 text-small text-muted hover:text-danger"
                    onClick={() => confirm("Delete this feedback?") && run(() => supabase.from("feedback").delete().eq("id", r.id), "Deleted.")}
                  >
                    Delete
                  </button>
                </div>

                {items.length > 0 && <p className="mt-2 text-small text-muted">Ordered: {items.join(", ")}</p>}

                <p className="mt-3 flex flex-wrap gap-2 text-caption">
                  {ASPECTS.filter((a) => r[a.key] !== null).map((a) => {
                    const v = r[a.key]!;
                    return (
                      <span key={a.key} className={`rounded-full bg-surface-2 px-2.5 py-1 ${v <= 2 ? "font-semibold text-warning" : "text-muted"}`}>
                        {v <= 2 && <span aria-hidden="true">▼ </span>}
                        {a.label} {v}/5
                        {v <= 2 && <span className="sr-only"> (low)</span>}
                      </span>
                    );
                  })}
                </p>

                {r.message && <p className="mt-3 whitespace-pre-wrap">“{r.message}”</p>}

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {open && (
                    <button
                      type="button"
                      className={btn.ghost}
                      onClick={() =>
                        run(
                          () => supabase.from("alerts").update({ resolved_at: new Date().toISOString(), resolution: "done" }).eq("feedback_id", r.id).is("resolved_at", null),
                          "Marked handled.",
                        )
                      }
                    >
                      Mark handled
                    </button>
                  )}
                  {r.phone && (
                    <CouponActions
                      row={r}
                      note={data.couponNote}
                      onMarked={() => run(() => supabase.from("feedback").update({ coupon_sent_at: new Date().toISOString() }).eq("id", r.id), "Coupon marked as sent.")}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {data.rows.length >= LIMIT && <p className="text-caption text-muted">Showing the latest {LIMIT}.</p>}
    </div>
  );
}

function CouponActions({ row, note, onMarked }: { row: InboxRow; note: string; onMarked: () => void }) {
  if (row.coupon_sent_at) return <span className="text-small text-success">✓ Coupon sent {when(row.coupon_sent_at)}</span>;
  if (!note.trim()) return <span className="text-small text-warning">Set your coupon message above to send coupons.</span>;
  const text =
    row.rating <= LOW_RATING_MAX
      ? `Hi, this is Crunch Cartel. We're sorry your order wasn't right, and thank you for telling us. ${note}`
      : `Hi, this is Crunch Cartel. Thanks for your feedback! ${note}`;
  return (
    <>
      <a className={btn.primary} target="_blank" rel="noreferrer" href={`https://wa.me/91${row.phone}?text=${encodeURIComponent(text)}`}>
        Send coupon on WhatsApp
      </a>
      <button type="button" className={btn.ghost} onClick={onMarked}>
        Mark coupon sent
      </button>
      <span className="w-full text-caption text-muted">Number …{row.phone!.slice(-4)} is deleted automatically {PHONE_KEEP_DAYS} days after the feedback.</span>
    </>
  );
}

function CouponNote({ value, onSaved }: { value: string; onSaved: (m: { ok: boolean; text: string }) => void }) {
  const [text, setText] = useState(value);
  return (
    <section className={card}>
      <label htmlFor="coupon" className={label}>
        Coupon message
      </label>
      <p className="mt-1 text-small text-muted">
        What customers who leave a number get, e.g. “10% off your next WhatsApp order: use code CRUNCH10”. You send it from the buttons below.
      </p>
      <div className="mt-3 flex flex-wrap items-start gap-2">
        <input id="coupon" className={`${field} min-w-0 flex-1`} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
        <button
          type="button"
          className={btn.ghost}
          onClick={async () => {
            const { error } = await supabase.from("settings").update({ coupon_note: text.trim() || null }).eq("id", 1);
            onSaved(error ? { ok: false, text: error.message } : { ok: true, text: "Coupon message saved." });
          }}
        >
          Save
        </button>
      </div>
    </section>
  );
}
