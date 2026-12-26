import { supabase } from "@/lib/supabase/client";
import type { RecipeLine, StockIngredient } from "@/lib/stock";

export type Channel = "direct" | "swiggy" | "zomato";
export const CHANNEL_LABEL: Record<Channel, string> = { direct: "WhatsApp / direct", swiggy: "Swiggy", zomato: "Zomato" };

export type OwnerItem = {
  code: string;
  name: string;
  category_id: number;
  portion: string;
  description: string | null;
  allergens: string | null;
  is_veg: boolean;
  is_active: boolean;
  is_sold_out: boolean;
  is_bestseller: boolean;
  stock_ok: boolean | null;
  photo_url: string | null;
  sort_order: number;
  benchmark_price_paise: number;
  direct_price_paise: number | null;
  swiggy_price_paise: number | null;
  zomato_price_paise: number | null;
  categories: { name: string; sort_order: number } | null;
};

export type OwnerIngredient = StockIngredient & {
  pack_qty: number | null;
  is_low: boolean;
};

export type Alert = {
  id: number;
  kind: "item_off" | "item_on" | "low_stock" | "low_rating";
  feedback_id: string | null;
  menu_code: string | null;
  ingredient_code: string | null;
  message: string;
  portions: number | null;
  swiggy_done: boolean;
  zomato_done: boolean;
  resolved_at: string | null;
  resolution: string | null;
  created_at: string;
};

type Result<T> = { data: T | null; error: { message: string } | null };

/** Unwrap a Supabase result or throw its message. */
export function must<T>(r: Result<T>): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

/** Call a server function; turns database errors into plain messages. */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(friendly(error.message));
  return data as T;
}

function friendly(msg: string) {
  if (/Owner only/.test(msg)) return "Only the owner account can do this. Sign in again.";
  if (/duplicate key.*purchase_lines|purchase_lines_pkey/.test(msg)) return "Each ingredient can appear once per purchase.";
  return msg;
}

export async function loadItems() {
  return must<OwnerItem[]>(
    await supabase
      .from("menu_items")
      .select("*, categories(name, sort_order)")
      .order("sort_order")
      .order("code"),
  ).sort((a, b) => (a.categories?.sort_order ?? 0) - (b.categories?.sort_order ?? 0));
}

export async function loadIngredients() {
  return must<OwnerIngredient[]>(await supabase.from("ingredients").select("*").order("name"));
}

export async function loadRecipes() {
  return must<RecipeLine[]>(await supabase.from("recipes").select("menu_code, ingredient_code, qty"));
}

export async function loadMinPortions() {
  const s = must<{ min_portions: number } | null>(await supabase.from("settings").select("min_portions").maybeSingle());
  return s?.min_portions ?? 3;
}

export const byCode = <T extends { code: string }>(rows: T[]) => new Map(rows.map((r) => [r.code, r]));

/** "119" or "119.5" → paise; "" → null; anything else → undefined (invalid). */
export function parseRupees(text: string): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.round(n * 100);
}

export const rs = (paise: number | null) => (paise === null ? "–" : `Rs ${(paise / 100).toLocaleString("en-IN")}`);

export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
