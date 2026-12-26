import { describe, expect, it, vi } from "vitest";
import type { DailySummary } from "./model";
import { sendEmail, sendWhatsApp } from "./send";

const s: DailySummary = {
  day: "2026-12-20",
  orders: 2,
  gross_paise: 50000,
  fees_paise: 9200,
  net_paise: 40800,
  amount_missing: 0,
  cancelled: 0,
  same_day_last_week_gross_paise: 0,
  channels: [{ channel: "swiggy", orders: 1, gross_paise: 30000, fees_paise: 9000, net_paise: 21000 }],
  top_items: [{ name: "Chicken <Popcorn>", qty: 2 }],
  peak_hour: 13,
  flagged_settlements: 0,
  low_stock: 0,
  items_off: 0,
};

const ok = () => vi.fn(async () => new Response("{}", { status: 200 }));

describe("email (Resend)", () => {
  it("is skipped until configured", async () => {
    const f = ok();
    expect((await sendEmail(s, {}, f)).status).toBe("skipped");
    expect(f).not.toHaveBeenCalled();
  });

  it("sends text and escaped HTML to each address", async () => {
    const f = ok();
    const r = await sendEmail(s, { RESEND_API_KEY: "re_x", REPORT_EMAIL_FROM: "Reports <r@x.com>", REPORT_EMAIL_TO: "a@x.com, b@x.com" }, f);
    expect(r.status).toBe("sent");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    const body = JSON.parse(String(init.body));
    expect(body.to).toEqual(["a@x.com", "b@x.com"]);
    expect(body.subject).toBe("Crunch Cartel · 2026-12-20 · 2 orders · Rs 500");
    expect(body.html).toContain("Chicken &lt;Popcorn&gt;");
  });

  it("reports a failure", async () => {
    const f = vi.fn(async () => new Response("bad from", { status: 422 }));
    const r = await sendEmail(s, { RESEND_API_KEY: "k", REPORT_EMAIL_FROM: "f", REPORT_EMAIL_TO: "t" }, f);
    expect(r).toEqual({ channel: "email", status: "failed", detail: "Resend 422: bad from" });
  });
});

describe("WhatsApp (Cloud API template)", () => {
  it("is skipped until configured", async () => {
    expect((await sendWhatsApp(s, { WHATSAPP_TOKEN: "t" }, ok())).status).toBe("skipped");
  });

  it("sends the template with 7 body parameters to each number", async () => {
    const f = ok();
    const r = await sendWhatsApp(s, { WHATSAPP_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "123", REPORT_WHATSAPP_TO: "+91 98765 43210, 919000000000" }, f);
    expect(r.status).toBe("sent");
    expect(f).toHaveBeenCalledTimes(2);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v21.0/123/messages");
    const body = JSON.parse(String(init.body));
    expect(body.to).toBe("919876543210");
    expect(body.template.name).toBe("daily_sales_summary");
    expect(body.template.components[0].parameters).toHaveLength(7);
  });
});
