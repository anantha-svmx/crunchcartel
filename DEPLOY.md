# Crunch Cartel website: deploy guide

Public site: `/`, `/menu`, `/about`, `/feedback`, `/contact`. Owner tools stay at `/owner/*` (not indexed).
Canonical domain: **eatcrunchcartel.com**. Every other host 301-redirects to it.

## 1. Database (Supabase)

Run these once, in order, in **Supabase → SQL Editor**:

1. `supabase/migrations/20261224000200_website.sql`: adds the website columns to `menu_items`, the `public_menu` view and the `feedback` table.
2. The **Website fields** block at the end of `supabase/seed.sql`, from the `-- ── Website fields` line to the end. It sets veg flags, descriptions, bestsellers and sort order, and it is safe to re-run.
   On a fresh database, `supabase db reset` runs all migrations and the whole seed for you.

**The menu stays empty until you do this.** For each item you want to show, in **Table Editor → menu_items**:

| Column | Set to |
|---|---|
| `direct_price_paise` | Price × 100, e.g. Rs 119 → `11900` |
| `is_active` | `true` |
| `allergens` | e.g. `gluten, egg, milk` (from the real recipe) |
| `is_sold_out` | `true` when it runs out tonight, `false` next day |
| `photo_url` | Optional. Upload to Storage → a **public** bucket, paste the public URL |

Changes show on the site within 60 seconds. Read feedback in **Table Editor → feedback**.

### Menu & Stock module (owner app at `/owner`)

1. Run `supabase/migrations/20261224000300_stock.sql` in the SQL Editor. It adds the stock ledger, alerts, the stock functions and a public `menu-photos` storage bucket. It also sets a default reorder level for each ingredient: enough for 10 portions of its biggest use.
2. **Enter opening stock.** Every ingredient starts at 0, so every tracked item is **sold out on the website** until you do. Go to `/owner/stock` and press **Count** for each ingredient.
3. Day to day:
   - **Orders → Record order** for every WhatsApp, Swiggy and Zomato order. Stock is deducted using each item's recipe.
   - **Add purchase** when stock comes in.
   - **Wastage** when something is thrown away.
   - **Count** at each stock-take. It corrects any drift.
4. **Alerts** tells you when to switch an item OFF or ON in the Swiggy and Zomato partner apps. Tick each platform once you've done it. The website updates by itself.

### Owner dashboard, orders and PIN (`/owner`)

1. Run `supabase/migrations/20261225000100_orders_dashboard.sql`. **Every owner screen will ask for a PIN after this**, including Costing.
2. Open `/owner`, sign in with your email and password, and set a 4–8 digit PIN. Each device needs the PIN once every 12 hours, or again after you press **Lock**.
3. Forgot the PIN: sign out, sign back in with your password, then choose "Forgot PIN?" within 10 minutes.
4. Swiggy/Zomato orders: quick-enter each one at **New order**. Each night, export the orders CSV from the partner dashboard and upload it at **Import**. Re-importing never doubles orders or stock.
5. The test plan is in `docs/owner-dashboard-test-plan.md`.

### Sales reports (`/owner/reports`)

