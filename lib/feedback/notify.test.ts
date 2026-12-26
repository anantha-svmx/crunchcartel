import { describe, expect, it, vi } from "vitest";
import { lowRatingMessage, lowRatingParams, notifyLowRating, type LowRatingEvent } from "./notify";

const e: LowRatingEvent = {
  rating: 1,
  channel: "swiggy",
  message: "Cold & soggy <b>fries</b>. Call 98765 43210",
  items: ["Loaded Fries", "Chicken Wings"],
  orderRef: "SW-1234",
  hasPhone: true,
  aspects: { crispiness: 1, temperature: 2, taste: 4 },
};

describe("low-rating alert", () => {
  it("says who, what and why, without the phone number", () => {
    const m = lowRatingMessage(e);
    expect(m.subject).toBe("Low rating: 1/5 from Swiggy");
    expect(m.text).toContain("Order: Loaded Fries, Chicken Wings (SW-1234)");
    expect(m.text).toContain("Low scores: Crispiness 1/5, Temperature on arrival 2/5");
    expect(m.text).not.toContain("98765");
    expect(m.text).toContain("They left a number to be contacted on: open the app to see it.");
    expect(m.text).toContain("https://eatcrunchcartel.com/owner/feedback");
  });

  it("copes with a rating that has no order, comment or quick scores", () => {
    const m = lowRatingMessage({ rating: 2, channel: null, message: null, items: [], orderRef: null, hasPhone: false, aspects: {} });
    expect(m.subject).toBe("Low rating: 2/5 from website");
    expect(m.text).toContain("They did not leave a number.");
    expect(lowRatingParams({ rating: 2, channel: null, message: null, items: [], orderRef: null, hasPhone: false, aspects: {} })).toEqual(["2/5", "website", "no details", "no comment"]);
  });

  it("gives the WhatsApp template four parameters", () => {
    expect(lowRatingParams(e)).toEqual(["1/5", "Swiggy", "Loaded Fries, Chicken Wings · Crispiness 1/5, Temperature on arrival 2/5", "Cold & soggy <b>fries</b>. Call …"]);
  });

  it("is sent by email and WhatsApp when both are set up, and skipped when not", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    const env = { RESEND_API_KEY: "k", REPORT_EMAIL_FROM: "a@x.com", REPORT_EMAIL_TO: "o@x.com", WHATSAPP_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "1", REPORT_WHATSAPP_TO: "919876543210" };
    expect((await notifyLowRating(e, env, f)).map((r) => r.status)).toEqual(["sent", "sent"]);
    expect(f).toHaveBeenCalledTimes(2);
    const wa = JSON.parse(String((f.mock.calls[1] as unknown as [string, RequestInit])[1].body));
    expect(wa.template.name).toBe("low_rating_alert");
    expect((await notifyLowRating(e, {}, f)).map((r) => r.status)).toEqual(["skipped", "skipped"]);
  });

  it("escapes the customer's text in the email", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    await notifyLowRating(e, { RESEND_API_KEY: "k", REPORT_EMAIL_FROM: "a@x.com", REPORT_EMAIL_TO: "o@x.com" }, f);
    const body = JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.html).toContain("&lt;b&gt;fries&lt;/b&gt;");
    expect(body.html).not.toContain("<b>");
  });
});
