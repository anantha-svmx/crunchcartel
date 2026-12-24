"use client";

import { useState } from "react";
import { ErrorText, field, Loading, Notice, PageHeader, TextLink } from "@/components/owner/ui";
import { useLive } from "@/components/owner/useLive";
import { loadIngredients, loadRecipes, must, rpc, type OwnerIngredient } from "@/lib/owner/data";
import { fmtQty } from "@/lib/stock";
import { supabase } from "@/lib/supabase/client";
import { btn, card } from "@/lib/ui";

async function load() {
  const [ingredients, recipes] = await Promise.all([loadIngredients(), loadRecipes()]);
  const usedIn = new Map<string, number>();
  for (const r of recipes) usedIn.set(r.ingredient_code, (usedIn.get(r.ingredient_code) ?? 0) + 1);
  // Low stock first, then by name.
  ingredients.sort((a, b) => Number(b.is_low) - Number(a.is_low) || a.name.localeCompare(b.name));
  return { ingredients, usedIn };
}

export default function StockPage() {
  const { data, error } = useLive(load, ["ingredients", "recipes"]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [counting, setCounting] = useState<string | null>(null);

  async function saveLevel(i: OwnerIngredient, text: string) {
    const t = text.trim();
    const next = t === "" ? null : Number(t);
    if (next !== null && !(next >= 0)) return setMsg({ ok: false, text: `${i.name}: reorder level must be 0 or more.` });
    if (next === i.reorder_level) return;
    try {
      must(await supabase.from("ingredients").update({ reorder_level: next }).eq("code", i.code));
      setMsg({ ok: true, text: `${i.name}: reorder level saved.` });
    } catch (e) {
      setMsg({ ok: false, text: `Not saved: ${e instanceof Error ? e.message : e}` });
    }
  }

  async function saveCount(i: OwnerIngredient, form: HTMLFormElement) {
    const f = new FormData(form);
    const counted = Number(String(f.get("counted")).trim());
    if (String(f.get("counted")).trim() === "" || !(counted >= 0)) {
      return setMsg({ ok: false, text: "Enter the counted quantity (0 or more)." });
    }
    try {
      await rpc("set_stock_count", { p_ingredient_code: i.code, p_counted: counted, p_note: String(f.get("note") ?? "") });
      setMsg({ ok: true, text: `${i.name}: stock set to ${fmtQty(counted)} ${i.unit}.` });
      setCounting(null);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  }

  return (
    <>
      <PageHeader title="Ingredients & stock">
        <div className="flex gap-2">
          <TextLink href="/owner/stock/purchase">+ Add purchase</TextLink>
          <TextLink href="/owner/stock/wastage">Log wastage</TextLink>
        </div>
      </PageHeader>
      <p className="mt-2 text-small text-muted">
        Use <strong className="text-text">Count</strong> for opening stock and regular stock-takes. Orders and wastage
        deduct automatically.
      </p>
      <ErrorText>{error || (msg && !msg.ok ? msg.text : "")}</ErrorText>
      <Notice>{msg?.ok ? msg.text : ""}</Notice>

      {!data ? (
        <Loading what="stock" />
      ) : (
        <div className={`${card} mt-6 overflow-x-auto !p-0`}>
          <table className="w-full min-w-[640px] text-small tabular-nums">
            <thead className="text-left text-caption text-muted">
              <tr>
                <th className="p-4 font-semibold">Ingredient</th>
                <th className="font-semibold">In stock</th>
                <th className="font-semibold">Reorder at</th>
                <th className="font-semibold">Status</th>
                <th className="p-4 text-right font-semibold">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.ingredients.map((i) => (
                <tr key={i.code} className="border-t border-surface-2 align-top">
                  <td className="p-4">
                    <span className="font-semibold">{i.name}</span>
                    <span className="block text-caption text-muted">
                      {i.code} · used in {data.usedIn.get(i.code) ?? 0} item(s){i.is_minor ? " · minor" : ""}
                    </span>
                  </td>
                  <td className={`py-4 ${i.stock_qty < 0 ? "text-danger" : ""}`}>
                    {fmtQty(i.stock_qty)} {i.unit}
                  </td>
                  <td className="py-2">
                    <div className="flex items-center gap-2">
                      <input
                        key={`${i.code}-${i.reorder_level}`}
                        aria-label={`${i.name} reorder level in ${i.unit}`}
                        defaultValue={i.reorder_level ?? ""}
                        placeholder="None"
                        inputMode="decimal"
                        onBlur={(e) => saveLevel(i, e.target.value)}
                        className={`${field} w-24`}
                      />
                      <span className="text-caption text-muted">{i.unit}</span>
                    </div>
                  </td>
                  <td className="py-4">
                    {i.stock_qty < 0 ? (
                      <span className="text-danger">Below zero: count it</span>
                    ) : i.is_low ? (
                      <span className="text-warning">Low stock</span>
                    ) : (
                      <span className="text-success">OK</span>
                    )}
                  </td>
                  <td className="p-2 text-right">
                    {counting === i.code ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          saveCount(i, e.currentTarget);
                        }}
                        className="ml-auto flex max-w-xs flex-col gap-2"
                      >
                        <label className="sr-only" htmlFor={`count-${i.code}`}>Counted {i.unit}</label>
                        <input id={`count-${i.code}`} name="counted" autoFocus inputMode="decimal" placeholder={`Counted (${i.unit})`} className={field} />
                        <label className="sr-only" htmlFor={`note-${i.code}`}>Note</label>
                        <input id={`note-${i.code}`} name="note" placeholder="Note (optional)" className={field} />
                        <div className="flex justify-end gap-2">
                          <button type="button" onClick={() => setCounting(null)} className={btn.ghost}>Cancel</button>
                          <button type="submit" className={btn.primary}>Save count</button>
                        </div>
                      </form>
                    ) : (
                      <button type="button" onClick={() => setCounting(i.code)} className={btn.ghost}>
                        Count<span className="sr-only"> {i.name}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
