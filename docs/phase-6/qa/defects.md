# Defect log

## Register

Every defect since external QA began, in one place. **Independent** is ChatGPT's result, never ours. A defect is closed only when that column says Pass. Details, root causes and tests are in the sections below.

| ID | Severity | Defect | Status | Fixed in | Independent |
| --- | --- | --- | --- | --- | --- |
| OFT-001 | High | Record sharing on by default when booking | Closed | PR 20, `d94a7c9` | Pass, Round 2. Checked again in Round 3 |
| OFT-002 | Medium | Earlier access looked like sharing for this visit | Closed | PR 20, `d94a7c9` | Pass, Round 2 |
| OFT-003 | Medium | Automatic endings logged as "you turned it off" | Closed | PR 20, `d94a7c9` | Pass, Round 2 |
| OFT-004 | Medium | Sharing controls had no announced state | Closed | PR 20, `d94a7c9` | Pass, Round 2 |
| OFT-005 | Medium | "You are booked" on a cancelled visit | Closed | PR 22, `c8a5bb6` | Pass, Round 3 |
| OFT-006 | Medium | "Not found" right after booking | Closed | PR 22, `c8a5bb6` | Pass, Round 3, without a slow network. Our live test covers that: every read delayed 3 seconds, and a failed connection |
| OFT-007 | Low | Conversation screen open to outsiders | Closed | PR 22, `c8a5bb6` | Pass, Round 3 |
| OFT-008 | Medium | Staff dashboard showed controls the role can't use | Fixed, on the QA dashboard. Open until the backend authorization results are accepted | PR 24, merged as `3952ce3` | UI retest: Pass on `3952ce3` (reported by Rio, 2026-12-26). Backend results: waiting |
| P1-01 | High | Record access could outlive a cancelled visit | Fixed, on the QA site | PR 22, `c8a5bb6` | Not tested yet |
| P1-02 | High | Arrival notes sent for every booking status | Fixed, on the QA site | PR 22, `c8a5bb6` | Not tested yet |
| P1-03 | High | Withdrawn before-and-after photos stayed public | Fixed, on the QA site | PR 22, `c8a5bb6` | Not tested yet |
| P1-04 | High | Business hours moved with the phone's time zone | Fixed, on the QA site | PR 22, `c8a5bb6` | Not tested yet |
| P1-05 | Medium | Record history blank when not yours, or offline | Fixed, on the QA site | PR 22, `c8a5bb6` | Partly: another client's history was refused in Round 3 |
| P1-06 | Medium | Photo uploads failed in the browser | Fixed, on the QA site | PR 22, `c8a5bb6` | Not tested yet |
| P2-01 | High | Deletion left photos in storage | Fixed, on the QA site | PR 23, `1299cb1` | Waiting |
| P2-02 | High | Deleted accounts' upcoming visits stayed booked | Fixed, on the QA site | PR 23, `1299cb1` | Waiting |
| P2-03 | Medium | Name and note stayed on past visits | Fixed, on the QA site | PR 23, `1299cb1` | Waiting |
| P2-04 | Medium | Former staff could not be deleted | Fixed, on the QA site | PR 23, `1299cb1` | Waiting |
| P2-05 | Medium | Providers could not delete their account | Fixed, on the QA site | PR 23, `1299cb1` | Waiting |
| P2-06 | High | The same alert could be sent twice | Fixed, on the QA backend | PR 23, `1299cb1` | Needs a phone |
| P2-07 | High | Alerts named the service on the lock screen | Fixed, on the QA backend | PR 23, `1299cb1` | Needs a phone |
| P2-08 | High | A phone kept getting alerts after sign-out | Fixed, on the QA backend. No automated test | PR 23, `1299cb1` | Needs a phone |
| P2-09 | Medium | Reminders fired after a visit was moved or cancelled | Fixed, on the QA backend | PR 23, `1299cb1` | Needs a phone |
| P2-10 | Medium | A client was never asked about a new time | Fixed, on the QA site | PR 23, `1299cb1` | Waiting |
| P2-11 | High | An opened photo address can keep working after the photo is deleted: private photos for up to 5 minutes, public portfolio photos for longer | Limited, not solved. The full fix needs a paid Supabase plan | PR 25 | Waiting |

## Open items from our own tests

Found by tests, reviews and earlier phases. Critical and high items block the pilot.

