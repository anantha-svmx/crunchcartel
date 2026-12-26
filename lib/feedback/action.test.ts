// The public feedback server action, with the database and the notifier replaced by mocks.
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  rpc: vi.fn(),
  notify: vi.fn(),
  afterJobs: [] as (() => unknown)[],
}));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => m.afterJobs.push(fn) }));
vi.mock("@/lib/supabase/anon", () => ({ anonClient: () => ({ rpc: m.rpc }) }));
vi.mock("@/lib/feedback/notify", () => ({ notifyLowRating: m.notify }));

import { submitFeedback, type FeedbackState } from "../../app/(site)/feedback/actions";

const idle: FeedbackState = { status: "idle", message: "" };
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const saved = (extra: Record<string, unknown> = {}) => ({
  data: { id: "u1", rating: 5, source: "qr", channel: "swiggy", has_phone: false, order_ref: "SW-1", items: ["Loaded Fries"], ...extra },
  error: null,
});

beforeEach(() => {
  m.rpc.mockReset();
  m.notify.mockReset().mockResolvedValue([]);
  m.afterJobs.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("submitFeedback", () => {
  it("quietly accepts a bot (honeypot filled) and stores nothing", async () => {
    const r = await submitFeedback(idle, form({ rating: "1", company: "Acme" }));
    expect(r.status).toBe("ok");
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("sends nothing to the database when the form is invalid", async () => {
    const r = await submitFeedback(idle, form({ message: "hi" }));
    expect(r).toMatchObject({ status: "error", errors: { rating: expect.any(String) } });
    const consent = await submitFeedback(idle, form({ rating: "5", phone: "9876543210" }));
    expect(consent.errors?.consent).toMatch(/Tick the box/);
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("hands back what was typed, so an error doesn't wipe the form (and never the honeypot)", async () => {
    const r = await submitFeedback(idle, form({ rating: "2", crispiness: "1", message: "soggy", phone: "98765 43210", company: "", o: "a1b2c3d4e5f6" }));
    expect(r.values).toEqual({ rating: "2", crispiness: "1", message: "soggy", phone: "98765 43210" });
    m.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    const failed = await submitFeedback(idle, form({ rating: "4", message: "ok" }));
    expect(failed.values).toEqual({ rating: "4", message: "ok" });
  });

  it("passes the order code, ratings, comment and consented number to the database function", async () => {
    m.rpc.mockResolvedValue(saved({ has_phone: true }));
    const r = await submitFeedback(
      idle,
      form({ o: "A1B2C3D4E5F6", rating: "5", taste: "5", crispiness: "4", message: " yum ", phone: "+91 98765 43210", consent: "yes", company: "" }),
    );
    expect(m.rpc).toHaveBeenCalledWith("submit_feedback", {
      p_code: "a1b2c3d4e5f6",
      p_rating: 5,
      p_taste: 5,
      p_crispiness: 4,
      p_temperature: null,
      p_packaging: null,
      p_portion: null,
      p_message: "yum",
      p_phone: "9876543210",
      p_consent: true,
      p_channel: null,
    });
    expect(r).toEqual({ status: "ok", message: "Thank you!", detail: "The crew reads every one. We'll WhatsApp your coupon soon." });
    expect(m.afterJobs).toHaveLength(0); // a happy rating raises no alert
    expect(m.notify).not.toHaveBeenCalled();
  });

  it("tells the owner straight away about a rating of 2 or less, after answering the customer", async () => {
    m.rpc.mockResolvedValue(saved({ rating: 2, has_phone: true }));
    const r = await submitFeedback(idle, form({ o: "a1b2c3d4e5f6", rating: "2", temperature: "1", message: "cold", phone: "9876543210", consent: "yes" }));
    expect(r.detail).toBe("Sorry we let you down. We've flagged this to the owner. We'll WhatsApp your coupon soon.");
    expect(m.notify).not.toHaveBeenCalled(); // not yet: it runs after the response
    expect(m.afterJobs).toHaveLength(1);

    await m.afterJobs[0]();
    expect(m.notify).toHaveBeenCalledWith({
      rating: 2,
      channel: "swiggy",
      message: "cold",
      items: ["Loaded Fries"],
      orderRef: "SW-1",
      hasPhone: true,
      aspects: { temperature: 1 },
    });
  });

  it("a notification that fails never breaks anything", async () => {
    m.rpc.mockResolvedValue(saved({ rating: 1 }));
    m.notify.mockRejectedValue(new Error("Resend is down"));
    await submitFeedback(idle, form({ rating: "1" }));
    await expect(m.afterJobs[0]()).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith("low-rating notification failed", "Resend is down");
  });

  it("a second scan of the same sticker is thanked, not an error", async () => {
    m.rpc.mockResolvedValue({ data: { duplicate: true }, error: null });
    expect(await submitFeedback(idle, form({ o: "a1b2c3d4e5f6", rating: "5" }))).toEqual({
      status: "ok",
      message: "Thank you!",
      detail: "We already have your feedback for this order.",
    });
    expect(m.afterJobs).toHaveLength(0);
  });

  it("explains a flood limit, and hides database errors otherwise", async () => {
    m.rpc.mockResolvedValue({ data: null, error: { message: "Too many messages right now. Try again later." } });
    expect((await submitFeedback(idle, form({ rating: "5" }))).message).toMatch(/lot of messages/);

    m.rpc.mockResolvedValue({ data: null, error: { message: 'relation "feedback" is secret internals' } });
    const r = await submitFeedback(idle, form({ rating: "5" }));
    expect(r.status).toBe("error");
    expect(r.message).not.toMatch(/secret internals/);
    expect(r.message).toMatch(/Couldn't send that/);
  });
});
