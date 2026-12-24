"use client";

import { useState } from "react";
import { ErrorText, field, label, Loading, Notice, PageHeader, TextLink } from "@/components/owner/ui";
import { useLive } from "@/components/owner/useLive";
import { byCode, loadIngredients, must, parseRupees, rpc, rs } from "@/lib/owner/data";
import { fmtQty } from "@/lib/stock";
import { supabase } from "@/lib/supabase/client";
import { btn, card } from "@/lib/ui";

type Line = { key: number; ingredient_code: string; qty: string; cost: string };
type Purchase = {
  id: number;
  purchased_on: string;
  supplier: string | null;
  purchase_lines: { ingredient_code: string; qty: number; cost_paise: number | null }[];
};

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
let nextKey = 1;
const blank = (): Line => ({ key: nextKey++, ingredient_code: "", qty: "", cost: "" });

async function load() {
  const [ingredients, purchases] = await Promise.all([
    loadIngredients(),
    supabase
      .from("purchases")
      .select("id, purchased_on, supplier, purchase_lines(ingredient_code, qty, cost_paise)")
      .order("id", { ascending: false })
      .limit(10),
  ]);
  return { ingredients, byCode: byCode(ingredients), purchases: must<Purchase[]>(purchases) };
}

export default function AddPurchasePage() {
  const { data, error } = useLive(load, ["purchases", "ingredients"]);
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [date, setDate] = useState(today);
  const [supplier, setSupplier] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);

  const update = (key: number, patch: Partial<Line>) => {
    setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setSaved("");
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    const filled = lines.filter((l) => l.ingredient_code || l.qty || l.cost);
    if (!filled.length) return setFormError("Add at least one ingredient.");
    const codes = new Set<string>();
    const payload = [];
    for (const l of filled) {
      const name = data?.byCode.get(l.ingredient_code)?.name ?? "a line";
      if (!l.ingredient_code) return setFormError("Pick an ingredient on every line, or clear the line.");
      if (codes.has(l.ingredient_code)) return setFormError(`${name} is on two lines. Combine them into one.`);
      codes.add(l.ingredient_code);
      const qty = Number(l.qty);
      if (!(qty > 0)) return setFormError(`${name}: quantity must be more than 0.`);
      const cost = parseRupees(l.cost);
      if (cost === undefined) return setFormError(`${name}: cost must be a number, or empty.`);
      payload.push({ ingredient_code: l.ingredient_code, qty, cost_paise: cost });
    }

    setBusy(true);
    try {
      await rpc("add_purchase", { p_lines: payload, p_supplier: supplier, p_purchased_on: date, p_note: note });
      setSaved(`Purchase saved: ${payload.length} ingredient(s) added to stock.`);
      setLines([blank()]);
      setSupplier("");
      setNote("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TextLink href="/owner/stock">← Stock</TextLink>
      <PageHeader title="Add purchase" />
      <ErrorText>{error}</ErrorText>

      {!data ? (
        <Loading what="ingredients" />
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
          <form onSubmit={submit} className={`${card} space-y-5`}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="date" className={label}>Date</label>
                <input id="date" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} className={`${field} mt-2`} />
              </div>
              <div>
                <label htmlFor="supplier" className={label}>Supplier</label>
                <input id="supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Optional" className={`${field} mt-2`} />
              </div>
            </div>

            <fieldset className="space-y-3">
              <legend className={label}>What came in</legend>
              {lines.map((l, idx) => {
                const ing = data.byCode.get(l.ingredient_code);
                return (
                  <div key={l.key} className="grid grid-cols-[1fr_6rem_6rem_auto] items-end gap-2">
                    <div>
                      <label htmlFor={`ing-${l.key}`} className="text-caption text-muted">Ingredient {idx + 1}</label>
                      <select
                        id={`ing-${l.key}`}
                        value={l.ingredient_code}
                        onChange={(e) => update(l.key, { ingredient_code: e.target.value })}
                        className={`${field} mt-1`}
                      >
                        <option value="">Choose…</option>
                        {data.ingredients.map((i) => (
                          <option key={i.code} value={i.code}>{i.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`qty-${l.key}`} className="text-caption text-muted">Qty {ing ? `(${ing.unit})` : ""}</label>
                      <input id={`qty-${l.key}`} inputMode="decimal" value={l.qty} onChange={(e) => update(l.key, { qty: e.target.value })} className={`${field} mt-1`} />
                    </div>
                    <div>
                      <label htmlFor={`cost-${l.key}`} className="text-caption text-muted">Cost (Rs)</label>
                      <input id={`cost-${l.key}`} inputMode="decimal" value={l.cost} onChange={(e) => update(l.key, { cost: e.target.value })} placeholder="Optional" className={`${field} mt-1`} />
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove line ${idx + 1}`}
                      onClick={() => setLines(lines.length > 1 ? lines.filter((x) => x.key !== l.key) : [blank()])}
                      className="grid size-12 place-items-center rounded-control text-muted hover:bg-surface-2 hover:text-danger"
                    >
                      ✕
                    </button>
                    {ing?.pack_qty && (
                      <p className="col-span-4 -mt-1 text-caption text-muted">
                        1 pack = {fmtQty(ing.pack_qty)} {ing.unit}.{" "}
                        <button type="button" className="text-accent underline" onClick={() => update(l.key, { qty: String((Number(l.qty) || 0) + Number(ing.pack_qty)) })}>
                          + 1 pack
                        </button>
                      </p>
                    )}
                  </div>
                );
              })}
              <button type="button" onClick={() => setLines([...lines, blank()])} className={btn.ghost}>
                + Add line
              </button>
            </fieldset>

            <div>
              <label htmlFor="note" className={label}>Note</label>
              <input id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional, e.g. bill number" className={`${field} mt-2`} />
            </div>

            <ErrorText>{formError}</ErrorText>
            <Notice>{saved}</Notice>
            <button type="submit" disabled={busy} className={busy ? btn.disabled : btn.primary}>
              {busy ? "Saving…" : "Save purchase"}
            </button>
          </form>

          <section aria-labelledby="recent-h" className={`${card} h-fit`}>
            <h2 id="recent-h" className="font-display text-h4">Recent purchases</h2>
            {data.purchases.length === 0 ? (
              <p className="mt-2 text-small text-muted">None yet.</p>
            ) : (
              <ul className="mt-3 space-y-3 text-small">
                {data.purchases.map((p) => (
                  <li key={p.id} className="border-t border-surface-2 pt-3 first:border-0 first:pt-0">
                    <p className="font-semibold">
                      {new Date(p.purchased_on).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                      {p.supplier && <span className="font-normal text-muted"> · {p.supplier}</span>}
                    </p>
                    <ul className="text-muted tabular-nums">
                      {p.purchase_lines.map((l) => {
                        const i = data.byCode.get(l.ingredient_code);
                        return (
                          <li key={l.ingredient_code}>
                            {i?.name ?? l.ingredient_code}: {fmtQty(l.qty)} {i?.unit}
                            {l.cost_paise !== null && ` · ${rs(l.cost_paise)}`}
                          </li>
                        );
                      })}
                    </ul>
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
