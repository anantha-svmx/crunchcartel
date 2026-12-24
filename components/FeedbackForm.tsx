"use client";

import { useActionState } from "react";
import { submitFeedback, type FeedbackState } from "@/app/(site)/feedback/actions";
import { btn, card } from "@/lib/ui";

const initial: FeedbackState = { status: "idle", message: "" };

const field =
  "mt-2 w-full rounded-control bg-surface-2 px-4 text-text shadow-neu-inset placeholder:text-muted " +
  "focus-visible:outline-none focus-visible:ring-2 ring-accent aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-danger";
const label = "font-semibold";

export function FeedbackForm() {
  const [state, action, pending] = useActionState(submitFeedback, initial);
  const err = state.errors ?? {};

  if (state.status === "ok") {
    return (
      <div className={card} role="status">
        <p className="font-display text-h3">{state.message}</p>
        <p className="mt-2 text-muted">Every message gets read on the next shift.</p>
      </div>
    );
  }

  return (
    <form action={action} noValidate className={`${card} space-y-6`}>
      <fieldset aria-describedby={err.rating ? "rating-err" : undefined}>
        <legend className={label}>
          How was it? <span className="text-danger">*</span>
        </legend>
        <div className="mt-2 flex gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer">
              <input type="radio" name="rating" value={n} required className="peer sr-only" />
              <span className="grid size-12 place-items-center rounded-control bg-surface-2 font-display text-h4 text-muted shadow-neu-inset peer-checked:bg-accent peer-checked:text-accent-on peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
                {n}
              </span>
              <span className="sr-only">{n} out of 5</span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-caption text-muted">1 = not good, 5 = loved it</p>
        {err.rating && (
          <p id="rating-err" className="mt-1 text-small text-danger">
            {err.rating}
          </p>
        )}
      </fieldset>

      <div>
        <label htmlFor="message" className={label}>
          Your feedback <span className="text-danger">*</span>
        </label>
        <textarea
          id="message"
          name="message"
          rows={5}
          required
          minLength={5}
          maxLength={1000}
          aria-invalid={!!err.message}
          aria-describedby={err.message ? "message-err" : undefined}
          placeholder="What did you order? What should we keep, fix or add?"
          className={`${field} py-3`}
        />
        {err.message && (
          <p id="message-err" className="mt-1 text-small text-danger">
            {err.message}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="channel" className={label}>
          Where did you order?
        </label>
        <select id="channel" name="channel" defaultValue="" className={`${field} h-12`}>
          <option value="">Choose one (optional)</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="swiggy">Swiggy</option>
          <option value="zomato">Zomato</option>
          <option value="other">Other</option>
        </select>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <label htmlFor="name" className={label}>
            Name <span className="text-small font-normal text-muted">(optional)</span>
          </label>
          <input
            id="name"
            name="name"
            autoComplete="name"
            maxLength={80}
            aria-invalid={!!err.name}
            className={`${field} h-12`}
          />
          {err.name && <p className="mt-1 text-small text-danger">{err.name}</p>}
        </div>
        <div>
          <label htmlFor="phone" className={label}>
            Mobile <span className="text-small font-normal text-muted">(optional, if you want a reply)</span>
          </label>
          <input
            id="phone"
            name="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            aria-invalid={!!err.phone}
            aria-describedby={err.phone ? "phone-err" : undefined}
            className={`${field} h-12 tabular-nums`}
          />
          {err.phone && (
            <p id="phone-err" className="mt-1 text-small text-danger">
              {err.phone}
            </p>
          )}
        </div>
      </div>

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

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button type="submit" disabled={pending} className={pending ? btn.disabled : btn.primary}>
          {pending ? "Sending…" : "Send feedback"}
        </button>
        <p className="text-caption text-muted">We only use your number to reply to this message.</p>
      </div>
    </form>
  );
}
