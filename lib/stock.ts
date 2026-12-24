// Stock rules for the owner app. Pure functions: no Supabase, no React, so they are easy to test.
// The database applies the same rules (portions_possible() in 20261224000300_stock.sql);
// keep the two in step.

export type StockIngredient = {
  code: string;
  name: string;
  unit: string;
  stock_qty: number;
  is_minor: boolean; // oil, seasoning: used, but never limits portions
  reorder_level: number | null;
};

export type RecipeLine = { menu_code: string; ingredient_code: string; qty: number | null };

export type PortionsResult = {
  /** Whole portions the current stock can make; null when the recipe can't be counted yet. */
  portions: number | null;
  /** Ingredient codes that set the limit (more than one on a tie). */
  limiting: string[];
  /** Ingredient codes that stop counting: non-minor with no qty, or unknown. */
  missing: string[];
};

// Guards floor() against float noise such as 0.3 / 0.1 = 2.9999999999999996.
const EPS = 1e-9;

/**
 * Portions possible = min over the item's ingredients of floor(stock / qty per portion).
 * Minor ingredients and lines with qty 0 are skipped; negative stock counts as 0 portions.
 */
export function portionsPossible(recipe: RecipeLine[], ingredients: Map<string, StockIngredient>): PortionsResult {
  let portions: number | null = null;
  let limiting: string[] = [];
  const missing: string[] = [];

  for (const line of recipe) {
    const ing = ingredients.get(line.ingredient_code);
    if (!ing) {
      missing.push(line.ingredient_code);
      continue;
    }
    if (ing.is_minor) continue;
    if (line.qty === null) {
      missing.push(ing.code);
      continue;
    }
    if (line.qty <= 0) continue;

    const n = Math.max(0, Math.floor(Number(ing.stock_qty) / line.qty + EPS));
    if (portions === null || n < portions) {
      portions = n;
      limiting = [ing.code];
    } else if (n === portions) {
      limiting.push(ing.code);
    }
  }

  if (missing.length) return { portions: null, limiting: [], missing };
  return { portions, limiting, missing };
}

export type Availability = "on" | "off" | "untracked";

/** "off" below the minimum, "on" at or above it. */
export function availability(portions: number | null, minPortions: number): Availability {
  if (portions === null) return "untracked";
  return portions >= minPortions ? "on" : "off";
}

/** Low when stock is at or below the reorder level. */
export function isLowStock(i: Pick<StockIngredient, "stock_qty" | "reorder_level">): boolean {
  return i.reorder_level !== null && Number(i.stock_qty) <= Number(i.reorder_level);
}

/** Total of each ingredient an order uses, by recipe. Same as record_order() in the database. */
export function orderUsage(
  lines: { menu_code: string; qty: number }[],
  recipes: RecipeLine[],
): Map<string, number> {
  const use = new Map<string, number>();
  for (const line of lines) {
    for (const r of recipes) {
      if (r.menu_code !== line.menu_code || r.qty === null || r.qty <= 0) continue;
      use.set(r.ingredient_code, (use.get(r.ingredient_code) ?? 0) + r.qty * line.qty);
    }
  }
  return use;
}

/** Stock after taking an order's usage away. */
export function applyUsage(ingredients: Map<string, StockIngredient>, usage: Map<string, number>) {
  const next = new Map(ingredients);
  for (const [code, qty] of usage) {
    const ing = next.get(code);
    if (ing) next.set(code, { ...ing, stock_qty: Number(ing.stock_qty) - qty });
  }
  return next;
}

export const fmtQty = (n: number) => Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
