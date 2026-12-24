"use server";

import { anonClient } from "@/lib/supabase/anon";

export type FeedbackField = "rating" | "message" | "phone" | "name";
export type FeedbackState = {
  status: "idle" | "ok" | "error";
  message: string;
  errors?: Partial<Record<FeedbackField, string>>;
};

const CHANNELS = ["whatsapp", "swiggy", "zomato", "other"] as const;
const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

export async function submitFeedback(_prev: FeedbackState, form: FormData): Promise<FeedbackState> {
  // Honeypot: real people never see or fill this field.
  if (text(form.get("company"))) return { status: "ok", message: "Thanks. The crew will read it." };

  const name = text(form.get("name"));
  const phone = text(form.get("phone")).replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
  const channel = text(form.get("channel"));
  const rating = Number(text(form.get("rating")));
  const message = text(form.get("message"));

  const errors: FeedbackState["errors"] = {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = "Pick a rating from 1 to 5.";
  if (message.length < 5) errors.message = "Tell us a bit more (5 characters or more).";
  if (message.length > 1000) errors.message = "Keep it under 1000 characters.";
  if (phone && !/^\d{10}$/.test(phone)) errors.phone = "Use a 10-digit mobile number, or leave it blank.";
  if (name.length > 80) errors.name = "Keep the name under 80 characters.";
  if (Object.keys(errors).length) return { status: "error", message: "Check the highlighted fields.", errors };

  const { error } = await anonClient()
    .from("feedback")
    .insert({
      name: name || null,
      phone: phone || null,
      channel: (CHANNELS as readonly string[]).includes(channel) ? channel : null,
      rating,
      message,
    });

  if (error) {
    console.error("feedback insert failed", error.message);
    return { status: "error", message: "Couldn't send that. Try again in a minute, or message us on WhatsApp." };
  }
  return { status: "ok", message: "Thanks. The crew will read it." };
}
