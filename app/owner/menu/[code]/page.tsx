"use client";

import Image from "next/image";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorText, field, label, Loading, Notice, PageHeader, PortionsBadge, TextLink } from "@/components/owner/ui";
import { useLive } from "@/components/owner/useLive";
import {
  byCode,
  loadIngredients,
  loadMinPortions,
  must,
  parseRupees,
  type OwnerItem,
} from "@/lib/owner/data";
import { fmtQty, portionsPossible, type RecipeLine } from "@/lib/stock";
import { supabase } from "@/lib/supabase/client";
import { btn, card } from "@/lib/ui";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_MAX_BYTES = 2 * 1024 * 1024;

type Form = {
  portion: string;
  description: string;
  allergens: string;
  is_veg: boolean;
  is_bestseller: boolean;
  direct: string;
  swiggy: string;
  zomato: string;
  photo_url: string | null;
};

const toRupees = (p: number | null) => (p === null ? "" : String(p / 100));

export default function EditItemPage() {
  const { code } = useParams<{ code: string }>();
  const { data, error } = useLive(async () => {
    const [item, recipes, ingredients, min] = await Promise.all([
      supabase.from("menu_items").select("*, categories(name, sort_order)").eq("code", code).maybeSingle(),
      supabase.from("recipes").select("menu_code, ingredient_code, qty").eq("menu_code", code),
      loadIngredients(),
      loadMinPortions(),
    ]);
    return {
      item: must<OwnerItem | null>(item),
      recipes: must<RecipeLine[]>(recipes),
      ingredients: byCode(ingredients),
      min,
    };
  }, ["menu_items", "recipes", "ingredients"]);

  const [form, setForm] = useState<Form | null>(null);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);

  // Fill the form once; later live reloads update the stock table, not what you're typing.
  useEffect(() => {
    if (!data?.item || form) return;
    const i = data.item;
    setForm({
      portion: i.portion,
      description: i.description ?? "",
      allergens: i.allergens ?? "",
      is_veg: i.is_veg,
      is_bestseller: i.is_bestseller,
      direct: toRupees(i.direct_price_paise),
      swiggy: toRupees(i.swiggy_price_paise),
      zomato: toRupees(i.zomato_price_paise),
      photo_url: i.photo_url,
    });
  }, [data, form]);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data || (data.item && !form)) return <Loading what="item" />;
  if (!data.item || !form) return <ErrorText>No menu item with code {code}.</ErrorText>;

  const item = data.item;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm({ ...form, [k]: v });
    setSaved("");
  };
  const p = portionsPossible(data.recipes, data.ingredients);

  async function uploadPhoto(file: File) {
    setSaveError("");
    if (!PHOTO_TYPES.includes(file.type)) return setSaveError("Use a JPG, PNG or WebP photo.");
    if (file.size > PHOTO_MAX_BYTES) return setSaveError("Photo is over 2 MB. Resize it and try again.");
    setBusy(true);
    const ext = file.type.split("/")[1].replace("jpeg", "jpg");
    const path = `${item.code}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("menu-photos").upload(path, file, { contentType: file.type });
    setBusy(false);
    if (error) return setSaveError(`Upload failed: ${error.message}`);
    set("photo_url", supabase.storage.from("menu-photos").getPublicUrl(path).data.publicUrl);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaveError("");
    const prices = { direct: parseRupees(form!.direct), swiggy: parseRupees(form!.swiggy), zomato: parseRupees(form!.zomato) };
    const bad = Object.entries(prices).find(([, v]) => v === undefined);
    if (bad) return setSaveError(`The ${bad[0]} price must be a number above 0, or empty.`);
    if (!form!.portion.trim()) return setSaveError("Portion can't be empty.");
    if (form!.description.length > 160) return setSaveError("Keep the description to 160 characters.");

    setBusy(true);
    try {
      must(
        await supabase
          .from("menu_items")
          .update({
            portion: form!.portion.trim(),
            description: form!.description.trim() || null,
            allergens: form!.allergens.trim() || null,
            is_veg: form!.is_veg,
            is_bestseller: form!.is_bestseller,
            direct_price_paise: prices.direct,
            swiggy_price_paise: prices.swiggy,
            zomato_price_paise: prices.zomato,
            photo_url: form!.photo_url,
          })
          .eq("code", item.code),
      );
      setSaved("Saved. The website updates within a minute.");
    } catch (err) {
      setSaveError(`Not saved: ${err instanceof Error ? err.message : err}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TextLink href="/owner/menu">← Menu</TextLink>
      <PageHeader title={item.name}>
        <p className="text-small text-muted">
          {item.code} · {item.categories?.name}
        </p>
      </PageHeader>

      <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
        <form onSubmit={save} className={`${card} space-y-5`}>
          <fieldset>
            <legend className={label}>Prices (Rs)</legend>
            <div className="mt-2 grid grid-cols-3 gap-3">
              {(["direct", "swiggy", "zomato"] as const).map((c) => (
                <div key={c}>
                  <label htmlFor={`price-${c}`} className="text-caption capitalize text-muted">
                    {c === "direct" ? "Website / WhatsApp" : c}
                  </label>
                  <input
                    id={`price-${c}`}
                    inputMode="decimal"
                    value={form[c]}
                    onChange={(e) => set(c, e.target.value)}
                    placeholder={String(item.benchmark_price_paise / 100)}
                    className={`${field} mt-1`}
                  />
                </div>
              ))}
            </div>
            <p className="mt-1 text-caption text-muted">Empty website price hides the item on the website.</p>
          </fieldset>

          <div>
            <label htmlFor="portion" className={label}>Portion</label>
            <input id="portion" value={form.portion} onChange={(e) => set("portion", e.target.value)} className={`${field} mt-2`} />
          </div>

          <fieldset>
            <legend className={label}>Type</legend>
            <div className="mt-2 flex gap-3">
              {[
                { v: true, t: "Veg" },
                { v: false, t: "Non-veg" },
              ].map((o) => (
                <label key={o.t} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control bg-surface-2 px-4">
                  <input type="radio" name="veg" checked={form.is_veg === o.v} onChange={() => set("is_veg", o.v)} className="accent-[#E8B04A]" />
                  {o.t}
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="description" className={label}>Description</label>
            <textarea
              id="description"
              rows={2}
              maxLength={160}
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              className={`${field} mt-2 h-auto py-3`}
            />
          </div>

          <div>
            <label htmlFor="allergens" className={label}>Allergens</label>
            <input
              id="allergens"
              value={form.allergens}
              onChange={(e) => set("allergens", e.target.value)}
              placeholder="e.g. gluten, egg, milk"
              className={`${field} mt-2`}
            />
          </div>

          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input type="checkbox" checked={form.is_bestseller} onChange={(e) => set("is_bestseller", e.target.checked)} className="size-5 accent-[#E8B04A]" />
            Show in Bestsellers on the home page
          </label>

          <div>
            <p className={label}>Photo</p>
            <div className="mt-2 flex flex-wrap items-center gap-4">
              <div className="relative aspect-[4/3] w-40 overflow-hidden rounded-control bg-surface-2">
                {form.photo_url ? (
                  <Image src={form.photo_url} alt={item.name} fill sizes="160px" className="object-cover" />
                ) : (
                  <span className="grid h-full place-items-center text-caption text-muted">No photo</span>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <label className={`${btn.ghost} cursor-pointer`}>
                  {form.photo_url ? "Replace photo" : "Upload photo"}
                  <input
                    type="file"
                    accept={PHOTO_TYPES.join(",")}
                    className="sr-only"
                    onChange={(e) => e.target.files?.[0] && uploadPhoto(e.target.files[0])}
                  />
                </label>
                {form.photo_url && (
                  <button type="button" onClick={() => set("photo_url", null)} className="min-h-11 text-small text-muted hover:text-danger">
                    Remove photo
                  </button>
                )}
              </div>
            </div>
            <p className="mt-1 text-caption text-muted">Our own photos only. JPG, PNG or WebP, up to 2 MB, 4:3 works best.</p>
          </div>

          <ErrorText>{saveError}</ErrorText>
          <Notice>{saved}</Notice>
          <button type="submit" disabled={busy} className={busy ? btn.disabled : btn.primary}>
            {busy ? "Saving…" : "Save"}
          </button>
        </form>

        <section aria-labelledby="stock-h" className={`${card} h-fit`}>
          <div className="flex items-center justify-between">
            <h2 id="stock-h" className="font-display text-h4">Recipe & stock</h2>
            <PortionsBadge portions={p.portions} min={data.min} />
          </div>
          {p.missing.length > 0 && (
            <p className="mt-2 text-small text-warning">
              Not tracked: no quantity for{" "}
              {p.missing.map((c) => data.ingredients.get(c)?.name ?? c).join(", ")}.
            </p>
          )}
          <table className="mt-3 w-full text-small tabular-nums">
            <thead className="text-left text-caption text-muted">
              <tr>
                <th className="py-1 font-semibold">Ingredient</th>
                <th className="font-semibold">Per portion</th>
                <th className="font-semibold">In stock</th>
                <th className="text-right font-semibold">Makes</th>
              </tr>
            </thead>
            <tbody>
              {data.recipes.map((r) => {
                const ing = data.ingredients.get(r.ingredient_code);
                if (!ing) return null;
                const makes =
                  ing.is_minor || r.qty === null || r.qty <= 0 ? null : Math.max(0, Math.floor(ing.stock_qty / r.qty + 1e-9));
                const limiting = p.limiting.includes(ing.code);
                return (
                  <tr key={r.ingredient_code} className="border-t border-surface-2">
                    <td className={`py-2 ${limiting ? "font-semibold text-danger" : ""}`}>
                      {ing.name}
                      {ing.is_minor && <span className="block text-caption text-muted">minor, not counted</span>}
                    </td>
                    <td>{r.qty === null ? "–" : `${fmtQty(r.qty)} ${ing.unit}`}</td>
                    <td className={ing.is_low ? "text-warning" : ""}>
                      {fmtQty(ing.stock_qty)} {ing.unit}
                    </td>
                    <td className="text-right">{makes ?? "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-caption text-muted">
            Portions possible = the smallest &quot;Makes&quot;. Below {data.min} the item goes sold out on the website.
          </p>
        </section>
      </div>
    </>
  );
}
