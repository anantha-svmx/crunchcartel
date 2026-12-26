// Checks the public feedback form. Pure, so it is tested without a server.
// Rules: overall rating required; everything else optional; a phone number only with consent, and
// consent only means something with a number.

import { ASPECTS, FB_CHANNELS, FEEDBACK_CODE, PHONE_KEEP_DAYS, type AspectKey, type FbChannel } from "./constants";

export type FeedbackInput = {
  code: string | null;
  rating: number;
  aspects: Partial<Record<AspectKey, number>>;
  message: string | null;
  phone: string | null;
  consent: boolean;
  channel: FbChannel | null;
};

export type FeedbackField = "rating" | "message" | "phone" | "consent";
export type FeedbackErrors = Partial<Record<FeedbackField, string>>;

type FormLike = { get(name: string): FormDataEntryValue | null };
const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

/** "+91 98765 43210", "098765 43210" and "9876543210" are all 9876543210. */
export function normalizePhone(raw: string): string {
  const d = raw.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) return d.slice(2);
  if (d.length === 11 && d.startsWith("0")) return d.slice(1);
  return d;
}

export function parseFeedbackForm(form: FormLike): { ok: true; value: FeedbackInput } | { ok: false; errors: FeedbackErrors } {
  const errors: FeedbackErrors = {};

  const rating = Number(text(form.get("rating")));
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = "Tap a rating from 1 to 5.";

  const aspects: FeedbackInput["aspects"] = {};
  for (const { key } of ASPECTS) {
    const v = text(form.get(key));
    if (v === "") continue;
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= 5) aspects[key] = n;
  }

  const message = text(form.get("message"));
  if (message.length > 1000) errors.message = "Keep it under 1000 characters.";

  const phoneRaw = text(form.get("phone"));
  const phone = phoneRaw ? normalizePhone(phoneRaw) : "";
  const consent = text(form.get("consent")) !== "";
  if (phone && !/^[6-9]\d{9}$/.test(phone)) errors.phone = "Use a 10-digit mobile number, or leave it blank.";
  else if (phone && !consent) errors.consent = "Tick the box so we may keep your number for the coupon.";
  else if (!phone && consent) errors.phone = "Add your number, or untick the box.";

  if (Object.keys(errors).length) return { ok: false, errors };

  const code = text(form.get("o"));
  const channel = text(form.get("channel"));
  return {
    ok: true,
    value: {
      code: FEEDBACK_CODE.test(code) ? code.toLowerCase() : null,
      rating,
      aspects,
      message: message || null,
      phone: phone || null,
      consent: !!phone && consent,
      channel: (FB_CHANNELS as readonly string[]).includes(channel) ? (channel as FbChannel) : null,
    },
  };
}

/** The consent wording shown next to the box. One place, so form and docs agree. */
export const CONSENT_TEXT = `Yes, WhatsApp me a coupon on this number. Crunch Cartel keeps my number for ${PHONE_KEEP_DAYS} days for this, then deletes it.`;
