// Sends the daily summary by email (Resend) and/or WhatsApp (Meta WhatsApp Cloud API).
// Each channel is optional: it is skipped unless its environment variables are set.
// Server only: reads secrets from process.env.

import { summaryTemplateParams, summaryText, type DailySummary } from "./model";

export type SendResult = { channel: "email" | "whatsapp"; status: "sent" | "skipped" | "failed"; detail?: string };

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

export function summarySubject(s: DailySummary) {
  return `Crunch Cartel · ${s.day} · ${s.orders} orders · Rs ${Math.round(Number(s.gross_paise) / 100).toLocaleString("en-IN")}`;
}

const escapeHtml = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function sendEmail(s: DailySummary, env: Env, f: Fetch = fetch): Promise<SendResult> {
  const { RESEND_API_KEY: key, REPORT_EMAIL_FROM: from, REPORT_EMAIL_TO: to } = env;
  if (!key || !from || !to) return { channel: "email", status: "skipped", detail: "RESEND_API_KEY, REPORT_EMAIL_FROM or REPORT_EMAIL_TO not set" };
  const text = summaryText(s);
  const res = await f("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: to.split(",").map((t) => t.trim()).filter(Boolean),
      subject: summarySubject(s),
      text,
      html: `<pre style="font:14px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;white-space:pre-wrap">${escapeHtml(text)}</pre>`,
    }),
  });
  return res.ok ? { channel: "email", status: "sent" } : { channel: "email", status: "failed", detail: `Resend ${res.status}: ${(await res.text()).slice(0, 300)}` };
}

export async function sendWhatsApp(s: DailySummary, env: Env, f: Fetch = fetch): Promise<SendResult> {
  const { WHATSAPP_TOKEN: token, WHATSAPP_PHONE_NUMBER_ID: phoneId, REPORT_WHATSAPP_TO: to } = env;
  if (!token || !phoneId || !to) return { channel: "whatsapp", status: "skipped", detail: "WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID or REPORT_WHATSAPP_TO not set" };
  const params = summaryTemplateParams(s).map((text) => ({ type: "text", text }));
  const failures: string[] = [];
  for (const number of to.split(",").map((t) => t.replace(/\D/g, "")).filter(Boolean)) {
    const res = await f(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: number,
        type: "template",
        template: {
          name: env.WHATSAPP_TEMPLATE || "daily_sales_summary",
          language: { code: env.WHATSAPP_TEMPLATE_LANG || "en" },
          components: [{ type: "body", parameters: params }],
        },
      }),
    });
    if (!res.ok) failures.push(`${number.slice(0, 4)}…: WhatsApp ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  return failures.length ? { channel: "whatsapp", status: "failed", detail: failures.join("; ") } : { channel: "whatsapp", status: "sent" };
}
