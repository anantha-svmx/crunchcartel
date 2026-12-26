import { describe, expect, it } from "vitest";
import { CONSENT_TEXT, normalizePhone, parseFeedbackForm } from "./validate";

const form = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });

describe("phone numbers", () => {
  it("accepts the usual ways of writing a mobile number", () => {
    for (const raw of ["9876543210", "+91 98765 43210", "098765 43210", "91-9876543210", "98765-43210"]) expect(normalizePhone(raw)).toBe("9876543210");
  });
});

describe("the feedback form", () => {
  it("needs only an overall rating", () => {
    const r = parseFeedbackForm(form({ rating: "4" }));
    expect(r).toEqual({ ok: true, value: { code: null, rating: 4, aspects: {}, message: null, phone: null, consent: false, channel: null } });
  });

  it("rejects a missing or out-of-range rating", () => {
    for (const rating of ["", "0", "6", "x", "3.5"]) {
      const r = parseFeedbackForm(form({ rating }));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.rating).toBeDefined();
    }
  });

  it("reads the quick ratings, skipping blanks and nonsense", () => {
    const r = parseFeedbackForm(form({ rating: "2", taste: "4", crispiness: "1", temperature: "", packaging: "9", portion: "abc" }));
    expect(r.ok && r.value.aspects).toEqual({ taste: 4, crispiness: 1 });
  });

  it("keeps a phone number only with the consent box ticked", () => {
    const no = parseFeedbackForm(form({ rating: "5", phone: "9876543210" }));
    expect(no.ok).toBe(false);
    if (!no.ok) expect(no.errors).toEqual({ consent: expect.stringContaining("Tick the box") });

    const yes = parseFeedbackForm(form({ rating: "5", phone: "+91 98765 43210", consent: "yes" }));
    expect(yes.ok && [yes.value.phone, yes.value.consent]).toEqual(["9876543210", true]);
  });

  it("a ticked box with no number is an error, not silent consent", () => {
    const r = parseFeedbackForm(form({ rating: "5", consent: "yes" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.phone).toMatch(/Add your number/);
  });

  it("rejects numbers that aren't Indian mobiles", () => {
    for (const phone of ["12345", "5876543210", "98765432101234"]) {
      const r = parseFeedbackForm(form({ rating: "5", phone, consent: "yes" }));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.phone).toBeDefined();
    }
  });

  it("only trusts a well-formed order code", () => {
    expect(parseFeedbackForm(form({ rating: "5", o: "A1B2C3D4E5F6" }))).toMatchObject({ value: { code: "a1b2c3d4e5f6" } });
    for (const o of ["12", "a1b2c3d4e5f", "a1b2c3d4e5f6a", "zzzzzzzzzzzz", "1; drop table orders"]) {
      expect(parseFeedbackForm(form({ rating: "5", o }))).toMatchObject({ value: { code: null } });
    }
  });

  it("only takes known channels, and trims the comment", () => {
    expect(parseFeedbackForm(form({ rating: "5", channel: "swiggy", message: "  great  " }))).toMatchObject({ value: { channel: "swiggy", message: "great" } });
    expect(parseFeedbackForm(form({ rating: "5", channel: "uber" }))).toMatchObject({ value: { channel: null } });
    expect(parseFeedbackForm(form({ rating: "5", message: "x".repeat(1001) })).ok).toBe(false);
  });

  it("the consent wording states the retention period", () => {
    expect(CONSENT_TEXT).toContain("30 days");
  });
});
