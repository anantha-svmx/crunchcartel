import { anonClient } from "@/lib/supabase/anon";

/** One row of the public_menu view. */
export type MenuItem = {
  code: string;
  name: string;
  category: string;
  category_sort: number;
  sort_order: number;
  description: string | null;
  is_veg: boolean;
  portion: string;
  allergens: string | null;
  price_paise: number;
  is_sold_out: boolean;
  is_bestseller: boolean;
  photo_url: string | null;
};

export type MenuCategory = { name: string; slug: string; items: MenuItem[] };

/**
 * Active, priced items, ordered by category, then in-stock before sold out, then menu order.
 * Throws on error so a failed revalidation keeps the last good page instead of an empty menu.
 */
export async function getMenu(): Promise<MenuItem[]> {
  const { data, error } = await anonClient()
    .from("public_menu")
    .select("*")
    .order("category_sort")
    .order("is_sold_out")
    .order("sort_order");
  if (error) throw new Error(`Could not load menu: ${error.message}`);
  return data as MenuItem[];
}

export const slugify = (s: string) =>
  s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Keeps the incoming order, so sold-out items stay at the end of each category. */
export function groupByCategory(items: MenuItem[]): MenuCategory[] {
  const groups = new Map<string, MenuItem[]>();
  for (const item of items) {
    const list = groups.get(item.category) ?? [];
    list.push(item);
    groups.set(item.category, list);
  }
  return [...groups].map(([name, list]) => ({ name, slug: slugify(name), items: list }));
}

export const rupees = (paise: number) =>
  `Rs ${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
