"use client";

import { useEffect, useState } from "react";
import { ErrorText, field, label } from "@/components/owner/ui";
import { loadItems, rpc, type OwnerItem } from "@/lib/owner/data";
import { istToday } from "@/lib/reports/model";
import { supabase } from "@/lib/supabase/client";
import { btn, card } from "@/lib/ui";

/** Type in a rating and review copied from the Swiggy / Zomato partner app. */
export function PartnerReview({ onSaved }: { onSaved: () => void }) {
  const [platform, setPlatform] = useState<"swiggy" | "zomato">("swiggy");
  const [date, setDate] = useState(istToday());
  const [orderId, setOrderId] = useState("");
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<OwnerItem[]>([]);
  const [linked, setLinked] = useState<string[] | null>(null); // item names of the matching order, if we have it
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(() => {
    loadItems().then(setMenu, () => {});
  }, []);

  // Look the order up as the ID is typed: if we have it, its items are used automatically.
  useEffect(() => {
    const id = orderId.trim();
    setLinked(null);
    if (!id) return;
    const t = setTimeout(async () => {
      const { data } = await supabase.from("orders").select("order_lines(menu_code)").eq("channel", platform).eq("external_order_id", id).maybeSingle();
      const lines = (data as { order_lines: { menu_code: string }[] } | null)?.order_lines;
      if (lines) setLinked(lines.map((l) => menu.find((m) => m.code === l.menu_code)?.name ?? l.menu_code));
    }, 300);
    return () => clearTimeout(t);
  }, [orderId, platform, menu]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaved("");
    if (!rating) return setError("Pick the star rating (1 to 5).");
    try {
      await rpc("add_partner_review", {
        p_channel: platform,
        p_rating: rating,
        p_message: text.trim() || null,
        p_date: date || null,
        p_external_order_id: orderId.trim() || null,
        p_items: linked ? null : [...picked],
      });
      setSaved(`${platform === "swiggy" ? "Swiggy" : "Zomato"} review saved.`);
      setRating(0);
      setText("");
      setOrderId("");
      setPicked(new Set());
      setTimeout(onSaved, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <form onSubmit={save} className={`${card} max-w-2xl space-y-5`}>
      <p className="text-small text-muted">
        Copy a rating and review from the Swiggy / Zomato partner app. Nothing is scraped, and no partner password is stored here.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={label}>Platform</span>
          <select className={`${field} mt-1`} value={platform} onChange={(e) => setPlatform(e.target.value as "swiggy" | "zomato")}>
            <option value="swiggy">Swiggy</option>
            <option value="zomato">Zomato</option>
          </select>
        </label>
        <label className="block">
          <span className={label}>Review date</span>
          <input type="date" className={`${field} mt-1`} value={date} max={istToday()} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>

      <fieldset>
        <legend className={label}>
          Rating <span className="text-danger">*</span>
        </legend>
        <div className="mt-2 flex gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer">
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="peer sr-only" />
              <span className="grid size-12 place-items-center rounded-control bg-surface-2 font-display text-h4 text-muted shadow-neu-inset peer-checked:bg-accent peer-checked:text-accent-on peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
                {n}
              </span>
              <span className="sr-only">{n} out of 5</span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="block">
        <span className={label}>Review text (optional)</span>
        <textarea className={`${field} mt-1 h-auto py-3`} rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
      </label>

      <label className="block">
        <span className={label}>Order ID (optional)</span>
        <input className={`${field} mt-1`} value={orderId} onChange={(e) => setOrderId(e.target.value)} placeholder="The ID shown on the partner order" />
        <span className="mt-1 block text-caption text-muted">
          {linked ? `Found the order: ${linked.join(", ")}. The review is linked to these items.` : orderId.trim() ? "Not in our orders: pick the items below, if you know them." : "With an ID we can link the review to what was ordered."}
        </span>
      </label>

      {!linked && menu.length > 0 && (
        <details className="rounded-control bg-surface-2/60 p-3">
          <summary className="min-h-11 cursor-pointer font-semibold">Which items? (optional){picked.size ? ` · ${picked.size} picked` : ""}</summary>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2">
            {menu.map((m) => (
              <li key={m.code}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-2 hover:bg-surface-2">
                  <input
                    type="checkbox"
                    checked={picked.has(m.code)}
                    onChange={(e) => setPicked((p) => (e.target.checked ? new Set(p).add(m.code) : new Set([...p].filter((c) => c !== m.code))))}
                    className="size-5 accent-[#E8B04A]"
                  />
                  <span className="text-small">{m.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </details>
      )}

      <ErrorText>{error}</ErrorText>
      {saved && (
        <p role="status" className="text-small text-success">
          {saved}
        </p>
      )}
      <button type="submit" className={btn.primary}>
        Save review
      </button>
    </form>
  );
}
