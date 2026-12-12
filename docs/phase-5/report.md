# Phase 5 report: plans, trials, push, admin and pilot metrics (no Stripe)

Branch `feat/phase-5-revenue-admin`, PR against `main`. Plan: https://claude.ai/artifact/DTsGba1VGTwJ3Z6AJWi7WD (revised without Stripe and approved on 2026-12-12: "yes for testing. we can add stripe later"). Nothing in this phase charges anyone or asks for a card.

## What was built (all 8 slices)

1. **Plans and entitlements.** `plans.features` in platform settings lists the features in Free, Pro and Studio. `has_entitlement(feature)` is the one check every gated feature uses. While `plans.pilot_all_free` is on (the default), every feature is on for everyone. Access comes from `plan_grants` rows with a source (trial, admin or referral), so billing can add a source later without changing the checks.
2. **Free 30-day trials.** A provider starts one Pro or Studio trial, once, with no card, and it ends by itself. The trial length is the `plans.trial_days` setting. Admins can give free days (1 to 366) with a required reason, and each grant is audited. The app's Pro screen shows the plan, the days left and "Nothing will be charged".
3. **Push notifications.** Database triggers write an outbox for booking requests, confirmations, declines, moves and cancellations, new messages, waitlist openings and a daily rebook digest for providers. A notification says who and when. It never includes record data or message text, and the tests check that. A burst of messages becomes one alert per 10 minutes. People can turn off each kind. The `notify` Edge Function claims the outbox, sends it through Expo's push service in batches of 100, and removes tokens that Expo reports as dead. Phones register their Expo push token on sign-in once permission has been given, and tapping a notification opens the right screen.
4. **Admin.** A Users page (search by email, name, business or handle) shows account facts only: roles, plan, live status and suspension. Admins can suspend or restore an account with a reason. Suspension hides a provider page, cancels upcoming appointments for both sides (both are told), and blocks new bookings, messages, threads, invites, waitlists and services. The person can still see, export and delete their own data, and the app shows them a banner with the reason. Settings and flags are now edited with a required reason that goes into the audit log, and a setting keeps its JSON type. Staff still cannot read beauty records.
5. **Pilot metrics, first-party.** No third-party analytics. `track_event` accepts 11 known events with up to 4 known props, and each prop value is a short slug, so names, emails and notes don't fit. The app sends route templates such as `/clients/[id]`, never ids. People can turn off "Share usage stats", which also deletes the events already kept. Nobody can read raw events. The admin Pilot metrics page shows totals for the pilot gate from the Phase 0 baseline (10+ providers live, and 50% of completed visits where the provider opened the record), plus the rebook rate, weekly active clients, trials, push devices and event counts, over 7, 30 or 90 days.
6. **Referrals.** Each provider gets an 8-character code. A new provider (in their first 30 days) can enter one code, once, and not their own. When the invited provider's profile goes live, both get 30 free Pro days (the `referrals.reward_days` setting), added after any days they already have. A referrer can earn up to 12 rewards a year (`referrals.max_rewards_per_year`). Past that, the new provider still gets their days. The terms are shown on the screen, and the reward is days, never money.
7. **Client value survey.** Four optional questions: how useful the record is (1 to 5), whether they'd miss it, whether they'd pay to keep it, and a comment. Staff see averages, counts and comments without names, never individual answers.
8. **Hardening.** The export is now version 4 and adds plan grants, push devices, notification settings and notifications, the referral code and referrals, survey answers, analytics events and suspension status. Account deletion cascades through every new table (demo mode deletes them too). New internal functions are not callable by apps, and every new table revokes default grants.

## Test results (actual runs, 2026-12-12)

| Check | Result |
|---|---|
| pgTAP (local Postgres with Supabase stub) | 359 of 359 pass, in 12 files (100 new in `11_revenue_admin`) |
| Deliberate break | Letting apps read the outbox and putting message text in the alert makes exactly those 2 tests fail |
| `turbo build typecheck lint test` | 17 of 17 tasks pass (schemas 27 tests, 5 new) |
| Push sender logic (`node --test`) | 8 of 8 pass |
| Admin web typecheck, lint, build | pass, with the new `/users` and `/metrics` pages |
| Web end-to-end in Chromium (demo mode) | new `growth` script 6 steps, and all 8 earlier scripts (provider-tools updated for the real trial): all pass, no console errors |
| Booking web page against a mocked API | pass |
| Expo export (web, iOS, Android) | succeeds |
| Secret scan of the bundles | clean (75 files) |

## Open defects and limits

- **Push isn't sending yet.** The `notify` function is written and its logic is tested, but it isn't deployed. Deploying it needs the Supabase token to have Edge Functions permission, a `NOTIFY_SECRET` function secret, and a schedule (every minute, and a daily call with `{"digest": true}`). Until then, alerts pile up in the outbox and expire after a day.
- **Expo Go on Android can't receive remote push.** The app says so on the Notifications screen. iOS Expo Go should work once the function is deployed, but this hasn't been tried on a phone. Store builds are out of scope.
- **Push receipts aren't checked.** We act on Expo's immediate tickets (including removing dead tokens), not the later receipts.
- **The "weekly active clients" count** uses app events, messages, bookings and record shares. People who opted out of usage stats are still counted when they message, book or share.
- **The record-opened rate counts** a record redeem or view by that provider from 7 days before to 1 day after a completed visit.
- **Referral abuse checks are basic:** not your own code, one per account, new accounts only, a reward only once they go live, and a yearly cap. Nothing yet stops one person running two provider accounts.
- **The web end-to-end test doesn't open the exported file.** The export contents are covered by pgTAP (server) and code review (demo).
- **Nothing in Phase 5 has been tested on a phone yet.**
- **Carried over:** the delete-account Edge Function isn't deployed, staff functions check the role but not MFA in the database, Stripe and billing are deferred (the account would not be in Rio's name), and the pilot city (D7) is still open.
