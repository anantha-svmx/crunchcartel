"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { CHANNELS, costItem, type Data } from "@/lib/costing";

const rs = (paise: number) => `Rs ${Math.round(paise / 100)}`;
const input = "h-11 w-24 rounded-control bg-surface-2 px-3 tabular-nums text-text shadow-neu-inset focus-visible:ring-2 ring-accent";

export default function CostingCalculator() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [items, ingredients, recipes, channels, settings] = await Promise.all([
      supabase.from("menu_items").select("*").order("code"),
      supabase.from("ingredients").select("*").order("code"),
      supabase.from("recipes").select("*"),
      supabase.from("channels").select("*"),
      supabase.from("settings").select("*").maybeSingle(),
    ]);
    const failed = [items, ingredients, recipes, channels, settings].find((r) => r.error);
    if (failed?.error) return setError(`Could not load: ${failed.error.message}`);
    if (!settings.data) return setError("No data visible. Check the seed ran and this user has the owner role.");
    setError("");
    setData({ items: items.data!, ingredients: ingredients.data!, recipes: recipes.data!, channels: channels.data!, settings: settings.data });
  }, []);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setSignedIn(!!session));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    load();
    const channel = supabase
      .channel("costing")
      .on("postgres_changes", { event: "*", schema: "public" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [signedIn, load]);

  async function save(table: "ingredients" | "menu_items", code: string, column: string, value: number | null) {
    const { error } = await supabase.from(table).update({ [column]: value }).eq("code", code);
    if (error) return setError(`Not saved: ${error.message}`);
    await load();
  }

  async function signIn(form: HTMLFormElement) {
    const f = new FormData(form);
    const { error } = await supabase.auth.signInWithPassword({ email: String(f.get("email")), password: String(f.get("password")) });
    setError(error ? error.message : "");
  }

  // Rupee input saved as paise on blur; empty clears the value.
  const money = (label: string, paise: number | null, placeholder: string, onSave: (v: number | null) => void) => (
    <input
      key={`${label}-${paise}`} aria-label={label} className={input} inputMode="decimal"
      defaultValue={paise === null ? "" : paise / 100} placeholder={placeholder}
      onBlur={(e) => {
        const text = e.target.value.trim();
        const next = text === "" ? null : Math.round(Number(text) * 100);
        if (next !== null && !(next > 0)) { e.target.value = paise === null ? "" : String(paise / 100); return; }
        if (next !== paise) onSave(next);
      }}
    />
  );

  if (signedIn === false)
    return (
      <main className="mx-auto max-w-sm p-4">
        <h1 className="text-h2">Owner sign in</h1>
        <form className="mt-4 flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); signIn(e.currentTarget); }}>
          <input name="email" type="email" required aria-label="Email" placeholder="Email" className={`${input} !w-full`} />
          <input name="password" type="password" required aria-label="Password" placeholder="Password" className={`${input} !w-full`} />
          <button className="h-12 rounded-control bg-accent font-bold text-accent-on">Sign in</button>
        </form>
        <p role="alert" className="mt-3 text-danger">{error}</p>
      </main>
    );

  return (
    <main className="mx-auto max-w-5xl p-4">
      <h1 className="text-h2">Costing</h1>
      <p role="alert" className="text-danger">{error}</p>
      {!data ? <p className="text-muted">Loading costs…</p> : (
        <>
          <details className="mt-4 rounded-card bg-surface p-5 shadow-neu">
            <summary className="cursor-pointer text-h4">Ingredient pack prices (Rs)</summary>
            <ul className="mt-3 grid gap-2 md:grid-cols-2">
              {data.ingredients.map((i) => (
                <li key={i.code} className="flex items-center justify-between gap-3 text-small">
                  <span>
                    {i.name}
                    <span className="block text-muted">{i.pack_qty ? `per ${i.pack_qty} ${i.unit}` : "Set pack size in Supabase first"}</span>
                  </span>
                  {i.pack_qty && money(`${i.name} pack price`, i.pack_price_paise, "Price", (v) => save("ingredients", i.code, "pack_price_paise", v))}
                </li>
              ))}
            </ul>
          </details>

          <ul className="mt-6 grid gap-4 md:grid-cols-2 md:gap-6">
            {data.items.map((item) => {
              const c = costItem(item, data);
              return (
                <li key={item.code} className="rounded-card bg-surface p-5 shadow-neu">
                  <div className="flex justify-between gap-3">
                    <h2 className="text-h4">{item.name}</h2>
                    {c.red && <span className="text-caption text-danger">Low margin</span>}
                  </div>
                  <p className="text-caption text-muted">{item.portion}</p>
                  {c.food === null ? (
                    <p className="mt-2 text-small text-warning">Not costed. Missing: {c.blocking.join(", ")}</p>
                  ) : (
                    <p className="mt-2 text-small tabular-nums">Food {rs(c.food)}. Price for target food cost {rs(c.priceForFoodCost!)}</p>
                  )}
                  {c.gaps.length > 0 && <p className="text-caption text-warning">Excludes: {c.gaps.join(", ")}</p>}
                  <table className="mt-3 w-full text-small tabular-nums">
                    <thead className="text-left text-muted">
                      <tr><th>Channel</th><th>Price</th><th>Margin</th><th>Target price</th></tr>
                    </thead>
                    <tbody>
                      {CHANNELS.map((code) => {
                        const ch = c.channels.find((x) => x.code === code)!;
                        const low = ch.marginPct !== null && ch.marginPct * 10000 < data.settings.red_flag_bps;
                        return (
                          <tr key={code}>
                            <td className="capitalize">{code}</td>
                            <td className="py-1">
                              {money(`${item.name} ${code} price`, item[`${code}_price_paise`], String(item.benchmark_price_paise / 100),
                                (v) => save("menu_items", item.code, `${code}_price_paise`, v))}
                            </td>
                            <td className={low ? "text-danger" : "text-success"}>
                              {ch.margin === null ? "–" : `${rs(ch.margin)} (${Math.round(ch.marginPct! * 100)}%)`}
                            </td>
                            <td className="text-accent">{ch.suggested === null ? "–" : rs(ch.suggested)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </main>
  );
}
