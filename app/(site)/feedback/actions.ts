"use server";

import { after } from "next/server";
import { LOW_RATING_MAX, type FbChannel } from "@/lib/feedback/constants";
import { notifyLowRating } from "@/lib/feedback/notify";
import { parseFeedbackForm, type FeedbackErrors } from "@/lib/feedback/validate";
import { anonClient } from "@/lib/supabase/anon";

export type FeedbackState = {
  status: "idle" | "ok" | "error";
  message: string;
  detail?: string;
  errors?: FeedbackErrors;
  /** What the person typed, handed back after an error: React clears an uncontrolled form after every action. */
  values?: Record<string, string>;
};

const KEPT = ["rating", "taste", "crispiness", "temperature", "packaging", "portion", "message", "phone", "consent", "channel"];
const keep = (form: FormData): Record<string, string> =>
  Object.fromEntries(KEPT.flatMap((k) => (typeof form.get(k) === "string" && form.get(k) !== "" ? [[k, String(form.get(k))]] : [])));

type Saved =
  | { duplicate: true }
  | { id: string; rating: number; channel: FbChannel | null; has_phone: boolean; order_ref: string | null; items: string[] };

export async function submitFeedback(_prev: FeedbackState, form: FormData): Promise<FeedbackState> {
  // Honeypot: real people never see or fill this field.
  if (form.get("company")) return { status: "ok", message: "Thank you!", detail: "The crew will read it." };

  const parsed = parseFeedbackForm(form);
  if (!parsed.ok) return { status: "error", message: "Check the highlighted fields.", errors: parsed.errors, values: keep(form) };
  const v = parsed.value;

  const { data, error } = await anonClient().rpc("submit_feedback", {
    p_code: v.code,
    p_rating: v.rating,
    p_taste: v.aspects.taste ?? null,
    p_crispiness: v.aspects.crispiness ?? null,
    p_temperature: v.aspects.temperature ?? null,
    p_packaging: v.aspects.packaging ?? null,
    p_portion: v.aspects.portion ?? null,
    p_message: v.message,
    p_phone: v.phone,
    p_consent: v.consent,
    p_channel: v.channel,
  });

  if (error) {
    console.error("feedback failed", error.message);
    return {
      status: "error",
      message: /Too many/.test(error.message)
        ? "We're getting a lot of messages right now. Please try again in a little while."
        : "Couldn't send that. Try again in a minute, or message us on WhatsApp.",
      values: keep(form),
    };
  }

  const saved = data as Saved;
  if ("duplicate" in saved) return { status: "ok", message: "Thank you!", detail: "We already have your feedback for this order." };

  // Tell the owner straight away. After the response, so the customer isn't kept waiting.
  if (saved.rating <= LOW_RATING_MAX) {
    after(async () => {
      try {
        await notifyLowRating({
          rating: saved.rating,
          channel: saved.channel,
          message: v.message,
          items: saved.items,
          orderRef: saved.order_ref,
          hasPhone: saved.has_phone,
          aspects: v.aspects,
        });
      } catch (e) {
        console.error("low-rating notification failed", e instanceof Error ? e.message : e);
      }
    });
  }

  const sorry = saved.rating <= LOW_RATING_MAX ? "Sorry we let you down. We've flagged this to the owner." : "The crew reads every one.";
  return {
    status: "ok",
    message: "Thank you!",
    detail: saved.has_phone ? `${sorry} We'll WhatsApp your coupon soon.` : sorry,
  };
}