1. Run `supabase/migrations/20261226000100_reports.sql`. It stamps commission, gateway fees and item costs on every order (existing orders get today's rates), and adds settlements, the report views and the daily summary.
2. Want to try it with sample numbers first? Run `supabase/samples/dummy_sales.sql` (4 weeks of made-up orders, 23 Nov – 20 Dec 2026, tagged `[dummy]`). The clean-up lines are at the bottom of that file. It doesn't touch stock.
3. Nightly WhatsApp / email summary (optional): see `docs/sales-reports.md` → "Daily summary".

### Feedback and QR stickers (`/owner/feedback`)

1. Run `supabase/migrations/20261227000100_feedback.sql` (after the reports migration: it uses the same job key). It gives every order a random sticker code, moves the public form behind a checked database function, and adds alerts for ratings of 2 or less.
2. Open `/owner/feedback`, and under **Inbox → Coupon message** write what people who leave a number will get. Until you do, no coupon can be sent.
3. Print stickers: on the dashboard, each order card has a **Sticker** link (a QR for that order). For a pre-printed roll, use **Feedback → QR sticker (A7)**. Test-scan one before a batch.
4. Instant alerts and the Monday summary by email / WhatsApp are optional: see `docs/feedback.md` → "Setup". The in-app alert (red banner and **Alerts**) works without them.
5. Want to try it first? Run `supabase/samples/dummy_sales.sql`, then `supabase/samples/dummy_feedback.sql`. Clean-up lines are at the bottom of each (feedback first).

Rules: an item is **sold out** when the portions possible fall below **3**, and back **on** at 3 or more. To change the 3, edit `settings.min_portions` in Table Editor. Frying oil and seasoning (`is_minor`) never limit portions. Run the tests with `npm test`.

## 2. Vercel

1. Sign in at vercel.com with GitHub → **Add New… → Project** → import `anantha-svmx/crunchcartel`.
2. Framework preset: **Next.js** (auto). Leave build settings at their defaults.
3. **Environment Variables** (Production and Preview):

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | from Supabase → Project Settings → API |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the **anon** key (never the service_role key) |
   | `NEXT_PUBLIC_WHATSAPP_NUMBER` | `91` + your 10-digit number, digits only |
   | `NEXT_PUBLIC_SWIGGY_URL` | leave empty until enrolled |
   | `NEXT_PUBLIC_ZOMATO_URL` | leave empty until enrolled |

   Only for the nightly sales summary (all optional, server-only, never `NEXT_PUBLIC_`):

   | Name | Value |
   |---|---|
   | `CRON_SECRET` | any long random string (Vercel sends it to the job) |
   | `REPORT_JOB_KEY` | from **Reports → Daily summary → Set up automatic sending** |
   | `RESEND_API_KEY`, `REPORT_EMAIL_FROM`, `REPORT_EMAIL_TO` | for email |
   | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `REPORT_WHATSAPP_TO` | for WhatsApp |

   The same keys also send the instant low-rating alert and the Monday feedback summary (`docs/feedback.md`).

4. **Deploy.** Every push to `main` redeploys automatically.
5. When you get the Swiggy/Zomato links: add them as env vars, then **Deployments → ⋯ → Redeploy**. `NEXT_PUBLIC_*` values are baked in at build time.

> Vercel's free Hobby plan is for non-commercial use only. A business site needs the **Pro** plan.

## 3. Domains

The site's canonical address is **`https://eatcrunchcartel.com`** (no `www`): the code's canonical tags, sitemap and share cards all use it. Redirects are set **only here in Vercel**, not in the code.

In **Vercel → Project → Settings → Domains**, add all four and set each one like this. Click a domain's **Edit** to change it.

| Domain | Setting in Vercel |
|---|---|
| `eatcrunchcartel.com` | **Connect to an environment: Production**. No redirect. |
| `www.eatcrunchcartel.com` | **Redirect to** `eatcrunchcartel.com`, status **301** |
| `eatcrunchcartel.in` | **Redirect to** `eatcrunchcartel.com`, status **301** |
| `www.eatcrunchcartel.in` | **Redirect to** `eatcrunchcartel.com`, status **301** |

> **Watch out:** when you add `eatcrunchcartel.com`, Vercel suggests redirecting it to `www.eatcrunchcartel.com`. Don't accept that. If `eatcrunchcartel.com` shows "Redirects to www…", edit it to **no redirect**. Every redirect must point at `eatcrunchcartel.com`, and nothing may redirect away from it.

### DNS records (at your domain registrar)

**Use the exact values Vercel shows** on the Domains page for each domain. Vercel's recommended values change over time and can be specific to your project. At the time of writing they were:

| Type | Name/Host | Value | TTL |
|---|---|---|---|
| A | `@` | `216.198.79.1` | Auto / 3600 |
| CNAME | `www` | `cname.vercel-dns.com` (or the project-specific `…vercel-dns-0xx.com` Vercel shows) | Auto / 3600 |

Add both records for `.com` and for `.in`. Delete any other A, AAAA or CNAME records on `@` and `www` first, such as the registrar's "parked" page. Older guides list `76.76.21.21` for the A record. It still works, but follow what Vercel shows you.

- If the registrar has **CAA** records, add `0 issue "letsencrypt.org"` so Vercel can issue HTTPS certificates.
- DNS usually takes minutes but can take up to 48 hours. Vercel shows **Valid Configuration** when it's done.

Check the redirect from a terminal:
```bash
curl -sI https://eatcrunchcartel.in/menu | grep -iE "^(HTTP|location)"
# HTTP/2 301
# location: https://eatcrunchcartel.com/menu
```

**Test from a phone on mobile data, not the office laptop.** The office network's Zscaler proxy intercepts new domains, and from that network every URL above shows a `gateway.zscalertwo.net` redirect instead of your site.

**`ERR_TOO_MANY_REDIRECTS`?** Two rules are sending visitors back and forth. Check that:

1. `eatcrunchcartel.com` in Vercel has **no redirect**, and every other domain redirects **to** it.
2. You're on a deploy made after the host redirects were removed from `next.config.ts`.
3. If the domain's DNS is on **Cloudflare**, the records are **DNS only** (grey cloud), or SSL/TLS mode is **Full**. "Flexible" mode loops with Vercel.

After fixing, clear the browser's cache for the site, or test in a private window: browsers remember 301 redirects.

## 4. After launch

- Google Search Console: add `eatcrunchcartel.com` as a Domain property and submit `https://eatcrunchcartel.com/sitemap.xml`.
- Check the structured data at https://search.google.com/test/rich-results with the home page URL.
- Google Business Profile: set it up as a service-area business with the same four areas and hours.

## 5. Test checklist

Run on a real phone (360 px wide) and on desktop after each deploy.

1. **Menu data:** set one item active with a price in Supabase. Within 60 s it shows on `/menu` with the right name, portion, `Rs` price and veg/non-veg mark. Set it inactive and it disappears.
2. **Sold out:** set `is_sold_out = true`. The tile shows the red **Sold out** label, a grey photo, a muted name and price, a disabled "Sold out" button, and it moves to the end of its category. It also drops out of Home bestsellers.
3. **Veg filter:** turn on **Veg only**. Only green-circle items remain, the URL ends in `?veg=1`, and reloading keeps the filter. Categories with no veg items disappear.
4. **Order buttons:** WhatsApp opens a chat with the right number and the item name already typed. Swiggy/Zomato read "soon" until their links are set, then open the right store page.
5. **Feedback:** submitting empty shows errors. A valid submission shows "Thanks", and the row appears in Supabase `feedback`. Feedback rows can't be read with the anon key (`curl` the REST URL with the anon key and get `[]` or an error).
6. **Redirects:** `http://` and `https://` for `eatcrunchcartel.in`, `www.eatcrunchcartel.in` and `www.eatcrunchcartel.com` all return **301** to the same path on `https://eatcrunchcartel.com`.
7. **Lighthouse (mobile)** on `/` and `/menu`: Performance, Accessibility, Best Practices and SEO all **≥ 90**. Re-check after adding real photos.
8. **SEO:** `/sitemap.xml` lists 5 URLs, `/robots.txt` blocks `/owner`, each page has its own title and canonical URL, and sharing the link on WhatsApp shows the gold Crunch Cartel preview card.
9. **Schema:** Google's Rich Results Test finds a valid **Restaurant** with hours 12:00–22:00 and the four areas served.
10. **Accessibility:** tab through every page. The focus ring is visible on every link, button and form field. With reduced motion on (iOS: Settings → Accessibility → Motion), buttons don't shrink on press. The FSSAI number shows in the footer on every page.
