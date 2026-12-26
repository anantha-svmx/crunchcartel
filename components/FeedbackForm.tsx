"use client";

import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { submitFeedback, type FeedbackState } from "@/app/(site)/feedback/actions";
import { ASPECTS } from "@/lib/feedback/constants";
import { CONSENT_TEXT } from "@/lib/feedback/validate";
import { btn, card } from "@/lib/ui";

const initial: FeedbackState = { status: "idle", message: "" };

const field =
  "mt-2 w-full rounded-control bg-surface-2 px-4 text-text shadow-neu-inset placeholder:text-muted " +
  "focus-visible:outline-none focus-visible:ring-2 ring-accent aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-danger";
const label = "font-semibold";

/** Five round buttons, 1 to 5. `size` is the button size: big for the overall rating, smaller for the quick ones. */
function RatingRow({ name, size, required, value }: { name: string; size: "lg" | "sm"; required?: boolean; value?: string }) {
  return (
    <div className="flex gap-2">
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n} className="cursor-pointer">
          <input type="radio" name={name} value={n} required={required} defaultChecked={value === String(n)} className="peer sr-only" />
          <span
            className={`grid place-items-center rounded-control bg-surface-2 text-muted shadow-neu-inset peer-checked:bg-accent peer-checked:text-accent-on peer-focus-visible:ring-2 peer-focus-visible:ring-accent ${
              size === "lg" ? "size-14 font-display text-h4" : "size-11 font-bold"
            }`}
          >
            {n}
          </span>
          <span className="sr-only">{n} out of 5</span>
        </label>
      ))}
    </div>
  );
}

/** 30-second feedback form. The sticker QR opens it as /feedback?o=<order code>. */
export function FeedbackForm() {
  const [state, action, pending] = useActionState(submitFeedback, initial);
  const code = useSearchParams().get("o") ?? "";
  const err = state.errors ?? {};
  const v = state.values ?? {}; // kept across an error, so nobody retypes

  if (state.status === "ok") {
    return (
      <div className={card} role="status">
        <p className="font-display text-h3">{state.message}</p>
        {state.detail && <p className="mt-2 text-muted">{state.detail}</p>}
      </div>
    );
  }

  return (
    <form action={action} noValidate className={`${card} space-y-8`}>
      <input type="hidden" name="o" value={code} />

      <fieldset aria-describedby={err.rating ? "rating-err" : undefined}>
        <legend className={`${label} text-body-lg`}>
          How was your order overall? <span className="text-danger">*</span>
        </legend>
        <div className="mt-3">
          <RatingRow name="rating" size="lg" required value={v.rating} />
        </div>
        <p className="mt-2 flex max-w-[22rem] justify-between text-caption text-muted">
          <span>1 = not good</span>
          <span>5 = loved it</span>
        </p>
        {err.rating && (
          <p id="rating-err" className="mt-1 text-small text-danger">
            {err.rating}
          </p>
        )}
      </fieldset>

      <fieldset>
        <legend className={label}>
          A few quick taps <span className="text-small font-normal text-muted">(optional)</span>
        </legend>
        <div className="mt-3 space-y-4">
          {ASPECTS.map((a) => (
            <div key={a.key}>
              <p id={`${a.key}-label`} className="text-small text-muted">
                {a.label}
              </p>
              <div role="group" aria-labelledby={`${a.key}-label`} className="mt-1">
                <RatingRow name={a.key} size="sm" value={v[a.key]} />
              </div>
            </div>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="message" className={label}>
          Anything we should keep, fix or add? <span className="text-small font-normal text-muted">(optional)</span>
        </label>
        <textarea
          id="message"
          name="message"
          rows={3}
          maxLength={1000}
          defaultValue={v.message}
          aria-invalid={!!err.message}
          aria-describedby={err.message ? "message-err" : undefined}
          className={`${field} py-3`}
        />
        {err.message && (
          <p id="message-err" className="mt-1 text-small text-danger">
            {err.message}
          </p>
        )}
      </div>

      {/* The sticker already tells us the channel; without one, ask. */}
      {!code && (
        <div>
          <label htmlFor="channel" className={label}>
            Where did you order? <span className="text-small font-normal text-muted">(optional)</span>
          </label>
          <select id="channel" name="channel" defaultValue={v.channel ?? ""} className={`${field} h-12`}>
            <option value="">Choose one</option>
            <option value="direct">WhatsApp</option>
            <option value="swiggy">Swiggy</option>
            <option value="zomato">Zomato</option>
            <option value="other">Other</option>
          </select>
        </div>
      )}

      <fieldset className="rounded-control bg-surface-2/60 p-4">
        <legend className="px-1 font-semibold">Want a coupon for your next order?</legend>
        <label htmlFor="phone" className="mt-1 block text-small text-muted">
          Mobile number <span className="text-caption">(optional)</span>
        </label>
        <input
          id="phone"
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          defaultValue={v.phone}
          aria-invalid={!!err.phone}
          aria-describedby={err.phone ? "phone-err" : undefined}
          className={`${field} h-12 tabular-nums`}
        />
        {err.phone && (
          <p id="phone-err" className="mt-1 text-small text-danger">
            {err.phone}
          </p>
        )}
        <label className="mt-4 flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            name="consent"
            value="yes"
            defaultChecked={v.consent === "yes"}
            aria-invalid={!!err.consent}
            aria-describedby={err.consent ? "consent-err" : undefined}
            className="mt-1 size-5 shrink-0 accent-[#E8B04A]"
          />
          <span className="text-small">{CONSENT_TEXT}</span>
        </label>
        {err.consent && (
          <p id="consent-err" className="mt-1 text-small text-danger">
            {err.consent}
          </p>
        )}
        <p className="mt-3 text-caption text-muted">No number? No problem. We never ask for your name, and we don&apos;t share your number.</p>
      </fieldset>

      {/* Honeypot for bots: hidden from people and screen readers. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label htmlFor="company">Company</label>
        <input id="company" name="company" tabIndex={-1} autoComplete="off" />
      </div>

      {state.status === "error" && (
        <p role="alert" className="text-small text-danger">
          {state.message}
        </p>
      )}

      <button type="submit" disabled={pending} className={`${pending ? btn.disabled : btn.primary} w-full sm:w-auto`}>
        {pending ? "Sending…" : "Send feedback"}
      </button>
    </form>
  );
}
