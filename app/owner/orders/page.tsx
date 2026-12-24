"use client";

import Link from "next/link";
import { useState } from "react";
import { VegMark } from "@/components/VegMark";
import { ErrorText, field, label, Loading, Notice, PageHeader } from "@/components/owner/ui";
import { useLive } from "@/components/owner/useLive";
import {
  byCode,
  CHANNEL_LABEL,
  loadIngredients,
  loadItems,
  loadRecipes,
  must,
  parseRupees,
  rpc,
  rs,
  when,
  type Channel,
} from "@/lib/owner/data";
import { STATUS_LABEL, type Status } from "@/lib/orders/status";
import { fmtQty, orderUsage } from "@/lib/stock";
import { supabase } from "@/lib/supabase/client";
import { btn, card } from "@/lib/ui";

type Recent = {
  id: number;
  channel: Channel;
  external_order_id: string | null;
  status: Status;
  amount_paise: number | null;
  ordered_at: string;
  source: string;
  order_lines: { menu_code: string; qty: number }[];
};

const PRICE_COLUMN = { direct: "direct_price_paise", swiggy: "swiggy_price_paise", zomato: "zomato_price_paise" } as const;

async function load() {
  const [items, ingredients, recipes, recent] = await Promise.all([
    loadItems(),
    loadIngredients(),
    loadRecipes(),
    supabase
      .from("orders")
      .select("id, channel, external_order_id, status, amount_paise, ordered_at, source, order_lines(menu_code, qty)")
      .order("id", { ascending: false })
      .limit(15),
  ]);
  return { items, itemsByCode: byCode(items), ingredients: byCode(ingredients), recipes, recent: must<Recent[]>(recent) };
}

/**
 * Quick entry: direct orders (WhatsApp, phone) and Swiggy/Zomato orders from the partner tablet.
 * The order lands on the dashboard as New and its stock is deducted by recipe.
 */
