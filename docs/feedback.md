# Feedback capture and analysis

A QR sticker on every package opens a 30-second form. Ratings are linked to the order and its items, so the weekly summary can say *which items and which channels* are slipping, what customers complain about, and what to fix. A rating of 2 or less alerts you straight away.

Owner screen: **`/owner/feedback`** (Inbox · Weekly summary · Add Swiggy / Zomato review). Sticker: **`/owner/feedback/sticker`**.

Samples with dummy data are in [`docs/samples/`](samples/): the [weekly summary](samples/weekly-feedback-sample.txt) and the A7 sticker as [PDF](samples/feedback-sticker-A7.pdf), [SVG](samples/feedback-sticker-A7.svg) and [PNG](samples/feedback-sticker-A7.png). Rebuild them with `npm run sample:feedback`.

## 1. The customer form

The sticker's QR opens `eatcrunchcartel.com/feedback?o=<code>`.

**About `{ORDER_ID}`.** The link carries a random 12-character code that belongs to the order (`orders.feedback_code`), not the order number. Order numbers are sequential, so anyone could guess `?o=1042` and rate orders they never had. The random code can't be guessed, and it still ties the rating to the order and its items.

| Question | Required | Stored as |
|---|---|---|
| Overall rating, 1 to 5 | yes | `rating` |
| Taste, crispiness, temperature on arrival, packaging, portion size (1 to 5 each) | no | `taste`, `crispiness`, `temperature`, `packaging`, `portion` |
| Comment | no | `message` (up to 1000 characters) |
| Where did you order? | only asked when the link has no code | `channel` |
| Mobile number, for a coupon | no, **and only with the consent box ticked** | `phone`, `phone_consent` |

What a customer sees after sending: "Thank you!", an apology and "we've flagged this to the owner" for 1 to 2 stars, and "we'll WhatsApp your coupon soon" if they left a number. A second scan of the same sticker is thanked, and nothing is added.

If something goes wrong (a typo, a network blip), the form keeps what was typed.

## 2. Minimal personal data

- **No name.** The form doesn't ask for one. (The old `name` column stays in the table so old rows aren't lost. It is never filled now. You can drop it once you've looked at the old rows.)
- **Phone only with consent.** The box isn't pre-ticked, and the database refuses a number without consent (`feedback_phone_needs_consent`), whatever the code does. A ticked box with no number stores nothing.
- **Deleted after 30 days.** The Monday job wipes numbers older than `PHONE_KEEP_DAYS` (30, in `lib/feedback/constants.ts`). The form's wording quotes the same number. If you change one, you change both.
- **The wording** next to the box: *"Yes, WhatsApp me a coupon on this number. Crunch Cartel keeps my number for 30 days for this, then deletes it."*
- **Analysis never sees phones.** The weekly summary, its email and the job key can't read phone numbers. Only you, in the unlocked owner app, can.
- **Not stored:** IP address, device, location, name, email.
- **Deleting:** the Inbox has a **Delete** button on each rating. Customers can ask you to delete theirs.

This is a good-practice setup, not legal advice. If you will keep phone numbers beyond coupons, or run marketing to them, have a proper privacy notice page checked by someone qualified.

## 3. The QR sticker (A7, 74 × 105 mm)

- **Per order (recommended).** On the dashboard, each order card has **Sticker**. It opens that order's own sticker: **Print** (the page is set to exactly A7) or **Download PDF**. Print it when you pack. Because the QR is unique, the rating is linked to what was in the box.
- **Generic roll.** **Feedback → QR sticker (A7)** with no order: the same design, linking to `/feedback`. Ratings still come in, but can't be tied to items, so the item and channel analysis can't use them. Use it if per-order printing isn't practical.

The design: your sticker logo, "How was your crunch?", a 32 mm QR on a white card with a quiet zone of 4 mm (the QR standard asks for 4 modules, about 4 mm here), and "Rate in 30 seconds. Get a coupon." with the address underneath. Plain black, accent yellow and white, so it prints well on any sticker stock.

The QR is checked in the tests by decoding it with an independent reader, at 300 dpi and at a low phone-camera resolution, so a printed sticker does scan. Still scan one with your own phone before printing a batch.

Printing tips: choose paper size A7 (or your label size), 100% scale, no margins. Ask the printer for a 3 mm bleed if the black background runs to the edge. Stick it flat on the lid, not across a fold.

## 4. The owner screen

**Inbox.** Newest first. Filters: All, **Needs attention** (1 to 2 stars), **Coupons to send**, and by channel. Each rating shows its overall score, source (QR sticker, website, Swiggy review, Zomato review), channel, time, order, items, quick scores (low ones marked ▼) and the comment.
- **Mark handled** closes the alert for a low rating.
- **Send coupon on WhatsApp** opens WhatsApp with your coupon message ready, to the customer's number. Then **Mark coupon sent**. You need to write the **Coupon message** at the top first.