| ID | Severity | Area | What happens | Plan |
| --- | --- | --- | --- | --- |
| D-01 | High | Push | Alerts are queued but never sent, because the `notify` function isn't deployed | Deployed. Open until an alert reaches a real phone |
| D-02 | High | Accounts | Deleting an account from the app fails on the live backend, because `delete-account` isn't deployed | Closed. Deployed and passing on the test project |
| D-03 | Medium | Jobs | Purge, rebook campaign, reminder digest and photo cleanup have no schedule. The campaign runs only when a provider opens Studio | Closed. Nine jobs scheduled on the test project |
| D-07 | Low | Forms | Record dates and journey dates are typed as YYYY-MM-DD, with no date picker | Slice 5 (accessibility) |
| D-08 | Low | Hours | One block per day only; no split shifts | After pilot |
| D-09 | Low | Booking page | "Book in the app" uses `ofalltradzz://`, which Expo Go doesn't open | Store builds (slice 6) |
| D-10 | Low | Demo mode | On the web, demo photos break after a page reload | Won't fix; phones are fine |
| D-11 | Low | Referrals | Nothing stops one person running two provider accounts to earn trial days | After pilot |
| D-12 | Low | Push | Expo push receipts aren't checked, only the first ticket | Deployed. Open until checked with a real phone |
| D-13 | Info | Dependencies | 5 moderate advisories in Expo build-time packages | Dependabot, next Expo SDK |
| D-14 | Info | Settings | Hosted minimum password length is 6; the app requires 10 | Rio, in the Supabase dashboard |
| D-17 | Low | Design | Light mode follows the phone setting; the design is dark only | Rio's decision |

## Closed in Phase 6

| ID | Severity | What | Fixed in |
| --- | --- | --- | --- |
| C-01 | High | Staff functions accepted a staff account that skipped MFA when called straight from the API | Slice 1, PR 8 |
| C-02 | Medium | A client could fill a provider's calendar with pending requests | Slice 1, PR 8 |
| C-03 | Medium | Workflow input went straight into a shell | Slice 1, PR 8 |
| C-04 | Medium | Third-party GitHub Actions weren't pinned to a commit | Slice 1, PR 8 |
| C-05 | High | Appointment and client lists were silently cut off at 1,000 rows by the hosted API | Slice 4, PR 8 |
| C-06 | Medium | The app downloaded every appointment ever, and 41 foreign keys had no index | Slice 4, PR 8 |
| C-07 | High | Tapping a booking push as a provider opened the client view ("Not found") | Design audit fix, PR 8 |
| C-08 | Medium | A provider's own visit notes showed as "Another provider", with no Correct button, on the live backend | Design audit fix, PR 8 |
| C-09 | Medium | After "Mark completed" there was no way to add the visit note from the visit | Design audit fix, PR 8 |
| C-10 | Medium | Saving a profile set to Live before a service and hours existed threw away every other change | Design audit fix, PR 8 |
| C-11 | Medium | Visit rows showed only the weekday, with no date | Design audit fix, PR 8 |
| C-12 | Low | Onboarding said "Step 1 of 3" with no steps 2 and 3 | Design audit fix, PR 8 |
| C-13 | Medium | 31 accessibility problems from the first automated scan | Slice 5, PR 8 |

## Closed 2026-12-13 (Rio's decisions)

- D-15: the address now shows only once the booking is confirmed.
- D-16 (default replaced by OFT-001 below): the record goes with the booking. Book has a "Share my record with {provider}" switch, on by default; the share ends 12 hours after the visit, follows a moved visit, and ends on cancel or decline. The client can stop it any time in Share.
- D-18: input, switch and checkbox outlines use the new `border.control` color (3:1).

## Round 1 external QA (build ccdbfd6), fixed 2026-12-25, validated in Round 2

| ID | Severity | What | Root cause | Regression tests |
| --- | --- | --- | --- | --- |
| OFT-001 | High | Record sharing was on by default when booking | The Book switch started on, from the D-16 decision. Rio replaced that decision: off unless the client turns it on | `consent.web.cjs`, `booking.web.cjs`, pgTAP 25 |
| OFT-002 | Medium | A visit said "shared" when only earlier access existed | `record_shared` was true for any active share with that provider, and the app never received which visit a share was for | `consent.web.cjs`, pgTAP 25 |
| OFT-003 | Medium | Automatic endings were logged as "you turned it off" | The cancel/decline trigger wrote the same `revoke` action as the client's own button | `consent.web.cjs`, pgTAP 21 and 25 |
| OFT-004 | Medium | Sharing controls had no announced state | React Native Web ignores `accessibilityState` and `accessibilityHint`; the pills set nothing else | `consent.web.cjs`, `a11y.web.cjs` |

The same checks also run on the hosted test backend in `apps/mobile/e2e/live/sharing-consent.spec.cjs`.

## QA admin dashboard (2026-12-25)

| ID | Severity | What | Root cause | Regression tests |
| --- | --- | --- | --- | --- |
| OFT-008 | Medium | The QA support account saw working-looking Verify, Suspend and Give free days controls. Approve and Reject had the same problem, and so did real support staff, including flags and settings | The pages drew every control for any staff member and relied on the database to refuse. The refusal was not shown | `e2e/staff/roles.cjs`, live `admin.spec.cjs`, pgTAP 28 |

