// Instant alert to the owner when someone rates 2 or less: email and/or WhatsApp, each only if set up.
// (The alert also appears in the owner app whatever happens here.) Server only.

import { site } from "../site";
import { deliverEmail, deliverWhatsApp, type SendResult } from "../reports/send";
import { ASPECTS, FB_CHANNEL_NAME, type AspectKey, type FbChannel } from "./constants";
import { cleanQuote } from "./weekly";

export type LowRatingEvent = {
  rating: number;
  channel: FbChannel | null;
  message: string | null;
  items: string[];
  orderRef: string | null;
  hasPhone: boolean;
  aspects: Partial<Record<AspectKey, number>>;
};

const where = (e: LowRatingEvent) => (e.channel ? FB_CHANNEL_NAME[e.channel] : "website");
const lowAspects = (e: LowRatingEvent) =>
  ASPECTS.filter((a) => (e.aspects[a.key] ?? 9) <= 2).map((a) => `${a.label} ${e.aspects[a.key]}/5`);

export function lowRatingMessage(e: LowRatingEvent): { subject: string; text: string } {
  const lines = [`${e.rating}/5 from a customer (${where(e)}).`];
  if (e.items.length) lines.push(`Order: ${e.items.join(", ")}${e.orderRef ? ` (${e.orderRef})` : ""}`);
  else if (e.orderRef) lines.push(`Order: ${e.orderRef}`);
  const low = lowAspects(e);
  if (low.length) lines.push(`Low scores: ${low.join(", ")}`);
  if (e.message) lines.push("", `"${cleanQuote(e.message, 300)}"`);
  lines.push("", e.hasPhone ? "They left a number to be contacted on: open the app to see it." : "They did not leave a number.");
  lines.push(`Open: ${site.url}/owner/feedback`);
  return { subject: `Low rating: ${e.rating}/5 from ${where(e)}`, text: lines.join("\n") };
}

/** Four parameters for the WhatsApp template `low_rating_alert` (docs/feedback.md). */
export function lowRatingParams(e: LowRatingEvent): string[] {
  return [
    `${e.rating}/5`,
    where(e),
    [e.items.join(", "), lowAspects(e).join(", ")].filter(Boolean).join(" · ") || "no details",
    e.message ? cleanQuote(e.message, 300) : "no comment",
  ];
}

export async function notifyLowRating(e: LowRatingEvent, env: Record<string, string | undefined> = process.env, f: typeof fetch = fetch): Promise<SendResult[]> {
  return Promise.all([
    deliverEmail(lowRatingMessage(e), env, f),
    deliverWhatsApp(env.WHATSAPP_TEMPLATE_LOW_RATING || "low_rating_alert", lowRatingParams(e), env, f),
  ]);
}
