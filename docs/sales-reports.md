# Sales reports

Owner screen: **`/owner/reports`** (needs the PIN like every owner screen). Four tabs share one date range (Today, Yesterday, Last 7 / 30 days, This / Last month, or Custom), and the **Excel** and **PDF** buttons export everything in that range.

All days and hours are **IST**. **Cancelled orders are never counted** in sales; the daily summary mentions how many there were.

Sample with dummy data: [`docs/samples/`](samples/), with the [PDF](samples/crunch-cartel-sales-2026-11-23_to_2026-12-20.pdf), [Excel](samples/crunch-cartel-sales-2026-11-23_to_2026-12-20.xlsx) and [daily summary](samples/daily-summary-sample.txt). Rebuild it with `npm run sample:report`.

## How the numbers are worked out

| Figure | How |
|---|---|
| **Gross sales** | the order amount: what the customer paid (after any discount) |
| **Commission** | gross × the channel's commission % × (1 + GST on commission), from the Costing screen |
| **Gateway fees** | gross × the channel's gateway % (direct orders: 1% by default; set it to 0 on the Costing screen if UPI costs you nothing) |
| **Net payout** | gross − commission − gateway fees |
| **Avg order value** | gross ÷ orders |

Commission, fees, menu price and item cost are **stamped on each order when it comes in**, so changing a rate or an ingredient price later doesn't rewrite past reports. Orders that existed before the reports were added got the rates in force on the day they were added.

### Worked examples (these are also automated tests)

