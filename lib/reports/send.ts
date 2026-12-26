// Sends messages by email (Resend) and WhatsApp (Meta WhatsApp Cloud API): the daily sales summary,
// the weekly feedback summary and instant low-rating alerts. Each channel is optional: it is skipped
// unless its environment variables are set. Server only: reads secrets from process.env.

import { summaryTemplateParams, summaryText, type DailySummary } from "./model";

export type SendResult = { channel: "email" | "whatsapp"; status: "sent" | "skipped" | "failed"; detail?: string };

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

const escapeHtml = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** WhatsApp refuses new lines, tabs and long runs of spaces inside a template parameter, and caps its length. */
export function waParam(text: string): string {
  return text.replace(/[\n\t\r]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, 900) || "–";
}

/** A plain-text email through Resend, to REPORT_EMAIL_TO (comma-separated). */
export async function deliverEmail(msg: { subject: string; text: string }, env: Env, f: Fetch = fetch): Promise<SendResult> {
  const { RESEND_API_KEY: key, REPORT_EMAIL_FROM: from, REPORT_EMAIL_TO: to } = env;
  if (!key || !from || !to) return { channel: "email", status: "skipped", detail: "RESEND_API_KEY, REPORT_EMAIL_FROM or REPORT_EMAIL_TO not set" };
  const res = await f("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: to.split(",").map((t) => t.trim()).filter(Boolean),
      subject: msg.subject,
      text: msg.text,
      html: `<pre style="font:14px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;white-space:pre-wrap">${escapeHtml(msg.text)}</pre>`,
    }),
  });
  return res.ok ? { channel: "email", status: "sent" } : { channel: "email", status: "failed", detail: `Resend ${res.status}: ${(await res.text()).slice(0, 300)}` };
}

/** An approved WhatsApp template to each number in REPORT_WHATSAPP_TO (comma-separated). */
export async function deliverWhatsApp(template: string, params: string[], env: Env, f: Fetch = fetch): Promise<SendResult> {
  const { WHATSAPP_TOKEN: token, WHATSAPP_PHONE_NUMBER_ID: phoneId, REPORT_WHATSAPP_TO: to } = env;
  if (!token || !phoneId || !to) return { channel: "whatsapp", status: "skipped", detail: "WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID or REPORT_WHATSAPP_TO not set" };
  const parameters = params.map((p) => ({ type: "text", text: waParam(p) }));
  const failures: string[] = [];
  for (const number of to.split(",").map((t) => t.replace(/\D/g, "")).filter(Boolean)) {
    const res = await f(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: number,
        type: "template",
        template: { name: template, language: { code: env.WHATSAPP_TEMPLATE_LANG || "en" }, components: [{ type: "body", parameters }] },
      }),
    });
    if (!res.ok) failures.push(`${number.slice(0, 4)}…: WhatsApp ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  return failures.length ? { channel: "whatsapp", status: "failed", detail: failures.join("; ") } : { channel: "whatsapp", status: "sent" };
}

// ── The daily sales summary ──

export function summarySubject(s: DailySummary) {
  return `Crunch Cartel · ${s.day} · ${s.orders} orders · Rs ${Math.round(Number(s.gross_paise) / 100).toLocaleString("en-IN")}`;
}

export const sendEmail = (s: DailySummary, env: Env, f: Fetch = fetch) => deliverEmail({ subject: summarySubject(s), text: summaryText(s) }, env, f);

export const sendWhatsApp = (s: DailySummary, env: Env, f: Fetch = fetch) =>
  deliverWhatsApp(env.WHATSAPP_TEMPLATE || "daily_sales_summary", summaryTemplateParams(s), env, f);
