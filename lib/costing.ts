export type ChannelCode = "direct" | "swiggy" | "zomato";
export const CHANNELS: ChannelCode[] = ["direct", "swiggy", "zomato"];

export interface Ingredient { code: string; name: string; unit: string; pack_qty: number | null; pack_price_paise: number | null; is_minor: boolean }
export interface MenuItem {
  code: string; name: string; portion: string; benchmark_price_paise: number;
  direct_price_paise: number | null; swiggy_price_paise: number | null; zomato_price_paise: number | null;
}
export interface RecipeLine { menu_code: string; ingredient_code: string; qty: number | null }
export interface Channel { code: ChannelCode; commission_bps: number; gateway_bps: number }
export interface Settings {
  wastage_bps: number; packaging_paise: number; utilities_paise: number; commission_gst_bps: number;
  target_food_cost_bps: number; target_margin_bps: number; red_flag_bps: number;
}
export interface Data { items: MenuItem[]; ingredients: Ingredient[]; recipes: RecipeLine[]; channels: Channel[]; settings: Settings }

export function costItem(item: MenuItem, data: Data) {
  const s = data.settings;
  const byCode = new Map(data.ingredients.map((i) => [i.code, i]));
  let food = 0;
  const blocking: string[] = [];
  const gaps: string[] = [];
  for (const line of data.recipes.filter((r) => r.menu_code === item.code)) {
    const ing = byCode.get(line.ingredient_code);
    if (!ing) { blocking.push(line.ingredient_code); continue; }
    if (ing.pack_price_paise === null || !ing.pack_qty || line.qty === null) {
      (ing.is_minor ? gaps : blocking).push(ing.name);
      continue;
    }
    food += (line.qty * ing.pack_price_paise / ing.pack_qty) * (1 + s.wastage_bps / 10000);
  }
  const costed = blocking.length === 0;
  const fixed = s.packaging_paise + s.utilities_paise;

  const channels = CHANNELS.map((code) => {
    const c = data.channels.find((x) => x.code === code);
    if (!c) throw new Error(`Channel ${code} is missing`);
    const price = item[`${code}_price_paise`] ?? item.benchmark_price_paise;
    const rate = (c.commission_bps / 10000) * (1 + s.commission_gst_bps / 10000) + c.gateway_bps / 10000;
    const margin = costed ? price * (1 - rate) - fixed - food : null;
    const room = 1 - rate - s.target_margin_bps / 10000;
    return {
      code, price,
      isBenchmark: item[`${code}_price_paise`] === null,
      margin,
      marginPct: margin === null ? null : margin / price,
      suggested: costed && room > 0 ? (food + fixed) / room : null,
    };
  });

  return {
    costed, blocking, gaps, channels,
    food: costed ? food : null,
    priceForFoodCost: costed ? food / (s.target_food_cost_bps / 10000) : null,
    red: channels.some((c) => c.marginPct !== null && c.marginPct < s.red_flag_bps / 10000),
  };
}
