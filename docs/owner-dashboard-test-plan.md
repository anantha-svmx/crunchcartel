# Owner dashboard: test plan

Covers the dashboard home (`/owner`), quick entry (`/owner/orders`), CSV import (`/owner/orders/import`) and the PIN lock.

## 1. Automated tests (`npm test`)

Run on every change. All run locally; the database tests run the real migrations and seed in PGlite (Postgres in WASM).

| File | What it proves |
|---|---|
| `lib/orders/status.test.ts` | Status flow (forward jumps, one step back, cancel rules), prep timer from Accepted to Ready, SLA amber at 75% and red past the limit, today's KPIs from IST midnight |
| `lib/orders/csv.test.ts` | CSV parsing (quotes, commas and newlines in cells, BOM, CRLF), header detection, amounts, day-first IST dates, status wording, item formats, the sample file mapping, per-line errors, owner fixes for unknown items |
| `supabase/tests/orders.sql.test.ts` | `create_order` pricing, ID rules and stock deduction; `set_order_status` timestamps and rules; cancel returns stock only before prep; `import_orders` inserts, updates, re-runs and rolls back bad files; PIN set, unlock, 5-try lockout, reset rules; **RLS hides all owner data from a locked session** |
| `supabase/tests/stock.sql.test.ts` | Stock module still works through the new order functions |

Not automated: the browser UI (sound, timers, Realtime). Cover it with the manual tests below.

## 2. Setup for manual testing

1. Use a **staging** Supabase project, not live. Apply all migrations and the seed.
2. Create an owner user (Supabase → Authentication → Users), then set its role in the SQL Editor:
   `update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"owner"}' where email = '<owner email>';`
3. Turn on a few items with prices and stock (`/owner/menu` → Edit; `/owner/stock` → Count).
4. Use two devices or browsers signed in as the owner: **A** (kitchen tablet, on the dashboard) and **B** (phone, entering orders).

## 3. Manual tests

Tick each one. "Expected" is what must happen.

### PIN login

| # | Steps | Expected |
|---|---|---|
| P1 | First sign-in with email and password | "Set your PIN" appears. 1234 or 1111 is refused as too easy. Mismatched repeat is refused. |
| P2 | Set PIN 4826, then press **Lock** | PIN pad appears. Tables are empty if you query them now (see P6). |
| P3 | Enter a wrong PIN 4 times | "Wrong PIN. N tries left" counts down 4, 3, 2, 1. |
| P4 | 5th wrong PIN, then the right one | Locked for 15 minutes with the end time shown. The right PIN doesn't work until then. |
| P5 | "Forgot PIN?" on an old session | Asks you to sign out and sign in with your password. After a fresh sign-in, "Set a new PIN" works. |
| P6 | Locked, in browser devtools: `supabase.from('orders').select()` | Returns an empty list. `supabase.rpc('create_order', …)` fails with "Owner only". |
| P7 | Unlock on A only, then open B | B still asks for the PIN (each device unlocks separately). |
| P8 | Leave a device unlocked over 12 hours | The PIN pad returns within a minute of the expiry, or when the tab regains focus. |

### Kanban and Realtime

| # | Steps | Expected |
|---|---|---|
| K1 | On B, add a Swiggy order with ID SW-1001 | Within ~2 s it appears in **New** on A. No refresh needed. |
| K2 | Same ID SW-1001 again | Refused: "Swiggy order SW-1001 is already entered". |
| K3 | Tap Accept, Start prep, Ready, Picked up, Delivered on A | The card moves column by column. B's "Latest orders" shows each status. Delivered moves it to "Done today". |
| K4 | Tap **Undo** on a Preparing card | It goes back to Accepted and the prep timer keeps counting from Accepted. |
| K5 | Cancel a New order | The confirm says its stock goes back. On `/owner/stock` the ingredients are back. |
| K6 | Cancel a Preparing order | The confirm says stock stays used. Stock doesn't change. |
| K7 | Switch A off Wi-Fi for 30 s, add an order on B, then reconnect A | The order appears on A after reconnecting. If not, reload: data must be correct after a reload. |