1. **Fees.** A Swiggy order of Rs 500, with 30% commission and 18% GST on commission: commission = 500 × 30% × 1.18 = **Rs 177**, net payout = **Rs 323**.
2. **Item split.** An order has 2 × Chicken Popcorn (menu Rs 109) and 1 other item, and the customer paid Rs 300 after a discount. The Rs 300, and its commission, are shared across the lines by menu value. Popcorn gets 300 × 218 ÷ (218 + the other item's price). The item lines always add back to the order total.
3. **Reconciliation.** Swiggy orders for Mon 7 – Sun 13 Dec come to Rs 1,000 gross, so we expect Rs 700. If the statement pays Rs 660, the difference is −Rs 40, inside the Rs 50 tolerance: ✓. If it pays Rs 280, the difference is −Rs 420: ⚠ **Short by Rs 420**.

## 1. Sales (daily / weekly / monthly by channel)

The headline numbers come first, then a by-channel table, then a stacked column chart of gross sales per day, week (Monday start) or month, with the table under it. At the bottom is a **daily summary preview**: the exact text the nightly message will contain, for any day.

## 2. Items & margin

For each item, per channel or all channels together, the screen shows qty, gross, commission & fees, net, cost, **margin** (net − cost) and **margin %** (margin ÷ gross).

- Cost = food (with wastage) + packaging + utilities, the same as the **Costing** screen.
- **▼ in orange** means the margin is below the Costing screen's red-flag % (default 20%).
- **"not costed"** means the item's recipe is missing a quantity or an ingredient price. Fill it in on the Costing screen. Orders placed after that will have a margin.

## 3. Payouts (reconciliation)

1. When a Swiggy / Zomato payout reaches the bank, open their statement and go to **Add a settlement**: the order days it covers (e.g. Mon–Sun), the amount credited, and the UTR.
2. The screen compares that amount with what we expected (our net payout for those days), and flags any difference bigger than **RECON_TOL** (default **Rs 50**, editable on this tab).
3. **Awaiting payout** lists the partner order days no statement covers yet, with the amount we expect.

A flagged difference is a reason to check the statement, not necessarily an error. Platforms also deduct things we don't track per order: TDS / TCS, ads, penalties, refunds, and packaging-charge commission. Note what you find in the settlement's note. If a deduction is regular (for example GST on commission), set it on the Costing screen so future expectations match.

Two statements for the same platform can't cover the same day: those orders would be counted twice.

## 4. Peak hours

This tab shows a heatmap of weekday × hour, by order count or by sales, for one channel or all. Brighter cells mean busier hours, and the busiest slot is named above the grid. Use it to plan staff and prep, and to time any Swiggy / Zomato offers.

## Exports

- **Excel:** one sheet per report (Summary, Sales by period, Items, Items by channel, Payouts, Awaiting payout, Peak hours). Amounts are real numbers in rupees, so you can add your own formulas.
- **PDF:** the same tables on A4 landscape, with the headline numbers and a coloured peak-hours grid.

Both are generated in the browser from the numbers on screen; nothing is uploaded.

## Daily summary (WhatsApp / email) at REPORT_TIME

At **REPORT_TIME = 11 PM IST** (after closing), Vercel runs `/api/cron/daily-summary`, which sends that day's summary. The text looks like [this sample](samples/daily-summary-sample.txt).

### Set up (once)

1. **Job key.** On **Reports → Sales → Daily summary → Set up automatic sending**, press **Make the key** and copy it. It can only read the daily summary. The service_role key is never used.
2. **Vercel → Settings → Environment Variables:**
   - `CRON_SECRET`: any long random string (`openssl rand -hex 32`).
   - `REPORT_JOB_KEY`: the key from step 1.
3. **Email (optional):**
   1. Create a free account at resend.com and verify `eatcrunchcartel.com` (it gives you DNS records to add).
   2. Create an API key.
   3. Set `RESEND_API_KEY`, `REPORT_EMAIL_FROM` (e.g. `Crunch Cartel Reports <reports@eatcrunchcartel.com>`) and `REPORT_EMAIL_TO` (comma-separated).
4. **WhatsApp (optional):** this needs a WhatsApp Business account on Meta's Cloud API: a Meta Business account, an app with WhatsApp added, and a phone number.
   1. Create a **Utility** message template named `daily_sales_summary`, language **English (`en`)**, with this body (7 variables):

      ```
      Crunch Cartel · {{1}}
      Orders: {{2}}
      Gross sales: {{3}}
      Net payout: {{4}}
      By channel: {{5}}
      Top items: {{6}}
      Heads-up: {{7}}
      Open the owner app for details.
      ```

   2. Wait for Meta to approve the template. (Meta rejects a template that starts or ends with a variable, which is why it ends with a plain line of text.)
   3. Set `WHATSAPP_TOKEN` (a permanent system-user token), `WHATSAPP_PHONE_NUMBER_ID` and `REPORT_WHATSAPP_TO` (e.g. `919876543210`, comma-separated).
   4. Meta charges per template message (a few paise per message).
5. **Redeploy.** Check the job under Vercel → Settings → Cron Jobs.

Without email or WhatsApp settings, those channels are simply skipped.

### Test it

From a terminal:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" "https://eatcrunchcartel.com/api/cron/daily-summary?dry=1"
```

- **Builds the text but sends nothing:** keep `?dry=1`.
- **Sends for real:** remove `?dry=1`.
- **Resends a past day:** add `?day=2026-12-20`.

The reply lists each channel as `sent`, `skipped` (not configured) or `failed` (with the reason).

### Changing REPORT_TIME

Edit `schedule` in [`vercel.json`](../vercel.json). It is cron syntax in **UTC**, and IST = UTC + 5:30:

- `30 17 * * *` = 11:00 PM IST (default)
- `0 17 * * *` = 10:30 PM IST
- `30 3 * * *` = 9:00 AM IST

The job reports **today's IST date** at the moment it runs. If you move it to the morning, also set the env var `REPORT_FOR=yesterday`. On Vercel's Hobby plan a cron may fire up to an hour late; Pro runs on time.

## Manual test plan

| # | Do | Expect |
|---|---|---|
| R1 | Run `dummy_sales.sql`, open Reports, choose Custom 23 Nov – 20 Dec 2026 | 469 orders, gross Rs 1,30,797, net Rs 98,216 (same as the sample PDF) |
| R2 | Switch Daily / Weekly / Monthly | Weekly: 4 columns; the table rows add up to the totals |
| R3 | Items tab → Swiggy | Margins are lower than Direct for the same item; ▼ on items below 20% |
| R4 | Payouts tab | 6 settlements; ⚠ Short by Rs 420.00 (Swiggy, 30 Nov) and ⚠ Over by Rs 165.00 (Zomato, 7 Dec). Awaiting: 14–20 Dec for both |
| R5 | Set the tolerance to 500 and Save | Both ⚠ turn ✓ |
| R6 | Add a Swiggy settlement for 14–20 Dec, amount 14031 | Awaiting payout clears for Swiggy |
| R7 | Add another Swiggy settlement overlapping 20 Dec | Refused: "already covers some of these days" |
| R8 | Peak hours tab | Busiest: Sat 7 PM–8 PM (21 orders); Orders / Sales switch works |
| R9 | Excel and PDF buttons | Files download and match the screen |
| R10 | Daily summary → day 20 Dec 2026 → Preview | Same text as `docs/samples/daily-summary-sample.txt` |
| R11 | Make the job key, set the env vars, run the `?dry=1` curl | JSON with the text; a wrong `CRON_SECRET` gives 401 |
| R12 | Sign out, or press Lock | Reports ask for the password / PIN again; the report functions return nothing without it |
| R13 | Clean up: run the two `delete` lines at the bottom of `dummy_sales.sql` | Reports are empty again |

Automated: `npm test` covers the SQL (`supabase/tests/reports.sql.test.ts`) and the TypeScript (`lib/reports/*.test.ts`), including the three worked examples above.