The database refused these actions before the fix too, so no permission was exceeded.

## Round 2 (build d94a7c9), fixed 2026-12-25

OFT-005 to OFT-007 were validated in Round 3 on c8a5bb6. The P1 items were not in that round's scope, except part of P1-05.

| ID | Severity | What | Root cause | Regression tests |
| --- | --- | --- | --- | --- |
| OFT-005 | Medium | "You are booked" stayed after a visit was cancelled | The banner came from the address (`fresh=1`), and said "booked" for every status except pending | `trust.web.cjs`, live `trust.spec.cjs` |
| OFT-006 | Medium | "Not found" flashed after booking | The screen looked for the visit in a cached list that was loaded before the booking existed. It now loads the visit by its id, with separate loading, unavailable and connection-error states | `trust.web.cjs`, live `trust.spec.cjs` (3-second delay, failed connection) |
| OFT-007 | Low | Someone outside a conversation saw an empty one with a composer | The screen never checked that the conversation was in the account's list | `trust.web.cjs`, live `trust.spec.cjs` |
| P1-01 | High | Record access could outlive a cancelled visit when both happened at once | `share_record_for_booking` read the visit without locking it. The same gap let two taps make two shares | `races.sh`, pgTAP 26, live |
| P1-02 | High | Arrival notes were sent to the client for every booking status | `appointment_details` applied the status rule to the address only | pgTAP 26, live |
| P1-03 | High | Withdrawn before-and-after photos stayed at public addresses | Publishing copied the pair to the public bucket, and withdrawing removed only the database row | pgTAP 26, `races.sh`, live |
| P1-04 | High | Saving hours while travelling moved the whole business to the phone's time zone | `setHours` overwrote the stored zone with the phone's. Screens also showed the phone's clock | `timezone.test.ts`, pgTAP 26, `trust.web.cjs`, live |
| P1-05 | Medium | Record history was blank for an entry that is not yours, or on a failed connection | Neither case was handled | `trust.web.cjs`, live |
| P1-06 | Medium | Photo uploads failed in the browser build (portfolio, progress photos, before and after, license) | They read the file with a phone-only module | live `trust.spec.cjs` (before and after) |

P1-03 closes D-04 and P1-04 closes D-06, which were open in this log before Round 2.

## Phase 2 (2026-12-25)

The functions and their schedule run on the test project since 2026-12-25, which closes D-02 and D-03. D-01 and D-12 stay open until an alert has reached a real phone.

| ID | Severity | What | Root cause | Regression tests |
| --- | --- | --- | --- | --- |
| P2-01 | High | Deletion left license, portfolio and before-and-after photos in storage, and any photos past the first 1,000 | The function read two tables, one page each. It now lists files from storage until none are left | pgTAP 27, `functions.test.mjs` |
| P2-02 | High | A deleted client's upcoming visits stayed booked, and a deleted provider's clients were not told | Nothing cancelled them | pgTAP 27, `races.sh`, `functions.test.mjs` |
| P2-03 | Medium | A deleted client's name and note stayed on past visits | They are copied onto the visit | pgTAP 27 |
| P2-04 | Medium | Someone who had been staff could not be deleted | The audit log refused the change to its author column | pgTAP 27 |
| P2-05 | Medium | Providers had no way to delete their account | The button was only in the client's Privacy screen | `visit.web.cjs` |
| P2-06 | High | Two overlapping runs could send the same alert twice | A claimed alert was not reserved | pgTAP 27, `races.sh`, `functions.test.mjs` |
| P2-07 | High | Alerts named the service on the lock screen | The text included it | pgTAP 11 and 27, `functions.test.mjs` |
| P2-08 | High | After signing out, a phone kept getting that person's alerts | The phone was never unregistered | None yet: needs a real phone |
| P2-09 | Medium | "Remind me" reminders still fired after a visit was moved or cancelled | They were stored on the phone | pgTAP 27 |
| P2-10 | Medium | A provider could move a visit, and the client was never asked | There was no answer to give | pgTAP 27, `visit.web.cjs` |
| P2-11 | High | An opened photo address can outlive the photo | Supabase's edge servers may keep a copy of an opened file, and only [paid plans clear it on deletion](https://supabase.com/docs/guides/storage/cdn/smart-cdn). No upload setting prevents it reliably: with a cache time of 1 second, 4 of 15 opened links still worked after the file was removed. An expired link was always refused, so every private photo link now lasts 5 minutes at most (messages and licenses had 10) | live `zz-phase-2.spec.cjs` |

P2-11 stays open. A public portfolio address has no expiry, so on the free plan it can keep working for about as long as the edge keeps its copy, which Supabase documents as an hour by default. Also, someone who fetched a private photo with their own sign-in token, which the app never does, can fetch it again with that same token while it lasts.
