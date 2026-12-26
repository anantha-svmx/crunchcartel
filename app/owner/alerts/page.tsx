"use client";

import Link from "next/link";
import { useState } from "react";
import { ErrorText, Loading, PageHeader } from "@/components/owner/ui";
import { useLive } from "@/components/owner/useLive";
import { must, when, type Alert } from "@/lib/owner/data";
import { supabase } from "@/lib/supabase/client";
import { btn, card } from "@/lib/ui";

async function load() {
  const [open, recent] = await Promise.all([
    supabase.from("alerts").select("*").is("resolved_at", null).order("created_at", { ascending: false }),
    supabase.from("alerts").select("*").not("resolved_at", "is", null).order("resolved_at", { ascending: false }).limit(20),
  ]);
  return { open: must<Alert[]>(open), recent: must<Alert[]>(recent) };
}

// Partner apps can only be switched in their own dashboards, so the owner ticks each one off.
const STEPS = {
  item_off: {
    title: "Turn OFF on Swiggy/Zomato",
    swiggy: "Swiggy Partner app → Menu → find the item → switch to Out of stock",
    zomato: "Zomato Restaurant Partner app → Menu → find the item → switch Off",
  },
  item_on: {
    title: "Turn ON on Swiggy/Zomato",
    swiggy: "Swiggy Partner app → Menu → find the item → switch to In stock",
    zomato: "Zomato Restaurant Partner app → Menu → find the item → switch On",
  },
} as const;

const RESOLUTION: Record<string, string> = {
  done: "Done",
  superseded: "Cancelled: stock changed again",
  dismissed: "Dismissed",
  restocked: "Restocked",
};

export default function AlertsPage() {
  const { data, error } = useLive(load, ["alerts"]);
  const [saveError, setSaveError] = useState("");

  async function patch(id: number, values: Partial<Alert>) {
    setSaveError("");
    try {
      must(await supabase.from("alerts").update(values).eq("id", id));
    } catch (e) {
      setSaveError(`Not saved: ${e instanceof Error ? e.message : e}`);
    }
  }

  return (
    <>
      <PageHeader title="Alerts" />
      <ErrorText>{error || saveError}</ErrorText>

      {!data ? (
        <Loading what="alerts" />
      ) : (
        <>
          {data.open.length === 0 ? (
            <p className={`${card} mt-6 text-success`}>All clear. Nothing to switch, nothing running low, no unhappy customers waiting.</p>
          ) : (
            <ul className="mt-6 grid gap-4 md:grid-cols-2">
              {data.open.map((a) =>
                a.kind === "low_stock" ? (
                  <li key={a.id} className={`${card} border-l-4 border-warning`}>
                    <p className="text-caption font-semibold uppercase tracking-wider text-warning">Low stock</p>
                    <p className="mt-1 font-semibold">{a.message.replace(/^Low stock: /, "")}</p>
                    <p className="text-caption text-muted">{when(a.created_at)}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link href="/owner/stock/purchase" className={btn.primary}>Add purchase</Link>
                      <button type="button" onClick={() => patch(a.id, { resolved_at: new Date().toISOString(), resolution: "dismissed" })} className={btn.ghost}>
                        Dismiss
                      </button>
                    </div>
                  </li>
                ) : a.kind === "low_rating" ? (
                  <li key={a.id} className={`${card} border-l-4 border-danger`}>
                    <p className="text-caption font-semibold uppercase tracking-wider text-danger">Low rating</p>
                    <p className="mt-1 font-semibold">{a.message}</p>
                    <p className="text-caption text-muted">{when(a.created_at)}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link href="/owner/feedback?view=low" className={btn.primary}>Open feedback</Link>
                      <button type="button" onClick={() => patch(a.id, { resolved_at: new Date().toISOString(), resolution: "done" })} className={btn.ghost}>
                        Mark handled
                      </button>
                    </div>
                  </li>
                ) : (
                  <li key={a.id} className={`${card} border-l-4 ${a.kind === "item_off" ? "border-danger" : "border-success"}`}>
                    <p className={`text-caption font-semibold uppercase tracking-wider ${a.kind === "item_off" ? "text-danger" : "text-success"}`}>
                      {STEPS[a.kind].title}
                    </p>
                    <p className="mt-1 font-semibold">{a.message.replace(/^Turn (OFF|ON) on Swiggy\/Zomato: /, "")}</p>
                    <p className="text-caption text-muted">
                      {when(a.created_at)} · Website already {a.kind === "item_off" ? "shows it sold out" : "shows it available"}.
                    </p>
                    <fieldset className="mt-3 space-y-2">
                      <legend className="sr-only">Checklist</legend>
                      {(["swiggy", "zomato"] as const).map((p) => {
                        const done = a[`${p}_done`];
                        return (
                          <label key={p} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control bg-surface-2 p-3">
                            <input
                              type="checkbox"
                              checked={done}
                              onChange={(e) => patch(a.id, { [`${p}_done`]: e.target.checked })}
                              className="mt-0.5 size-5 shrink-0 accent-[#E8B04A]"
                            />
                            <span className={`text-small ${done ? "text-muted line-through" : ""}`}>
                              <span className="font-semibold capitalize">{p}</span>
                              <span className="block text-caption text-muted">{STEPS[a.kind as keyof typeof STEPS][p]}</span>
                            </span>
                          </label>
                        );
                      })}
                    </fieldset>
                  </li>
                ),
              )}
            </ul>
          )}

          {data.recent.length > 0 && (
            <details className={`${card} mt-8`}>
              <summary className="cursor-pointer font-display text-h4">Recently closed ({data.recent.length})</summary>
              <ul className="mt-3 space-y-2 text-small">
                {data.recent.map((a) => (
                  <li key={a.id} className="flex flex-wrap justify-between gap-2 border-t border-surface-2 pt-2">
                    <span>{a.message}</span>
                    <span className="text-caption text-muted">
                      {RESOLUTION[a.resolution ?? ""] ?? a.resolution} · {when(a.resolved_at!)}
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
