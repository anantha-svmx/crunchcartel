const digits = (s?: string) => (s ?? "").replace(/\D/g, "");

/** Everything the public site says about the business, in one place. */
export const site = {
  name: "Crunch Cartel",
  url: "https://eatcrunchcartel.com",
  description:
    "Fried chicken, fries, momos and combos, delivered across TC Palya, K R Puram, Anandapura and Ramamurthy Nagar, Bengaluru. Order on WhatsApp, Swiggy or Zomato.",

  /** Country code + number, digits only, e.g. 919876543210. Empty hides WhatsApp ordering. */
  whatsapp: digits(process.env.NEXT_PUBLIC_WHATSAPP_NUMBER),
  /** Empty until enrolled: the buttons then read "coming soon". */
  swiggyUrl: process.env.NEXT_PUBLIC_SWIGGY_URL ?? "",
  zomatoUrl: process.env.NEXT_PUBLIC_ZOMATO_URL ?? "",

  hours: { open: 12, close: 22, label: "12 PM – 10 PM", days: "Every day" },
  areas: ["TC Palya", "K R Puram", "Anandapura", "Ramamurthy Nagar"],
  city: "Bengaluru",
  region: "Karnataka",

  fssai: "21226187003919",
} as const;

export const nav = [
  { href: "/menu", label: "Menu" },
  { href: "/about", label: "About" },
  { href: "/feedback", label: "Feedback" },
  { href: "/contact", label: "Contact" },
] as const;

export function whatsappLink(text = "Hi Crunch Cartel! I'd like to order.") {
  if (!site.whatsapp) return "";
  return `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(text)}`;
}

/** 919876543210 → +91 98765 43210 */
export function displayPhone(n: string = site.whatsapp) {
  if (n.length === 12 && n.startsWith("91")) return `+91 ${n.slice(2, 7)} ${n.slice(7)}`;
  return n ? `+${n}` : "";
}
