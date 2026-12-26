/** How long a phone number is kept (the form says so; the weekly job enforces it). */
export const PHONE_KEEP_DAYS = 30;

/** An overall rating this low raises an instant alert. */
export const LOW_RATING_MAX = 2;

export const ASPECTS = [
  { key: "taste", label: "Taste" },
  { key: "crispiness", label: "Crispiness" },
  { key: "temperature", label: "Temperature on arrival" },
  { key: "packaging", label: "Packaging" },
  { key: "portion", label: "Portion size" },
] as const;
export type AspectKey = (typeof ASPECTS)[number]["key"];

export const FB_CHANNELS = ["direct", "swiggy", "zomato", "other"] as const;
export type FbChannel = (typeof FB_CHANNELS)[number];
export const FB_CHANNEL_NAME: Record<FbChannel, string> = { direct: "WhatsApp / direct", swiggy: "Swiggy", zomato: "Zomato", other: "Other" };

export type FbSource = "qr" | "website" | "swiggy" | "zomato";
export const SOURCE_NAME: Record<FbSource, string> = { qr: "QR sticker", website: "Website", swiggy: "Swiggy review", zomato: "Zomato review" };

/** The code in a sticker link: 12 hex characters (orders.feedback_code). */
export const FEEDBACK_CODE = /^[0-9a-f]{12}$/i;