**Add Swiggy / Zomato review.** Type in a rating and review from the partner app: platform, date, stars, text, and the order ID if you have it. With an order ID we already know, the review is linked to its items automatically. Otherwise you can tick the items. Entering the same platform review of the same order twice is refused. Nothing is scraped and no partner password is stored.

**Weekly summary.** Pick a week (default: last full Monday to Sunday). See section 6.

## 5. Instant alert on a rating of 2 or less

Overall rating 1 or 2 (from the form or typed in) creates an alert at once:
1. A **red banner** on every owner screen, live (no refresh), until it is marked handled. The nav's Alerts badge counts it, and **Alerts** lists it.
2. **Email and WhatsApp** (optional, if set up) with the rating, channel, items, low quick scores, the comment, and whether they left a number. The message never includes the number.

The phone message goes out after the customer gets their answer, so a slow email service never delays them. If it fails, the in-app alert is still there.

A low *quick* score (say crispiness 2) with a good overall rating doesn't raise an instant alert; it shows up in the weekly summary instead.

## 6. Weekly summary: how it works

All numbers come from `lib/feedback/weekly.ts` (rules) and `lib/feedback/themes.ts` (complaint words). The screen, the Monday message and the tests all use the same code. You can read and change the rules.

**Averages by item and channel.** For each item: the average overall rating, and the same split by Direct, Swiggy and Zomato, each with how many ratings it is based on. An order's rating counts toward every item in it, so patterns across many orders matter more than one score. Lowest first; ▼ marks an average below 3.5.

**Top 3 complaints by theme.** A rating counts as a complaint about a theme when
- its matching quick score is 1 or 2 (crispiness 1 to 2 → "Not crispy / soggy"), **or**
- its comment contains the theme's words **and** the overall rating is 3 or less.

Themes: not crispy, arrived cold, packaging, portion, taste, late delivery, wrong or missing items, food quality / hygiene, price. Comments on 4 and 5 star ratings are never read as complaints ("not soggy at all!" is fine), and a complaint word right after "not", "no", "wasn't" is ignored ("not cold"). A little Hindi is understood (thanda = cold, kam = less). The three themes with the most ratings win; each shows the items and channels behind it and two quotes (lowest rating first, with anything that looks like a phone number blanked out).

**Items trending down.** An item is flagged when
- its average fell by **0.5 or more** against the 4 weeks before, with at least **3 ratings** this week and **5** before, **and**
- it fell at least **0.5 more** than the *other* items sold on the same channels.

The second test matters. If every Zomato order arrives cold, every item sold on Zomato scores lower, but that is a delivery problem, not 15 food problems. So the whole channel is reported instead: **channels trending down** (same 0.5 rule, 3 and 5 ratings).

**Suggested fixes.** Up to 5, in this order:
1. **Urgent** food-quality or hygiene complaints (hair, raw, stale, stomach trouble), even if they aren't in the top 3.
2. A fix for each top complaint theme, with 3 concrete steps. If the complaints are mostly from Swiggy / Zomato (at least 60% of them, and 15 points above their share of all feedback), a partner-specific step goes first ("mark Ready only when the rider is at the counter"). If mostly direct, a direct-delivery step goes first.
3. A fix for each channel trending down, naming its most common complaint.
4. "Look into <item>" for each item trending down, pointing at the quick score that fell most.

"Mostly on <item>" is only said when that item is in at least 40% of a theme's complaints, so a theme spread across many items isn't blamed on one.

### Worked examples (also automated tests)

1. **Averages.** Loaded Fries gets 2 and 3 on Swiggy, 5 on Direct, and 4 on Zomato (on an order that also had Wings). Its average is (2+3+5+4)/4 = **3.5**; Swiggy 2.5 from 2 ratings; Direct 5.0; Zomato 4.0. Wings gets that 4 too, plus a 5: average 4.5.
2. **Complaints.** In a week of 13 ratings, 4 mention cold (3 from Swiggy, 1 direct), 3 are soggy, 2 packaging, 1 portion. Top 3: cold 4 (31%), soggy 3, packaging 2. Cold is 75% Swiggy / Zomato, against 46% (6 of 13) of all feedback, so "Mostly Swiggy / Zomato" is added to its fix. The 5-star "not soggy at all" comment isn't counted.
3. **Trending.** Loaded Fries averaged 4.5 over 6 ratings before, 3.0 over 3 this week, on a steady channel: flagged (▼ 1.5). Wings fell from 4.0 to 2.0 on only 2 ratings: too few, not flagged. Momos fell 0.4: too small, not flagged.
4. **A channel, not the food.** Every Zomato order this week scores 2 (was 4); Swiggy is unchanged. Every item's average falls by 1.0, but none is flagged. Instead: "Zomato 4.0 → 2.0" with a fix naming its most common complaint ("arrived cold").

## 7. Setup

