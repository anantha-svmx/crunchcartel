"use client";

import { useState } from "react";
import { ErrorText, field, label, Loading, Notice, PageHeader, TextLink } from "@/components/owner/ui";
import { useLive } from "@/components/owner/useLive";
import { byCode, loadIngredients, must, rpc, when } from "@/lib/owner/data";
import { fmtQty } from "@/lib/stock";
import { supabase } from "@/lib/supabase/client";
import { btn, card } from "@/lib/ui";

const REASONS = ["Expired", "Dropped / spilt", "Burnt / overcooked", "Customer return", "Staff meal", "Other"];

type Movement = { id: number; ingredient_code: string; delta: number; reason: string | null; stock_after: number; created_at: string };

async function load() {
  const [ingredients, log] = await Promise.all([
    loadIngredients(),
    supabase
      .from("stock_movements")
      .select("id, ingredient_code, delta, reason, stock_after, created_at")
      .eq("kind", "wastage")
      .order("id", { ascending: false })
      .limit(50),
  ]);
  return { ingredients, byCode: byCode(ingredients), log: must<Movement[]>(log) };
}

export default function WastagePage() {
  const { data, error } = useLive(load, ["stock_movements", "ingredients"]);
  const [code, setCode] = useState("");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState(REASONS[0]);
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);

  const ing = data?.byCode.get(code);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    setSaved("");
    if (!ing) return setFormError("Choose the ingredient.");
    const n = Number(qty);
    if (!(n > 0)) return setFormError("Quantity must be more than 0.");
    if (reason === "Other" && !note.trim()) return setFormError("Say what happened in the note.");
    setBusy(true);
    try {
      await rpc("record_wastage", {
        p_ingredient_code: code,
        p_qty: n,
        p_reason: note.trim() ? `${reason}: ${note.trim()}` : reason,
      });
      setSaved(`Logged: ${fmtQty(n)} ${ing.unit} of ${ing.name}.`);
      setQty("");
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
      <PageHeader title="Wastage log" />
      <ErrorText>{error}</ErrorText>

      {!data ? (
        <Loading what="wastage" />
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_3fr]">
          <form onSubmit={submit} className={`${card} h-fit space-y-4`}>
            <div>
              <label htmlFor="ing" className={label}>Ingredient</label>
              <select id="ing" value={code} onChange={(e) => setCode(e.target.value)} className={`${field} mt-2`}>
                <option value="">Choose…</option>
                {data.ingredients.map((i) => (
                  <option key={i.code} value={i.code}>{i.name}</option>
                ))}
              </select>
              {ing && (
                <p className="mt-1 text-caption text-muted">
                  In stock: {fmtQty(ing.stock_qty)} {ing.unit}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="qty" className={label}>Quantity {ing ? `(${ing.unit})` : ""}</label>
              <input id="qty" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} className={`${field} mt-2`} />
            </div>
            <div>
              <label htmlFor="reason" className={label}>Reason</label>
              <select id="reason" value={reason} onChange={(e) => setReason(e.target.value)} className={`${field} mt-2`}>
                {REASONS.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="note" className={label}>Note {reason === "Other" ? "" : "(optional)"}</label>
              <input id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={150} className={`${field} mt-2`} />
            </div>
            <ErrorText>{formError}</ErrorText>
            <Notice>{saved}</Notice>
            <button type="submit" disabled={busy} className={busy ? btn.disabled : btn.primary}>
              {busy ? "Saving…" : "Log wastage"}
            </button>
          </form>

          <section aria-labelledby="log-h" className={`${card} overflow-x-auto`}>
            <h2 id="log-h" className="font-display text-h4">Last 50 entries</h2>
            {data.log.length === 0 ? (
              <p className="mt-2 text-small text-muted">Nothing wasted yet.</p>
            ) : (
              <table className="mt-3 w-full min-w-[480px] text-small tabular-nums">
                <thead className="text-left text-caption text-muted">
                  <tr>
                    <th className="py-1 font-semibold">When</th>
                    <th className="font-semibold">Ingredient</th>
                    <th className="font-semibold">Qty</th>
                    <th className="font-semibold">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {data.log.map((m) => {
                    const i = data.byCode.get(m.ingredient_code);
                    return (
                      <tr key={m.id} className="border-t border-surface-2">
                        <td className="py-2 text-muted">{when(m.created_at)}</td>
                        <td>{i?.name ?? m.ingredient_code}</td>
                        <td className="text-danger">
                          {fmtQty(-m.delta)} {i?.unit}
                        </td>
                        <td className="text-muted">{m.reason}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}
    </>
  );
}