### Sound alert

| # | Steps | Expected |
|---|---|---|
| S1 | Fresh tab on A, add an order on B | Two beeps on A. If the browser blocked sound, a "Tap to enable sound" button shows; after one tap, sound works. |
| S2 | Leave the order in New | It beeps again every 30 s, and the tab title shows "(1) New order". |
| S3 | Accept it | The beeping stops and the title returns to normal. |
| S4 | Press "Sound on" to mute, then reload | It stays muted after the reload (saved on the device). |
| S5 | Kitchen tablet on mute or low volume | Check the device volume: the app can't override it. |

### Prep timer and SLA

| # | Steps | Expected |
|---|---|---|
| T1 | Accept an order | The timer starts at 0:00 and is green. |
| T2 | Set SLA to 2 min in the Avg prep tile, wait | The timer turns amber at 1:30 and **red** after 2:00, with "over 2 min" and a red card outline. |
| T3 | Mark it Ready | The timer stops. The card shows no SLA colour. |
| T4 | Set SLA back to 20 | It applies to all devices within ~2 s. |

### KPIs

| # | Steps | Expected |
|---|---|---|
| M1 | Do 3 orders of Rs 100, 200 and 300 today; cancel the Rs 300 one | Orders 2, Revenue Rs 300, Cancelled 1. |
| M2 | Two orders taking 10 and 20 minutes from Accepted to Ready | Avg prep 15 min. It turns red if over the SLA. |
| M3 | An order placed yesterday at 23:50 IST and delivered after midnight | Not in today's orders or revenue. |
| M4 | After midnight IST | All tiles reset. Open orders from yesterday stay on the board. |

### Quick entry

| # | Steps | Expected |
|---|---|---|
| Q1 | Swiggy order with no ID | "Enter the Swiggy order ID". |
| Q2 | Direct order, amount left empty, items with direct prices | The amount is filled from prices. The dashboard shows the right Rs. |
| Q3 | Zomato order for items with no Zomato price, amount empty | Asks for the amount. |
| Q4 | Add items | "Stock this uses" lists the ingredients, in red if stock would go below 0. |

### CSV import

| # | Steps | Expected |
|---|---|---|
| C1 | Import `public/samples/partner-orders-sample.csv` as Swiggy | 5 ready, 0 problems. Result: 5 new. Stock drops for every row except the cancelled SAMPLE-1003. |
| C2 | Import the same file again | 0 new, 5 already up to date. Stock is unchanged. |
| C3 | Quick-enter Swiggy SAMPLE-1003 as New, then import | It becomes Cancelled and its stock goes back. |
| C4 | A file with renamed headers (e.g. "Order No", "Placed At", "Bill Amount") | Columns are matched automatically. Anything missed is red until you choose a column. |
| C5 | A row with "Coke 300 ml" in Items | Listed under "Items we don't recognise". Until it's matched, its line shows the error. Matching it to a menu item clears the error. |
| C6 | Rows with a bad date, a bad amount, or a duplicate order ID | Each shows "Line N: …". Import offers to skip them. |
| C7 | **A real export** from each partner dashboard | Check the columns match. Add any new header names to `HEADER_ALIASES` in `lib/orders/csv.ts`. Do this before relying on the nightly import. |

### Regression

| # | Steps | Expected |
|---|---|---|
| R1 | Public site `/`, `/menu`, `/feedback` while the owner is locked | Works normally. Feedback can still be submitted. |
| R2 | Stock alerts after orders | An order that drops an item below the minimum still raises "Turn OFF on Swiggy/Zomato" (stock module). |
| R3 | Lighthouse (mobile) on `/` and `/menu` | All four scores at 90 or above. |
