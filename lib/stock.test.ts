import { describe, expect, it } from "vitest";
import {
  applyUsage,
  availability,
  isLowStock,
  orderUsage,
  portionsPossible,
  type RecipeLine,
  type StockIngredient,
} from "./stock";

// Recipes as seeded from 06_recipes_bom.csv (qty per portion, in the ingredient's unit).
const RECIPES: RecipeLine[] = [
  // CC001 Chicken Popcorn
  { menu_code: "CC001", ingredient_code: "ING011", qty: 150 }, // popcorn, g
  { menu_code: "CC001", ingredient_code: "ING001", qty: 30 }, // mayo, g
  { menu_code: "CC001", ingredient_code: "ING012", qty: null }, // frying oil, minor
  // CC030 Sixer Combo
  { menu_code: "CC030", ingredient_code: "ING002", qty: 220 }, // wings, g
  { menu_code: "CC030", ingredient_code: "ING011", qty: 100 }, // popcorn, g
  { menu_code: "CC030", ingredient_code: "ING003", qty: 100 }, // fries, g
  { menu_code: "CC030", ingredient_code: "ING001", qty: 30 }, // mayo, g
  { menu_code: "CC030", ingredient_code: "ING012", qty: null },
  // CC011 Veg Burger
  { menu_code: "CC011", ingredient_code: "ING014", qty: 1 }, // bun, pcs
  { menu_code: "CC011", ingredient_code: "ING015", qty: 1 }, // veg patty, pcs
  { menu_code: "CC011", ingredient_code: "ING017", qty: 1 }, // sauce/fillings, set
  { menu_code: "CC011", ingredient_code: "ING012", qty: null },
];

const MIN = 3; // settings.min_portions default

const ing = (code: string, name: string, unit: string, stock_qty: number, is_minor = false): StockIngredient => ({
  code,
  name,
  unit,
  stock_qty,
  is_minor,
  reorder_level: null,
});

const stock = (...list: StockIngredient[]) => new Map(list.map((i) => [i.code, i]));
const recipe = (code: string) => RECIPES.filter((r) => r.menu_code === code);
const OIL = ing("ING012", "Frying oil", "g", 0, true);

describe("worked example 1: Chicken Popcorn, limited by mayo", () => {
  // popcorn 1000 g / 150 g = 6.67 → 6;  mayo 200 g / 30 g = 6.67 → 6;  oil is minor → ignored.
  // min(6, 6) = 6 ≥ 3 → ON.
  it("1000 g popcorn and 200 g mayo make 6 portions: on", () => {
    const s = stock(ing("ING011", "Popcorn", "g", 1000), ing("ING001", "Mayo", "g", 200), OIL);
    const r = portionsPossible(recipe("CC001"), s);
    expect(r).toEqual({ portions: 6, limiting: ["ING011", "ING001"], missing: [] });
    expect(availability(r.portions, MIN)).toBe("on");
  });

  // Mayo drops to 80 g: 80 / 30 = 2.67 → 2. Popcorn still 6. min(6, 2) = 2 < 3 → OFF, limited by mayo.
  it("80 g mayo leaves 2 portions: off, mayo is the limit", () => {
    const s = stock(ing("ING011", "Popcorn", "g", 1000), ing("ING001", "Mayo", "g", 80), OIL);
    const r = portionsPossible(recipe("CC001"), s);
    expect(r).toEqual({ portions: 2, limiting: ["ING001"], missing: [] });
    expect(availability(r.portions, MIN)).toBe("off");
  });
});

describe("worked example 2: Sixer Combo, an order tips it off", () => {
  // wings 1100/220 = 5;  popcorn 450/100 = 4.5 → 4;  fries 2500/100 = 25;  mayo 1000/30 = 33.3 → 33.
  // min = 4 ≥ 3 → ON, limited by popcorn.
  const before = stock(
    ing("ING002", "Wings", "g", 1100),
    ing("ING011", "Popcorn", "g", 450),
    ing("ING003", "Fries", "g", 2500),
    ing("ING001", "Mayo", "g", 1000),
    OIL,
  );

  it("starts at 4 portions: on", () => {
    const r = portionsPossible(recipe("CC030"), before);
    expect(r.portions).toBe(4);
    expect(r.limiting).toEqual(["ING011"]);
    expect(availability(r.portions, MIN)).toBe("on");
  });

  // Order: 2 × Sixer Combo uses wings 440, popcorn 200, fries 200, mayo 60.
  // After: wings 660 → 3;  popcorn 250 → 2;  fries 2300 → 23;  mayo 940 → 31.  min = 2 < 3 → OFF.
  it("after an order of 2 it has 2 portions: off", () => {
    const usage = orderUsage([{ menu_code: "CC030", qty: 2 }], RECIPES);
    expect(Object.fromEntries(usage)).toEqual({ ING002: 440, ING011: 200, ING003: 200, ING001: 60 });

    const r = portionsPossible(recipe("CC030"), applyUsage(before, usage));
    expect(r.portions).toBe(2);
    expect(r.limiting).toEqual(["ING011"]);
    expect(availability(r.portions, MIN)).toBe("off");
  });
});

