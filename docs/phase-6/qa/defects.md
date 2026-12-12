# Defect log

Open items found by tests, reviews and earlier phases. Critical and high items block the pilot.

| ID | Severity | Area | What happens | Plan |
| --- | --- | --- | --- | --- |
| D-01 | High | Push | Alerts are queued but never sent, because the `notify` function isn't deployed | Slice 2, needs the token permission (E1) |
| D-02 | High | Accounts | Deleting an account from the app fails on the live backend, because `delete-account` isn't deployed | Slice 2, same permission |
| D-03 | Medium | Jobs | Purge, rebook campaign, reminder digest and photo cleanup have no schedule. The campaign runs only when a provider opens Studio | Slice 2 (pg_cron) |
| D-04 | Medium | Before and after | Withdrawn pairs leave public image copies in storage under unguessable names | Slice 2 cleanup job |
| D-06 | Medium | Booking | Hours use the phone's time zone when saved. A provider who travels shifts their hours | After pilot |
| D-07 | Low | Forms | Record dates and journey dates are typed as YYYY-MM-DD, with no date picker | Slice 5 (accessibility) |
| D-08 | Low | Hours | One block per day only; no split shifts | After pilot |
| D-09 | Low | Booking page | "Book in the app" uses `ofalltradzz://`, which Expo Go doesn't open | Store builds (slice 6) |
| D-10 | Low | Demo mode | On the web, demo photos break after a page reload | Won't fix; phones are fine |
| D-11 | Low | Referrals | Nothing stops one person running two provider accounts to earn trial days | After pilot |
| D-12 | Low | Push | Expo push receipts aren't checked, only the first ticket | Slice 2 |
| D-13 | Info | Dependencies | 5 moderate advisories in Expo build-time packages | Dependabot, next Expo SDK |
| D-14 | Info | Settings | Hosted minimum password length is 6; the app requires 10 | Rio, in the Supabase dashboard |
| D-15 | Medium | Design | The address shows while a booking is still a pending request (design shows it only once confirmed) | Rio's decision |
| D-16 | Medium | Design | Book says the record isn't shared yet; the design says it goes with you | Rio's decision |
| D-17 | Low | Design | Light mode follows the phone setting; the design is dark only | Rio's decision |
| D-18 | Medium | Accessibility | Text field and switch outlines are under 3:1 (WCAG 1.4.11) | Rio's decision A1 |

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