export default function NewOrderPage() {
  const { data, error } = useLive(load, ["orders", "menu_items", "ingredients"]);
  const [channel, setChannel] = useState<Channel>("swiggy");
  const [externalId, setExternalId] = useState("");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [search, setSearch] = useState("");
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);

  const lines = Object.entries(qty)
    .filter(([, n]) => n > 0)
    .map(([menu_code, n]) => ({ menu_code, qty: n }));
  const usage = data ? orderUsage(lines, data.recipes) : new Map<string, number>();

  // Suggested amount from this channel's prices; null if any item has no price there.
  const suggested = data && lines.length
    ? lines.reduce<number | null>((sum, l) => {
        const p = data.itemsByCode.get(l.menu_code)?.[PRICE_COLUMN[channel]] ?? null;
        return sum === null || p === null ? null : sum + p * l.qty;
      }, 0)
    : null;

  const bump = (code: string, d: number) => {
    setQty({ ...qty, [code]: Math.max(0, (qty[code] ?? 0) + d) });
    setSaved("");
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    if (channel !== "direct" && !externalId.trim()) return setFormError(`Enter the ${CHANNEL_LABEL[channel]} order ID.`);
    if (!lines.length) return setFormError("Add at least one item.");
    const typed = parseRupees(amount);
    if (typed === undefined) return setFormError("Amount must be a number above 0.");
    if (typed === null && suggested === null) return setFormError(`Enter the amount: some items have no ${CHANNEL_LABEL[channel]} price.`);

    setBusy(true);
    try {
      const id = await rpc<number>("create_order", {
        p_channel: channel,
        p_lines: lines,
        p_amount_paise: typed,
        p_external_order_id: channel === "direct" ? null : externalId.trim(),
        p_note: note,
      });
      setSaved(`Order ${channel === "direct" ? `#${id}` : externalId.trim()} is on the dashboard as New.`);
      setQty({});
      setExternalId("");
      setAmount("");
      setNote("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const visible = data?.items.filter((i) => i.is_active && i.name.toLowerCase().includes(search.trim().toLowerCase())) ?? [];

  return (
    <>
      <PageHeader title="New order">
        <Link href="/owner/orders/import" className="inline-flex min-h-11 items-center font-semibold text-accent hover:underline">
          Import CSV →
        </Link>
      </PageHeader>
      <ErrorText>{error}</ErrorText>

      {!data ? (
        <Loading what="menu" />
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
          <form onSubmit={submit} className={`${card} space-y-5`}>
            <fieldset>
              <legend className={label}>Channel</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {(["swiggy", "zomato", "direct"] as Channel[]).map((c) => (
                  <label
                    key={c}
                    className={`flex min-h-11 cursor-pointer items-center rounded-control px-4 text-small font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${
                      channel === c ? "bg-accent text-accent-on" : "bg-surface-2"
                    }`}
                  >
                    <input type="radio" name="channel" value={c} checked={channel === c} onChange={() => setChannel(c)} className="sr-only" />
                    {CHANNEL_LABEL[c]}
                  </label>
                ))}
              </div>
            </fieldset>

            {channel !== "direct" && (
              <div>
                <label htmlFor="ext" className={label}>
                  {CHANNEL_LABEL[channel]} order ID <span className="text-danger">*</span>
                </label>
                <input
                  id="ext"
                  value={externalId}
                  onChange={(e) => setExternalId(e.target.value)}
                  autoComplete="off"
                  maxLength={64}
                  placeholder="From the partner app"
                  className={`${field} mt-2`}
                />
              </div>
            )}

            <fieldset>
              <legend className={label}>Items</legend>
              <label htmlFor="search" className="sr-only">Search items</label>
              <input id="search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className={`${field} mt-2`} />
              <ul className="mt-2 max-h-[28rem] divide-y divide-surface-2 overflow-y-auto">
                {visible.map((i) => (
                  <li key={i.code} className="flex items-center gap-3 py-1">
                    <VegMark veg={i.is_veg} />
                    <span className="flex-1 text-small">
                      {i.name}
                      {i.is_sold_out && <span className="ml-2 text-caption text-danger">sold out</span>}
                    </span>
                    <button type="button" aria-label={`One less ${i.name}`} onClick={() => bump(i.code, -1)} className="grid size-11 place-items-center rounded-control bg-surface-2 text-h4">
                      −
                    </button>
                    <span className="w-6 text-center tabular-nums" aria-live="polite">{qty[i.code] ?? 0}</span>
                    <button type="button" aria-label={`One more ${i.name}`} onClick={() => bump(i.code, 1)} className="grid size-11 place-items-center rounded-control bg-surface-2 text-h4">
                      +
                    </button>
                  </li>
                ))}
              </ul>
              {data.items.every((i) => !i.is_active) && <p className="text-small text-muted">No items are switched on. Turn some on in Menu first.</p>}
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="amount" className={label}>Amount (Rs)</label>
                <input
                  id="amount"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder={suggested === null ? "Required" : String(suggested / 100)}
                  className={`${field} mt-2`}
                />
                <p className="mt-1 text-caption text-muted">
                  {suggested === null ? "Type the bill total." : `Leave empty to use ${rs(suggested)} from ${CHANNEL_LABEL[channel]} prices.`}
                </p>
              </div>
              <div>
                <label htmlFor="note" className={label}>Note</label>
                <input id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Optional, e.g. extra dip" className={`${field} mt-2`} />
              </div>
            </div>

            {usage.size > 0 && (
              <div className="rounded-control bg-surface-2 p-3 text-caption text-muted tabular-nums">
                <p className="font-semibold text-text">Stock this uses:</p>
                {[...usage].map(([code, n]) => {
                  const ing = data.ingredients.get(code);
                  const after = ing ? ing.stock_qty - n : 0;
                  return (
                    <p key={code} className={after < 0 ? "text-danger" : ""}>
                      {ing?.name ?? code}: {fmtQty(n)} {ing?.unit} (leaves {fmtQty(after)})
                    </p>
                  );
                })}
              </div>
            )}

            <ErrorText>{formError}</ErrorText>
            <Notice>{saved}</Notice>
            <button type="submit" disabled={busy || !lines.length} className={busy || !lines.length ? btn.disabled : btn.primary}>
              {busy ? "Saving…" : `Add order${lines.length ? ` (${lines.reduce((s, l) => s + l.qty, 0)} items)` : ""}`}
            </button>
          </form>

          <section aria-labelledby="recent-h" className={`${card} h-fit`}>
            <h2 id="recent-h" className="font-display text-h4">Latest orders</h2>
            {data.recent.length === 0 ? (
              <p className="mt-2 text-small text-muted">None yet.</p>
            ) : (
              <ul className="mt-3 space-y-3 text-small">
                {data.recent.map((o) => (
                  <li key={o.id} className="border-t border-surface-2 pt-3 first:border-0 first:pt-0">
                    <p className="flex justify-between gap-2 font-semibold">
                      <span>
                        {o.external_order_id ?? `#${o.id}`} · {CHANNEL_LABEL[o.channel]}
                      </span>
                      <span className={o.status === "cancelled" ? "text-danger" : "text-muted"}>{STATUS_LABEL[o.status]}</span>
                    </p>
                    <p className="text-muted">
                      {o.order_lines.map((l) => `${l.qty} × ${data.itemsByCode.get(l.menu_code)?.name ?? l.menu_code}`).join(", ")}
                    </p>
                    <p className="text-caption text-muted tabular-nums">
                      {when(o.ordered_at)} · {rs(o.amount_paise)}
                      {o.source === "import" && " · imported"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}
