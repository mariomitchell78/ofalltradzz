# Phase 6 report: testing kit and prototype gaps

Branch `feat/phase-6-launch-prep`, PR 7. The launch slices (1 to 8 in the Phase 6 plan) are not started.

## Slice A: testing kit (test project only)
- Sample providers Nafeeza, Krit and Nami. They confirm bookings straight away, reply to messages and can "scan" a share code.
- Home > Open the test tour > Load sample data / Remove sample data.
- A floating test bar switches between the client and provider views.
- Report a problem (admin `/feedback`) and a version label.
- It only switches on where `testing.enabled` is true. The test project's seed sets that, and the seed never runs in production.

## Slice B: prototype gaps
| Prototype screen | Status | Notes |
|---|---|---|
| Tab bars | Done | Icons copied from the prototype's SVG paths |
| Review | Done | 1 to 5 stars, "what stood out" chips and text, within 90 days of a completed visit. Public shows the first name only. Providers can reply. Staff can hide a review with an audited reason (admin `/reviews`) |
| Discover | Done | Rating, portfolio thumbnail or initials, and sorted by fit with your record, then rating. Distance and "open this week" are not built: providers have no map location yet |
| Provider | Done | Rating, years of experience, portfolio strip and reviews. "Replies in 1 hr" is not built |
| Portfolio | Done | Up to 30 public photos with the client-consent checkbox, plus before-and-after pairs. Instagram import is not built |
| Verify | Done | State, type, number and a license photo in a private bucket. Admins approve or reject on `/licenses`, which sets the badge and is audited. ID check is not built. Checking with the state board is manual |
| Reminder | Done | On the appointment screen: I'll be there, before you go (service prep note, record shared, journey photos), studio address (only for booked clients) and Directions. The 24-hour and 2-hour pushes still wait for the notify Edge Function deploy |
| JourneyCapture | Done | Live camera walks through 4 angles with last time's photo as a faint guide, plus "how does your hair feel" chips. No time-lapse |
| BeforeAfter | Done | Both photos stay private until the client says yes. Then the provider can add the pair to the portfolio, and the client can withdraw at any time. No face blur and no posting to Instagram or Stories |
| Studio | Done | Month card with estimated earnings, weekly bars, change from last month, rebook rate, no-shows, new clients and average visit. The rebook campaign sends in-app messages N weeks after a visit, once per visit, and only to clients with nothing booked. It runs when the provider opens Studio until a scheduler exists (launch slice 2) |
| Import (Square/Booksy), Checkout, deposits, tips | Not built | Import is later. Payments wait for Stripe |
| VoiceNote, Salon, Family | Not built | Phase 7 |

## Database
- 5 new migrations: `20261216000100` (testing kit) to `20261216000500` (rebook campaign). All are applied to the hosted test project.
- The export is now version 9.
- `provider_profiles` table-level SELECT is now a column list without `address_line` and `arrival_note`. Clients must select named columns, not `*`.
- New buckets: `portfolio` (public), `licenses` (private), `before-after` (private).

## Checks (run in the container; CI runs the same)
- pgTAP: 491/491 across 17 files.
- turbo build, typecheck, lint and unit tests: 17/17 tasks.
- Web e2e (demo mode): 14/14 scripts (`testing-kit`, `reputation`, `visit`, `before-after` and `campaign` are new).
- Secret scan: clean on 98 client files.

## Known limits
- Withdrawing a before and after takes it off the portfolio at once. The copied public image files stay in storage under unguessable names until the provider removes them. A cleanup job comes with launch slice 2.
- In demo mode on the web, photos are browser blob links that break after a page reload. Phones and the real backend are not affected.
- The rebook campaign and the reminder pushes need a scheduler. That is planned in launch slice 2 with the Edge Functions token.
- Not tested on a real phone by me: the guided camera, the license photo, and Directions opening Maps.

## Launch slice 1: security review
- Full write-up: [security.md](security.md) (threat model, rate limits, scanner results, pen test scope).
- Migration `20261217000100_security_hardening`: staff roles need MFA (`aal2`) in the database, booking request limits, trigger functions closed to direct calls.
- New pgTAP file 17 (20 tests). Every older test signs in with an MFA session, so the suite still covers staff paths.
- CI: Semgrep, `pnpm audit --audit-level high`, Dependabot, pinned third-party actions.
- Open critical or high findings: none. 5 moderate advisories in Expo build-time dependencies remain, with no fix in the current SDK.
- Needs Rio in the hosted dashboard: minimum password length 10.

