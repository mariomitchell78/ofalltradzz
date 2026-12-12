# Phase 4 report: provider tools

Branch `feat/phase-4-provider-tools`, PR based on `feat/phase-3-booking` (PR #4). Plan: https://claude.ai/artifact/H3usakn96GWVAmb4d8DHFD (approved as written on 2026-12-12).

## What was built (all 8 slices)

1. **Client profiles.** One screen per client with visits, no-shows, last and next visit, shared sensitivities, and private notes and tags. The client never sees notes or tags. The client list has search and filters for due to rebook, new and lapsed clients.
2. **Products and formulas.** A shared product catalog. Providers add to it through `add_product`, which removes duplicates and allows 50 a day. Products record their ingredients. Formulas store products, amounts, processing time and notes, and can be reused with one tap. A warning appears only when a product contains an allergy that the client has shared with this provider. Products typed by hand are labelled as not checked.
3. **Rebooking.** After a completed visit, the provider sets "back in N weeks", books the next visit on that date, or messages the client three open times. Clients due within 14 days show on Today.
4. **Calendar upgrades.** Week view, split shifts (up to 4 blocks a day), blocked time with a label, and a date picker in place of typed dates. A waitlist: clients join for a service and a date range. When a booking is cancelled, declined or moved, a trigger marks waiting clients for that day, and they see "A time opened up" in Visits.
5. **Dashboard.** Today shows bookings, chair use (booked minutes against open hours), new and returning clients, rebook rate, no-show rate and cancellations, for this week or last week.
6. **Estimated earnings.** Weekly or monthly totals. Visits count at the price listed when they were booked (a price snapshot on each appointment). Tips, cash and product sales are added as the provider records them. Visits with no listed price are counted separately so the total is never silently low. The screen is labelled as an estimate, and no money moves.
7. **Booking link.** Each provider picks a handle and gets a QR code. In the app, `ofalltradzz://p/<handle>` opens their profile. The public web page (`apps/booking-page`) shows live profiles, services, prices and open times using only the publishable key, and links to the app for booking. `.github/workflows/pages.yml` deploys the prototype and this page together from `main`.
8. **Pro interest test and hardening.** "Start free trial" records interest only. It says so, asks for no card and can be undone. Staff see the counts in the admin Providers page. The export (version 3) and account deletion cover every new table. Products a deleted provider added stay in the catalog without their name.

## Test results (actual runs, 2026-12-12)

| Check | Result |
|---|---|
| pgTAP (local Postgres with Supabase stub) | 259 of 259 pass, in 11 files (42 new in `10_provider_tools`) |
| Deliberate break | Opening the formulas and waitlist select policies to everyone makes 4 tests fail |
| `turbo build typecheck lint test` | 17 of 17 tasks pass (schemas 22 tests, 6 new) |
| Admin web typecheck, lint, build | 6 of 6 pass |
| Web end-to-end in Chromium (demo mode) | provider-tools 11 steps, plus record, share, journey, notes, invites, booking and messaging: all pass, no console errors |
| Booking web page against a mocked API | 6 of 6 checks pass, including that a name containing HTML is shown as text and that only public tables are requested |
| Expo export (web, iOS, Android) | succeeds |
| Secret scan of the bundles and the booking page | clean (59 files) |

## Open defects and limits

- **The web booking page is not live yet.** It goes live when this work reaches `main` and Settings > Pages > Source is switched to "GitHub Actions". Until then, links and QR codes made in the app point to a page that returns 404.
- **Booking from the web page needs the app.** Its "Book in the app" link uses the `ofalltradzz://` scheme, which only a store or development build registers. In Expo Go that link does nothing, so pilot clients need the Expo Go link and the provider's name to book.
- **Nothing in Phase 4 has been tested on a phone yet,** and the live Supabase flows haven't been tried by a person.
- **The waitlist has no push notifications.** Clients see the opening only when they open Visits. Push still needs a token with Edge Functions permission.
- **The allergy warning flow with a real shared record is only unit-tested.** The browser test covers the "not shared" path.
- **The dashboard and earnings are calculated on the phone** from the provider's appointments, so a very large history will load slowly. They could move to a database function later.
- **Waitlist days use the provider's time zone in the database, but the phone's time zone in demo mode.**
- **The provider waitlist shows services and dates, not client names.** This is deliberate for now, since profile names are only public for providers.
- **Carried over:** the delete-account Edge Function is not deployed, staff RPCs check the role but not MFA in the database, payments are still deferred, and the pilot city (D7) is still open.

## Modified files (against `feat/phase-3-booking`)

```
M	.github/workflows/ci.yml
M	.github/workflows/expo-preview.yml
A	.github/workflows/pages.yml
M	.github/workflows/supabase-migrations.yml
M	CHANGELOG.md
M	apps/admin/src/app/providers/page.tsx
A	apps/booking-page/README.md
A	apps/booking-page/index.html
A	apps/booking-page/page.test.cjs
A	apps/mobile/e2e/provider-tools.web.cjs
M	apps/mobile/src/app/(client)/visits.tsx
M	apps/mobile/src/app/appointment/[id].tsx
M	apps/mobile/src/app/book.tsx
M	apps/mobile/src/app/business/hours.tsx
A	apps/mobile/src/app/business/link.tsx
A	apps/mobile/src/app/business/pro.tsx
A	apps/mobile/src/app/business/revenue.tsx
A	apps/mobile/src/app/clients/[id].tsx
A	apps/mobile/src/app/clients/formula.tsx
M	apps/mobile/src/app/new-appointment.tsx
A	apps/mobile/src/app/p/[handle].tsx
M	apps/mobile/src/app/pro/calendar.tsx
M	apps/mobile/src/app/pro/clients.tsx
M	apps/mobile/src/app/pro/studio.tsx
M	apps/mobile/src/app/pro/today.tsx
A	apps/mobile/src/app/waitlist.tsx
A	apps/mobile/src/lib/booking-link.ts
M	apps/mobile/src/lib/booking.ts
M	apps/mobile/src/lib/privacy.ts
A	apps/mobile/src/lib/pro-tools.ts
A	apps/mobile/src/lib/use-pro-tools.ts
A	apps/mobile/src/ui/pro.tsx
A	apps/mobile/src/ui/rebook.tsx
M	packages/api/src/database.ts
M	packages/api/src/index.ts
M	packages/schemas/src/index.ts
A	packages/schemas/src/provider-tools.test.ts
A	packages/schemas/src/provider-tools.ts
A	supabase/migrations/20261214000100_provider_tools.sql
A	supabase/migrations/20261214000200_export_v3.sql
A	supabase/tests/10_provider_tools.test.sql
A	docs/phase-4/report.md
```