describe("worked example 3: Veg Burger, a purchase turns it back on", () => {
  // buns 2/1 = 2;  patties 10/1 = 10;  sauce sets 5/1 = 5.  min = 2 < 3 → OFF, limited by buns.
  it("2 buns: off", () => {
    const s = stock(ing("ING014", "Bun", "pcs", 2), ing("ING015", "Veg patty", "pcs", 10), ing("ING017", "Sauce", "set", 5), OIL);
    const r = portionsPossible(recipe("CC011"), s);
    expect(r).toEqual({ portions: 2, limiting: ["ING014"], missing: [] });
    expect(availability(r.portions, MIN)).toBe("off");
  });

  // Purchase 12 buns → 14.  min(14, 10, 5) = 5 ≥ 3 → ON, now limited by sauce.
  it("after buying 12 buns: 5 portions, on, sauce is the new limit", () => {
    const s = stock(ing("ING014", "Bun", "pcs", 14), ing("ING015", "Veg patty", "pcs", 10), ing("ING017", "Sauce", "set", 5), OIL);
    const r = portionsPossible(recipe("CC011"), s);
    expect(r).toEqual({ portions: 5, limiting: ["ING017"], missing: [] });
    expect(availability(r.portions, MIN)).toBe("on");
  });
});

describe("edge cases", () => {
  it("exactly the minimum counts as on", () => {
    expect(availability(3, 3)).toBe("on");
    expect(availability(2, 3)).toBe("off");
  });

  it("a main ingredient with no qty makes the item untracked", () => {
    const r = portionsPossible([{ menu_code: "X", ingredient_code: "A", qty: null }], stock(ing("A", "A", "g", 500)));
    expect(r).toEqual({ portions: null, limiting: [], missing: ["A"] });
    expect(availability(r.portions, MIN)).toBe("untracked");
  });

  it("an item made only of minor ingredients is untracked", () => {
    expect(portionsPossible([{ menu_code: "X", ingredient_code: "ING012", qty: 20 }], stock(OIL)).portions).toBeNull();
  });

  it("an unknown ingredient makes the item untracked", () => {
    expect(portionsPossible([{ menu_code: "X", ingredient_code: "NOPE", qty: 1 }], stock()).missing).toEqual(["NOPE"]);
  });

  it("qty 0 lines are skipped", () => {
    const s = stock(ing("A", "A", "g", 0), ing("B", "B", "g", 100));
    const lines: RecipeLine[] = [
      { menu_code: "X", ingredient_code: "A", qty: 0 },
      { menu_code: "X", ingredient_code: "B", qty: 25 },
    ];
    expect(portionsPossible(lines, s).portions).toBe(4);
  });

  it("negative stock (orders ahead of a count) is 0 portions, not negative", () => {
    const r = portionsPossible([{ menu_code: "X", ingredient_code: "A", qty: 10 }], stock(ing("A", "A", "g", -35)));
    expect(r.portions).toBe(0);
  });

  it("decimal quantities don't lose a portion to float rounding", () => {
    // 0.3 / 0.1 is 2.9999999999999996 in floating point; it must still count as 3.
    const r = portionsPossible([{ menu_code: "X", ingredient_code: "A", qty: 0.1 }], stock(ing("A", "A", "kg", 0.3)));
    expect(r.portions).toBe(3);
  });

  it("low stock is at or below the reorder level; no level means never low", () => {
    expect(isLowStock({ stock_qty: 300, reorder_level: 300 })).toBe(true);
    expect(isLowStock({ stock_qty: 301, reorder_level: 300 })).toBe(false);
    expect(isLowStock({ stock_qty: 0, reorder_level: null })).toBe(false);
  });
});
