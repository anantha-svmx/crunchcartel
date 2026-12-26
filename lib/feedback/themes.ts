// Complaint themes for the weekly summary. Deliberately simple and readable: a feedback row belongs to a
// theme when
//   1. its matching quick rating is 2 or less (e.g. crispiness 2 → "Not crispy"), or
//   2. the comment matches the theme's words AND the overall rating is 3 or less.
// Rule 2 only looks at low overall ratings so "not soggy at all, loved it!" never counts as a complaint,
// and words like "cold" or "late" are ignored when a negation sits just before them ("not cold").
// The word lists are English with a little Hindi (thanda, kam). Add words here as real comments show up.

import type { AspectKey } from "./constants";

export type ThemeId = "soggy" | "cold" | "packaging" | "portion" | "taste" | "late" | "wrong" | "quality" | "value";

type Pattern = { re: RegExp; /** also skipped when just preceded by "not", "no", "wasn't" … */ negatable?: boolean };

export type Theme = {
  id: ThemeId;
  label: string;
  /** The quick rating that points at this theme. */
  aspect?: AspectKey;
  patterns: Pattern[];
  /** Ready-to-act fixes, most useful first. */
  fixes: string[];
  /** Extra fix when most complaints came from Swiggy / Zomato (delivery time) or from our own deliveries. */
  partnerFix?: string;
  directFix?: string;
};

