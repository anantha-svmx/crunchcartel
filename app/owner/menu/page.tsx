"use client";

import Link from "next/link";
import { useState } from "react";
import { VegMark } from "@/components/VegMark";
import { ErrorText, Loading, Notice, PageHeader, PortionsBadge, Switch } from "@/components/owner/ui";
import { useLive } from "@/components/owner/useLive";
import { byCode, loadIngredients, loadItems, loadMinPortions, loadRecipes, must, rs, type OwnerItem } from "@/lib/owner/data";
import { portionsPossible } from "@/lib/stock";
import { supabase } from "@/lib/supabase/client";
import { card } from "@/lib/ui";

async function load() {
  const [items, ingredients, recipes, min] = await Promise.all([loadItems(), loadIngredients(), loadRecipes(), loadMinPortions()]);
  return { items, ingredients: byCode(ingredients), recipes, min };
}

/** What a customer sees on the website for this item. */
function websiteStatus(item: OwnerItem) {
  if (!item.is_active) return { text: "Off", tone: "text-muted" };
  if (item.direct_price_paise === null) return { text: "Hidden: no direct price", tone: "text-warning" };
  if (item.is_sold_out) return { text: "Sold out on website", tone: "text-danger" };
  return { text: "On website", tone: "text-success" };
}

export default function OwnerMenuPage() {
  const { data, error, reload } = useLive(load, ["menu_items", "ingredients", "recipes", "settings"]);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  async function toggle(item: OwnerItem, next: boolean) {
    setBusy(item.code);
    setSaveError("");
    try {
      must(await supabase.from("menu_items").update({ is_active: next }).eq("code", item.code));
      setNotice(`${item.name} is ${next ? "ON" : "OFF"} on the website. Switch it ${next ? "on" : "off"} on Swiggy and Zomato too.`);
      await reload();
    } catch (e) {
      setSaveError(`Not saved: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader title="Menu">
        {data && <p className="text-small text-muted">Items go sold out below {data.min} portions.</p>}
      </PageHeader>
      <ErrorText>{error || saveError}</ErrorText>
      <Notice tone="warning">{notice}</Notice>

      {!data ? (
        <Loading what="menu" />
      ) : (
        <ul className="mt-6 grid gap-3">
          {data.items.map((item, i) => {
            const p = portionsPossible(
              data.recipes.filter((r) => r.menu_code === item.code),
              data.ingredients,
            );
            const status = websiteStatus(item);
            const newCategory = item.categories?.name !== data.items[i - 1]?.categories?.name;
            return (
              <li key={item.code}>
                {newCategory && <h2 className="mb-2 mt-6 font-display text-h4 text-muted first:mt-0">{item.categories?.name}</h2>}
                <div className={`${card} flex flex-wrap items-center gap-x-4 gap-y-2 !p-4`}>
                  <VegMark veg={item.is_veg} />
                  <div className="min-w-40 flex-1">
                    <p className="font-semibold">{item.name}</p>
                    <p className="text-caption text-muted">
                      {item.code} · {item.portion}
                    </p>
                  </div>
                  <div className="w-28 text-small tabular-nums">
                    <p>{rs(item.direct_price_paise)}</p>
                    <PortionsBadge portions={p.portions} min={data.min} />
                  </div>
                  <p className={`w-40 text-caption ${status.tone}`}>{status.text}</p>
                  <Switch
                    checked={item.is_active}
                    disabled={busy === item.code}
                    onChange={(next) => toggle(item, next)}
                    label={`${item.name} on the menu`}
                  />
                  <Link
                    href={`/owner/menu/${item.code}`}
                    className="inline-flex min-h-11 items-center rounded-control px-3 font-semibold text-accent hover:bg-surface-2"
                  >
                    Edit<span className="sr-only"> {item.name}</span>
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
