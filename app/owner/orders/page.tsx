"use client";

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
  rpc,
  when,
  type Channel,
} from "@/lib/owner/data";
import { fmtQty, orderUsage } from "@/lib/stock";
import { supabase } from "@/lib/supabase/client";
import { btn, card } from "@/lib/ui";

type Order = {
  id: number;
  channel: Channel;
  ordered_at: string;
  note: string | null;
  voided_at: string | null;
  order_lines: { menu_code: string; qty: number }[];
};

async function load() {
  const [items, ingredients, recipes, orders] = await Promise.all([
    loadItems(),
    loadIngredients(),
    loadRecipes(),
    supabase.from("orders").select("id, channel, ordered_at, note, voided_at, order_lines(menu_code, qty)").order("id", { ascending: false }).limit(20),
  ]);
  return { items, itemsByCode: byCode(items), ingredients: byCode(ingredients), recipes, orders: must<Order[]>(orders) };
}

/**
 * Swiggy and Zomato don't send orders to us, so each order is entered here.
 * Saving deducts every ingredient by recipe.
 */
export default function OrdersPage() {
  const { data, error } = useLive(load, ["orders", "menu_items", "ingredients"]);
  const [channel, setChannel] = useState<Channel>("direct");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);

  const lines = Object.entries(qty)
    .filter(([, n]) => n > 0)
    .map(([menu_code, n]) => ({ menu_code, qty: n }));
  const usage = data ? orderUsage(lines, data.recipes) : new Map<string, number>();

  const bump = (code: string, d: number) => {
    setQty({ ...qty, [code]: Math.max(0, (qty[code] ?? 0) + d) });
    setSaved("");
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    if (!lines.length) return setFormError("Add at least one item.");
    setBusy(true);
    try {
      const id = await rpc<number>("record_order", { p_channel: channel, p_lines: lines, p_note: note });
      setSaved(`Order #${id} saved. Stock deducted.`);
      setQty({});
      setNote("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function voidOrder(o: Order) {
    if (!confirm(`Void order #${o.id}? Its ingredients go back into stock.`)) return;
    try {
      await rpc("void_order", { p_order_id: o.id });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <>
      <PageHeader title="Record order" />
      <p className="mt-2 text-small text-muted">Enter each order from WhatsApp, Swiggy or Zomato. Stock is deducted by recipe.</p>
      <ErrorText>{error}</ErrorText>

      {!data ? (
        <Loading what="menu" />
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
          <form onSubmit={submit} className={`${card} space-y-5`}>
            <fieldset>
              <legend className={label}>Channel</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {(Object.keys(CHANNEL_LABEL) as Channel[]).map((c) => (
                  <label
                    key={c}
                    className={`flex min-h-11 cursor-pointer items-center rounded-control px-4 text-small font-semibold ${
                      channel === c ? "bg-accent text-accent-on" : "bg-surface-2"
                    }`}
                  >
                    <input type="radio" name="channel" value={c} checked={channel === c} onChange={() => setChannel(c)} className="sr-only" />
                    {CHANNEL_LABEL[c]}
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className={label}>Items</legend>
              <ul className="mt-2 divide-y divide-surface-2">
                {data.items
                  .filter((i) => i.is_active)
                  .map((i) => (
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
              {data.items.every((i) => !i.is_active) && (
                <p className="text-small text-muted">No items are switched on. Turn some on in Menu first.</p>
              )}
            </fieldset>

            <div>
              <label htmlFor="note" className={label}>Note</label>
              <input id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional, e.g. Swiggy order ID" className={`${field} mt-2`} />
            </div>

            {usage.size > 0 && (
              <div className="rounded-control bg-surface-2 p-3 text-caption text-muted tabular-nums">
                <p className="font-semibold text-text">This will use:</p>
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
              {busy ? "Saving…" : `Save order${lines.length ? ` (${lines.reduce((s, l) => s + l.qty, 0)} items)` : ""}`}
            </button>
          </form>

          <section aria-labelledby="recent-h" className={`${card} h-fit`}>
            <h2 id="recent-h" className="font-display text-h4">Recent orders</h2>
            {data.orders.length === 0 ? (
              <p className="mt-2 text-small text-muted">None yet.</p>
            ) : (
              <ul className="mt-3 space-y-3 text-small">
                {data.orders.map((o) => (
                  <li key={o.id} className={`border-t border-surface-2 pt-3 first:border-0 first:pt-0 ${o.voided_at ? "text-muted line-through" : ""}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold">
                        #{o.id} · {CHANNEL_LABEL[o.channel]}
                        <span className="font-normal text-muted"> · {when(o.ordered_at)}</span>
                      </p>
                      {!o.voided_at && (
                        <button type="button" onClick={() => voidOrder(o)} className="min-h-11 px-2 text-caption text-muted hover:text-danger">
                          Void<span className="sr-only"> order {o.id}</span>
                        </button>
                      )}
                    </div>
                    <p className="text-muted">
                      {o.order_lines.map((l) => `${l.qty} × ${data.itemsByCode.get(l.menu_code)?.name ?? l.menu_code}`).join(", ")}
                    </p>
                    {o.note && <p className="text-caption text-muted">{o.note}</p>}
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