## Launch slice 3: QA pass
- [Test plan](qa/test-plan.md), [phone checklist for Rio](qa/phone-checklist.md), and [defect log](qa/defects.md) (13 open: 2 high, both push and account deletion waiting on slice 2; 6 closed this phase).
- CI now records which screens the browser tests open and prints the ones none reached: 54 of 55. The live camera is the only gap, because a browser can't run it.
- New browser test `auth.web.cjs`: sign-up checks and the role choice.

## Launch slice 4: speed
- Full write-up: [speed.md](speed.md).
- Fixed a silent cutoff: the hosted API returns at most 1,000 rows, and the appointment list (oldest first) would have dropped a busy provider's upcoming visits. Long lists now load page by page.
- Appointment lists load 18 months plus everything ahead. Lifetime totals per client come from the new `provider_client_stats()`.
- Migration `20261217000200_speed`: indexes on all 41 foreign key columns. pgTAP 18 (6 tests) fails if one is missing.

## Launch slice 5: accessibility
- Full write-up: [accessibility.md](accessibility.md).
- New CI scan (`a11y.web.cjs`): axe-core WCAG 2.1 A/AA and touch target sizes on 24 screens in dark and light mode. The first run found 31 problems; all are fixed and the scan now passes.
- Fixes include a shared `SwitchRow` (whole-row targets), on/off states for screen readers, section tabs, day names that match what is shown, a dark-mode text color bug in multi-line fields, and two light-mode contrast fixes.
- Waiting on Rio: A1, a stronger outline color for text fields and switches (WCAG 1.4.11).

## Design audit fixes
- The design audit (separate thread) found 1 high and 6 medium bugs. Fixed here: push links for providers (with a new unit test, `apps/mobile/unit/`), own visit notes on the live backend (migration `20261217000300_qa_fixes`, pgTAP 05 +2), an "Add a visit note" button after a visit, profile saves that keep other changes when Live isn't possible yet, dates on visit rows, and the onboarding step label.
- Left for Rio (design decisions, D-15 to D-17 in the defect log): address during a pending request, the Book screen's record-sharing line, and light mode.

## Launch slice 6: store readiness (nothing submitted)
- [Readiness checklist](store/readiness.md), [store listing](store/listing.md), [privacy labels and data safety](store/privacy-labels.md), and drafts of the [privacy policy](store/privacy-policy-draft.md) and [terms](store/terms-draft.md) for the lawyer.
- `apps/mobile/eas.json`: a `pilot` internal build that follows the live channel, and a `production` store build on its own channel.
- `app.json`: camera permission text covers every camera use, microphone blocked, export compliance answered.
- Blocked on Rio: the logo for the icon and splash (the icon is still Expo's placeholder), the Apple and Google accounts (E4), the support email, and the lawyer review (E6).

## Launch slice 7: beta and crash reports
- [Beta plan](beta-plan.md): internal stage on Expo Go now, then a closed pilot with store test builds, a weekly triage routine, and exit criteria.
- Our own crash reports (E3): migration `20261217000400_client_errors` (masked, rate limited, 30-day retention, in the export, deleted with the account), a crash screen with Try again, global error reporting in the app, and admin > App errors. pgTAP 19 (11 tests). The export is version 10.

## Launch slice 8: production setup and runbook (nothing done to production)
- [Production runbook](production-runbook.md): the shape of production, one-time setup with who does each step, releases, rollbacks, incidents and regular jobs.
- `launch_preflight()` (migration `20261217000500`, pgTAP 20) and admin > Launch checks: a read-only checklist (testing kit off, no sample accounts, RLS everywhere, scheduler, staff, pilot pricing). On the test project the testing checks fail on purpose.

## Phase 6 launch: what is left
- Slice 2 (push, account deletion on the server, schedules) waits on E1.
- Decisions: A1 (outline color), D-15 to D-17 (design), E2, E4, E5, E6, D2 (logo), D7 (pilot city).
- Rio: the phone checklist, and the hosted minimum password length.