export const THEMES: Theme[] = [
  {
    id: "soggy",
    label: "Not crispy / soggy",
    aspect: "crispiness",
    patterns: [
      { re: /\b(soggy|soggie|limp|mushy|rubbery|chewy|rubber)\b/, negatable: true },
      { re: /\bnot (?:so |very |that |at all |even |really |too )?(?:crisp|crispy|crunchy)\b/ },
      { re: /\b(?:no|lost|zero|less|without) (?:the )?(?:crunch|crispness|crispiness)\b/ },
    ],
    fixes: [
      "Use vented boxes or put a paper liner under fried items, and let steam escape for 30 to 60 seconds before closing the lid.",
      "Fry to order and pack within 3 minutes. Don't hold fried food under the lamp for more than 5 minutes.",
      "Check the oil is 175 to 180 C and don't overload the basket: a crowded basket steams instead of crisping.",
      "Keep dips, sauces and wet toppings in separate containers.",
    ],
    partnerFix: "Most of these came from Swiggy / Zomato, so waiting for the rider is probably the cause: mark the order Ready only when the rider is at the counter.",
    directFix: "Most of these came from our own deliveries: pack at the last moment and check how long the order waits before the rider leaves.",
  },
  {
    id: "cold",
    label: "Arrived cold",
    aspect: "temperature",
    patterns: [
      { re: /\b(cold|thanda|thandaa|thandi|lukewarm|luke warm)\b/, negatable: true },
      { re: /\bnot (?:very |so |even |really |too |that )?(?:hot|warm)\b/ },
      { re: /\broom temp(?:erature)?\b/ },
    ],
    fixes: [
      "Pack in foil-lined or insulated bags, and seal the bag only when the rider arrives.",
      "Keep cooked food in a hot-hold cabinet (60 C or more) until packing starts.",
      "Look at the longest deliveries (K R Puram and Anandapura): consider a smaller radius or a faster hand-off at peak hours.",
    ],
    partnerFix: "Most came from Swiggy / Zomato: long pickup waits make food go cold. Mark Ready only when the rider is at the counter.",
    directFix: "Most came from our own deliveries: check dispatch time and use insulated bags.",
  },
  {
    id: "packaging",
    label: "Packaging (leaks, spills, crushed)",
    aspect: "packaging",
    patterns: [
      { re: /\b(leak(?:ed|ing|y|s)?|spill(?:ed|ing|s)?|spilt|crushed|squashed|torn|damaged|messy|smashed)\b/, negatable: true },
      { re: /\b(?:bad|poor|worst|terrible|cheap|flimsy|weak|loose) (?:packaging|packing|box|container|bag)\b/ },
      { re: /\b(?:packaging|packing|box|container|bag) (?:was|is|came) (?:bad|poor|flimsy|torn|damaged|open|loose|leaking|messy|crushed)\b/ },
    ],
    fixes: [
      "Use leak-proof tubs with tight lids for gravies and dips, and seal the box with a tape strip.",
      "Put a second bag around anything wet, and stand the box upright in the bag.",
      "Do a shake test on 2 packed orders per shift: if it moves or leaks, change the packing for that item.",
    ],
  },
  {
    id: "portion",
    label: "Portion too small",
    aspect: "portion",
    patterns: [
      { re: /\b(?:small|tiny|less|little|few|skimpy|meagre|measly) (?:portion|quantity|serving|size|pieces?)\b/ },
      { re: /\b(?:portion|quantity|serving)s? (?:was |is |were |very |too |so |really )*(?:small|less|low|tiny|little)\b/ },
      { re: /\b(?:very|too|so) (?:few|little)\b/ },
      { re: /\bkam (?:quantity|portion)\b|\b(?:quantity|portion) kam\b/ },
    ],
    fixes: [
      "Weigh portions with a scale for a week and compare with the menu (for example, 150 g + 1 dip). Fix the scoop size if it has drifted.",
      "Check the recipe quantities on the Costing screen against what the cooks really use.",
      "If the portion is right but looks small, use a smaller box so it looks full.",
    ],
  },
  {
    id: "taste",
    label: "Taste (bland, salty, oily)",
    aspect: "taste",
    patterns: [
      { re: /\b(bland|tasteless|oily|greasy|bitter|burnt|burned|overcooked)\b/, negatable: true },
      { re: /\b(?:too|very|so) (?:salty|spicy|sweet|sour)\b/ },
      { re: /\b(?:no|bad|weird|awful|poor) (?:taste|flavou?r)\b/ },
      { re: /\bnot (?:very |so |that |really )?(?:tasty|good|great|nice)\b/ },
    ],
    fixes: [
      "Measure the seasoning and coating mix by weight instead of by eye, and taste the first batch of each shift.",
      "Change the frying oil on schedule: old oil makes food taste bitter and oily.",
      "Ask the cooks what changed recently: a new supplier batch, a different spice brand, or a recipe tweak.",
    ],
  },
  {
    id: "late",
    label: "Late delivery",
    patterns: [
      { re: /\b(late|delay(?:ed)?|delayed)\b/, negatable: true },
      { re: /\btook (?:too |very |so )?long\b/ },
      { re: /\b(?:waited|waiting) (?:for )?(?:an? |over |more than |almost )?(?:hour|1 hour|45|50|60|2 hours?)/ },
      { re: /\bslow (?:delivery|service)\b/ },
    ],
    fixes: [
      "Check the prep-time column on the dashboard: orders that sit in New or Preparing for over the SLA are the late ones.",
      "At peak hours (7 to 9 PM) switch on the partner apps' busy mode, or sell out slow items, so prep time stays under the SLA.",
      "Pre-cook or pre-portion the top 5 sellers before 7 PM.",
    ],
  },
  {
    id: "wrong",
    label: "Wrong or missing items",
    patterns: [
      { re: /\b(wrong|missing|missed|forgot|forgotten|incomplete)\b/, negatable: true },
      { re: /\bnot (?:delivered|received|included|sent)\b/ },
      { re: /\b(?:didn'?t|did not|never) (?:get|receive|send|include|give)\b/ },
    ],
    fixes: [
      "Add a packing check: read the order slip aloud, tick every item, then seal the bag with the order number on the tape.",
      "Pack dips, sauces and cutlery in a small bag on top, so they are never left out by mistake.",
    ],
  },
  {
    id: "quality",
    label: "Food quality / hygiene",
    patterns: [
      { re: /\b(hair|insect|bug|worm|raw|undercooked|under cooked|stale|rancid|spoil(?:ed|t)|rotten|expired|smell(?:s|y|ed)?|stomach|poisoning|vomit|vomited|sick)\b/, negatable: true },
    ],
    fixes: [
      "Urgent: contact this customer today, apologise, and find out which item and batch it was.",
      "Check hairnets and gloves, the fridge and freezer temperatures, and discard anything past its use-by date.",
      "Cook chicken to 75 C inside and write it in the daily temperature log (FSSAI hygiene record).",
    ],
  },
  {
    id: "value",
    label: "Price / value",
    patterns: [
      { re: /\b(expensive|costly|overpriced|pricey)\b/, negatable: true },
      { re: /\bover priced\b|\bnot worth\b|\bwaste of money\b|\brip ?off\b|\bprice (?:is |was )?(?:too )?high\b/ },
    ],
    fixes: [
      "Compare the price with the portion on the complaining items: if the portion is right, a combo or add-on offer often answers this.",
      "Check the Swiggy / Zomato price against the direct price: the 20% markup may be what customers are reacting to.",
    ],
  },
];

export const THEME_BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t])) as Record<ThemeId, Theme>;

/** "not", "no", "wasn't" … within the two words before position i: "not very soggy" → true. */
const NEGATOR = /(?:^|\s)(?:not|no|never|wasn'?t|isn'?t|weren'?t|aren'?t|without|hardly|nothing)(?:\s+[a-z']+){0,2}\s+$/;

function matches(theme: Theme, message: string): boolean {
  const t = message.toLowerCase();
  for (const { re, negatable } of theme.patterns) {
    const g = new RegExp(re.source, "g");
    for (const m of t.matchAll(g)) {
      if (negatable && NEGATOR.test(t.slice(0, m.index))) continue;
      return true;
    }
  }
  return false;
}

export type ThemeInput = {
  rating: number;
  message: string | null;
} & Partial<Record<AspectKey, number | null>>;

/** Every theme this feedback is a complaint about (empty for a happy one). */
export function themesOf(row: ThemeInput): ThemeId[] {
  const out: ThemeId[] = [];
  for (const theme of THEMES) {
    const byRating = theme.aspect !== undefined && (row[theme.aspect] ?? 99) <= 2;
    const byWords = row.rating <= 3 && !!row.message && matches(theme, row.message);
    if (byRating || byWords) out.push(theme.id);
  }
  return out;
}
