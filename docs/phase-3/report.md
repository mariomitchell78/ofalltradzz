# Phase 3 report: booking and messaging

Branch `feat/phase-3-booking`, draft PR #4 (base `feat/phase-2-record`). Plan: https://claude.ai/artifact/JCkm2hyPpsTCyUXugyWfWh

## What was built (all 8 slices)

1. **Profile and services.** Business name, bio, city, specialties, cancellation policy and booking rules. Services have a duration, a buffer and a displayed price. A Hidden or Live switch needs a name, a service and hours.
2. **Availability.** Weekly hours and time off. `bookable_slots` gives open times every 15 minutes in the provider's time zone, skipping booked times, buffers, time off, minimum notice and the booking window.
3. **Booking core.** Request (approve by default, instant booking optional), approve, decline, cancel with a reason, move, completed and no-show. A database exclusion constraint makes double booking impossible. Every change goes into an append-only history.
4. **Provider calendar and Today.** 28 days ahead, requests at the top of Today, and providers can book anyone on their client list at any free time.
5. **Client appointments.** The next appointment on Home, Visits (upcoming and past), add to calendar (.ics), local reminders the evening before and 2 hours before, and book again.
6. **Messaging.** One-to-one threads only for connected pairs. Text, appointment cards and photos in a private bucket, Realtime updates, unread counts, block and report, and a limit of 20 messages a minute.
7. **Find a provider.** A plain directory of live profiles filtered by specialty and city.
8. **Admin basics and hardening.** Admin web Moderation and Providers pages (staff-only RPCs, a required note or reason, an audit log). Support can moderate but cannot verify. The export and account deletion now cover booking and messaging.

No payments are taken. Prices are shown only.

## Test results (actual runs, 2026-12-12)

| Check | Result |
|---|---|
| pgTAP (local Postgres with Supabase stub) | 217 of 217 pass, in 10 files (72 new: booking 34, messaging 22, admin 16) |
| Deliberate break | Removing the overlap constraint and the provider check in `respond_booking` makes the booking tests fail |
| `turbo build typecheck lint test` | 17 of 17 tasks pass (schemas now include 4 booking tests) |
| Admin web typecheck, lint, build | pass |
| Web end-to-end in Chromium (demo mode) | record 9, share 12, journey 5, notes 7, invites 6, booking 7, messaging 4 steps: all pass, no console errors |
| Expo export (web, iOS, Android) | succeeds |
| Secret scan of the bundles | clean |
| GitHub CI | green on d70e4bd, 919cc39 and 5248774 |
| Hosted test project | migrations 0100 to 0400 for Phase 3 applied through the workflow (run 48947249582 applied `20261213000400_phase3_hardening.sql`) |

## Open defects and limits

- **Nothing tested on a phone yet.** Not verified on a device: the .ics share sheet, reminders, message photos and Realtime.
- **Live (Supabase) flows for Phase 3 not tried by a person.** The database tests cover the rules, but no one has signed in on the live build and booked.
- **Admin pages untested against a real database.** They typecheck and build. Staff RPCs check the role but not MFA (aal2) in the database. MFA is enforced only by the admin app, as for the Phase 1 admin functions.
- **Push notifications not built.** Booking and message alerts need an Edge Function and a token with Edge Functions permission. Reminders are local only.
- **The delete-account Edge Function is not deployed** to the test project (same token limit).
- **Time zones.** Hours are entered in the phone's time zone, which becomes the provider's time zone. A provider who travels would shift their hours.
- **The hours editor** allows one block per day (no split shifts yet). Time off dates are typed as YYYY-MM-DD.
- **Demo mode** keeps data per device, so a client and a provider on two phones can't see each other in demo mode. Use the live build for that.
- **The auth access-token hook** is not enabled on hosted. This is optional because the app falls back to `user_roles`.
- **Still open from the baseline:** pilot city (D7, Las Vegas assumed), payments and deposits (after the pilot).

## Modified files (against `feat/phase-2-record`)

```
M	.github/workflows/ci.yml
M	.github/workflows/expo-preview.yml
M	.github/workflows/supabase-migrations.yml
M	CHANGELOG.md
M	apps/admin/src/app/actions.ts
A	apps/admin/src/app/moderation/page.tsx
M	apps/admin/src/app/page.tsx
A	apps/admin/src/app/providers/page.tsx
A	apps/mobile/e2e/booking.web.cjs
A	apps/mobile/e2e/messaging.web.cjs
M	apps/mobile/src/app/(client)/discover.tsx
M	apps/mobile/src/app/(client)/home.tsx
M	apps/mobile/src/app/(client)/inbox.tsx
M	apps/mobile/src/app/(client)/visits.tsx
A	apps/mobile/src/app/appointment/[id].tsx
A	apps/mobile/src/app/book.tsx
A	apps/mobile/src/app/business/hours.tsx
A	apps/mobile/src/app/business/profile.tsx
A	apps/mobile/src/app/business/services.tsx
A	apps/mobile/src/app/new-appointment.tsx
M	apps/mobile/src/app/pro/calendar.tsx
M	apps/mobile/src/app/pro/inbox.tsx
M	apps/mobile/src/app/pro/studio.tsx
M	apps/mobile/src/app/pro/today.tsx
A	apps/mobile/src/app/provider/[id].tsx
A	apps/mobile/src/app/thread/[id].tsx
A	apps/mobile/src/lib/booking.ts
A	apps/mobile/src/lib/calendar-file.ts
M	apps/mobile/src/lib/invites.ts
A	apps/mobile/src/lib/messaging.ts
M	apps/mobile/src/lib/privacy.ts
M	apps/mobile/src/lib/reminders.ts
A	apps/mobile/src/lib/use-booking.ts
A	apps/mobile/src/lib/use-messaging.ts
M	apps/mobile/src/ui/account-card.tsx
A	apps/mobile/src/ui/booking.tsx
A	apps/mobile/src/ui/inbox.tsx
M	packages/api/src/database.ts
M	packages/api/src/index.ts
A	packages/schemas/src/booking.test.ts
A	packages/schemas/src/booking.ts
M	packages/schemas/src/index.ts
M	supabase/functions/delete-account/index.ts
A	supabase/migrations/20261213000100_services_availability.sql
A	supabase/migrations/20261213000200_booking.sql
A	supabase/migrations/20261213000300_messaging.sql
A	supabase/migrations/20261213000400_phase3_hardening.sql
A	supabase/tests/07_booking.test.sql
A	supabase/tests/08_messaging.test.sql
A	supabase/tests/09_phase3_admin.test.sql
M	supabase/tests/run-local.sh
docs/phase-3/report.md added
```