1. **Migration.** Run `supabase/migrations/20261227000100_feedback.sql` in the Supabase SQL Editor (after the reports migration).
2. **Coupon message.** `/owner/feedback` → Inbox → Coupon message. For example: "10% off your next WhatsApp order: use code CRUNCH10 (valid 14 days)." It is your offer, so I didn't invent one.
3. **Stickers.** See section 3.
4. **Instant alerts and Monday summary by email / WhatsApp (optional).** These use the same variables as the daily sales summary (`docs/sales-reports.md` → Daily summary): `CRON_SECRET`, `REPORT_JOB_KEY` (made on the Reports screen), `RESEND_API_KEY`, `REPORT_EMAIL_FROM`, `REPORT_EMAIL_TO`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `REPORT_WHATSAPP_TO`. For WhatsApp create two more **Utility** templates in English with these bodies, and wait for Meta to approve them:

   `low_rating_alert` (4 variables):
   ```
   Low rating alert: {{1}} from {{2}}.
   Order: {{3}}
   Comment: {{4}}
   Open the Crunch Cartel owner app, Feedback, to follow up.
   ```
   `weekly_feedback_summary` (5 variables):
   ```
   Crunch Cartel feedback, {{1}}
   Rating: {{2}}
   Top complaints: {{3}}
   Trending down: {{4}}
   First fix: {{5}}
   Open the owner app for the full summary.
   ```
   (Meta rejects a template that starts or ends with a variable, so each ends with a line of plain text. Other names: set `WHATSAPP_TEMPLATE_LOW_RATING`, `WHATSAPP_TEMPLATE_WEEKLY_FEEDBACK`.)
5. **The Monday job** runs at 8:00 AM IST (`vercel.json`: `30 2 * * 1`, UTC). It sends last week's summary and also wipes phone numbers older than 30 days. **That wipe needs `REPORT_JOB_KEY` and `CRON_SECRET`**, even if you don't use email or WhatsApp: without them numbers stay until you delete them by hand.

Try it: `curl -H "Authorization: Bearer $CRON_SECRET" "https://eatcrunchcartel.com/api/cron/weekly-feedback?dry=1"` builds last week's summary and sends and wipes nothing. Add `&week=2026-12-14` for a specific week.

## 8. Manual test plan

| # | Do | Expect |
|---|---|---|
| F1 | Run both dummy scripts, open Feedback → Weekly summary, week of 14 Dec | Same as the sample: 77 ratings, average 3.5; complaints Arrived cold (20), Not crispy (4), Packaging (2); trending down: Zomato (channel) and Loaded Fries; an Urgent hygiene fix first |
| F2 | Dashboard → an order card → **Sticker** | A7 sticker opens in a new tab. **Print** shows one A7 page and nothing else |
| F3 | Scan that sticker with a phone | `/feedback?o=…` opens, without the "Where did you order?" question |
| F4 | Send a 5 with quick taps and a comment | "Thank you!"; the rating is in the Inbox with the order and its items |
| F5 | Scan the same sticker again and send | "We already have your feedback for this order." No second row |
| F6 | Tick nothing, type a number, send | Error "Tick the box…"; everything you typed is still there |
| F7 | Send a 1 on another order | A red banner appears on an open owner screen within a few seconds; Alerts lists it; email / WhatsApp arrive if set up |
| F8 | Tick consent, add a number, send | Inbox shows the number and **Send coupon on WhatsApp** (once the coupon message is set) |
| F9 | Mark coupon sent; mark the low rating handled | The banner clears |
| F10 | Add a Swiggy review with an order ID you have entered | It shows the order's items; the review appears in the Inbox as "Swiggy review" |
| F11 | Add the same review again | Refused: "already entered" |
| F12 | Run the weekly job with `?dry=1`; then without it | First returns text only. Second sends, and reports `phonesWiped` |
| F13 | In Supabase, set a number's `created_at` 40 days back, run the job | The number is gone (and `phone_consent` false) |
| F14 | Lock the owner app (or sign out) | Feedback and the banner disappear; the database returns nothing |
| F15 | Clean up: `delete from feedback where name = '[dummy]'`, then the dummy-sales lines | Empty again |

Automated: `npm test` covers the database rules (`supabase/tests/feedback.sql.test.ts`: codes, one rating per order, consent, alerts, partner reviews, who can read what, the phone wipe, the job key), the form checks, the form's server action, the complaint words, the weekly summary and its four worked examples, and the sticker (including decoding the QR).

## 9. Limits and judgment calls

- **Order-level ratings.** A rating says how the *order* was, not each item. With 30 items and small volumes, item averages are noisy: look at the counts, and give an item a few weeks before judging.
- **Complaint words are a heuristic.** They catch the common phrasings in English and a little Hindi, not everything. Add words in `lib/feedback/themes.ts` when you see real comments slip through.
- **Instant alert threshold** is the overall rating, not each quick score. Change `LOW_RATING_MAX` in `lib/feedback/constants.ts`.
- **The coupon is manual:** you send it with one tap from the Inbox. There is no code redemption tracking.
- **Spam.** Without an order code, the form takes at most 30 submissions an hour (so a flood can't bury your alerts). A real order's sticker is never blocked.
- **Existing orders** all got a code when the migration ran, so stickers can be printed for any past order.
