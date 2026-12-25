# Changelog

## Unreleased

### Round 2, Phase 2: account deletion and notifications (2026-12-25)
- Account deletion removes every photo from storage (all five photo folders, any number of files), cancels upcoming visits and tells the other person, and takes the person's name and notes off past visits. Providers can delete their account too, from Studio.
- Before-and-after photos a client declines or withdraws are deleted within the hour.
- A notification is sent once, even when two runs overlap. Failures are retried up to five times, a little later each time, and delivery receipts are checked.
- Notifications no longer name the service. Signing out stops them on that phone.
- Visit reminders come from the server, so a moved or cancelled visit no longer leaves an old reminder behind.
- Private photos stay in the storage cache for 1 second instead of an hour, so an opened link stops when the photo is deleted. Portfolio photos, which are public, can stay for a minute.
- When a provider moves a visit, the client is asked whether the new time works, and the provider sees the answer. The visit stays booked meanwhile.
- Launch checks (admin) shows stuck notifications, photos waiting to be removed and unfinished deletions.

### Round 2, Phase 1: trust fixes (2026-12-25)
- OFT-005: what a visit says about being booked comes from its current status, also after a cancel, decline, move or reload.
- OFT-006: a visit loads by its own id, with separate loading, unavailable and connection-error screens. Fast repeated taps make one booking.
- OFT-007: a conversation opens only for its two people. Anyone else sees that it isn't available, with no composer, photo button or menu. Record history says the same.
- Sharing a record and cancelling the visit at the same moment can no longer leave the provider with access, and one visit holds one share.
- Arrival tips follow the same rule as the address: only once the visit is confirmed, and not after it is cancelled.
- Before-and-after pairs are no longer copied to public storage. They are shown through links that last 5 minutes, and withdrawing stops new links at once.
- Hours have a business time zone, chosen in Studio > Hours. A phone in another zone never changes it. Visit times show on the business clock, with your own time beside it when it differs. The web booking page names the zone.
- Fixed: photos could not be uploaded from the browser build.

### Staff dashboard permissions (2026-12-25)
- OFT-008: the staff dashboard shows only the actions and pages your staff role may use. Verify, Suspend, Give free days, license decisions, flags and settings are for admins. Restricted pages and form submissions are refused on the server as well, and the database still decides.
- Disposable synthetic reports, feedback, reviews and license requests for testing the dashboard, replaced on demand.

### Round 1 QA fixes: sharing consent (2026-12-25)
- OFT-001: booking no longer shares your record unless you turn it on. The switch starts off, names the provider and the visit, and lists what it would share.
- OFT-002: a visit now says whether your record is shared for that visit, and separately lists access the provider already had, where it came from and when it ends. "Stop sharing for this visit" is on the visit, and Book shows earlier access too.
- OFT-003: Privacy > Access history says "you turned it off" only when you did. Access that ends with a cancelled or declined visit says it ended automatically, including for older entries. The stored log is never rewritten.
- OFT-004: section choices are announced as checkboxes and durations as radio buttons, each in a named group with its on/off state. Every other pill in the app announces whether it is pressed, switches read their description on the web, and each "Turn off access" button names the provider and the share.

### QA infrastructure, round 1 (2026-12-25)
- Each synthetic client and provider account has its own web address, so all four can stay signed in at once.
- New live tests drive the real web build against the hosted Supabase test project, using throwaway accounts that are deleted afterwards.
- The QA admin account sees synthetic accounts only, enforced in the database. A workflow can host the admin dashboard once a Netlify token is added.
- Fixed: if a font file failed to load, the app stayed on a loading spinner forever. It now opens in the system font.
- Fixed: on the web, a screen stayed blank or showed "Something went wrong" when the host refused one of its script files (Expo Hosting limits requests, HTTP 429). The app now asks again, a little later each time.

### Browser QA environment (2026-12-24)
- The app is published as a website for testing, connected to the Supabase test project, with demo mode and the testing kit off. It shows the commit it was built from. Synthetic client, provider and restricted admin accounts are made by a manual workflow. Guide: docs/qa-environment.md.

### Saving a record section (2026-12-24)
- Fixed: dates had to be typed as YYYY-MM-DD or the section would not save. Dates now save as people type them (10/01/2026, 10/1/26, March 2024, 03/2024, 2024), month first, and the form shows how the date was read. Impossible dates such as 02/30/2026 are refused. Progress check-ins read dates the same way.
- When something needs fixing, a message next to Save names the field. Before, the only message was at the field, which could be scrolled out of view.
- Record dates display as "Oct 1, 2026" instead of 2026-10-01.
- Fixed: after saving a form opened directly from a link, the app stayed on the form.

### Provider themes (Rio chose option C, 2026-12-14)
- Providers pick one of six color themes in Studio > Profile (OFALLTRADZZ teal, Blue on slate, Plum, Rose, Gold, Forest). It colors their profile's header panel, Book buttons and links, and their booking web page. The rest of the app keeps the OFALLTRADZZ brand. Every theme passes contrast checks.
- My Beauty > Progress shows every photo of a recent check-in (not just one) and "See all N photos".

### Rio's phone feedback (2026-12-14)
- Studio scrolls (every screen built on the shared Screen layout now scrolls) and each row has its own icon, with a check mark when done.
- The record ring, the section check marks and the Home hint now use one rule, so they agree and 100% is reachable. A new section can't be saved empty.
- My Beauty > Progress shows only real photos plus one "Add photo" tile; no empty placeholders.
- Services: descriptions show on the provider profile (cut to three lines with "See more"), on Book and in your own list. Prices can be a range ("$85 to $200") and times can be marked "can run longer" ("2 hr+"). Sample providers now have descriptions.
- Providers can add their Instagram username in Studio > Profile; the profile shows "See more work on Instagram".

### Rio's decisions (2026-12-13)
- Your record goes with you: when you book, "Share my record with {provider}" is on by default. It shares the sections you've filled in (no photos) until 12 hours after the visit, follows the visit if it moves, and stops if it's cancelled or declined. You can turn it off on the booking screen or any time in Share. The visit screen offers one tap to share if you didn't.
- The studio address now shows only once the provider confirms the booking.
- Text fields, switches and checkboxes have stronger outlines (3:1 contrast).

### Crash reports and fixes (Phase 6 launch slices 6 and 7)
- When a screen crashes, the app shows "Something went wrong" with Try again, and sends a short report with no personal data. Staff see them in admin > App errors.
- Fixed: tapping a booking alert as a provider showed "Not found".
- Fixed: a provider's own visit notes showed as "Another provider" on the live app.
- Added "Add a visit note" on a completed visit.
- Fixed: saving a profile set to Live before it was ready threw away the other changes.
- Visit rows show the date, not only the weekday.
- Store builds are configured (not submitted).

### Accessibility (Phase 6 launch slice 5)
- On/off settings are now whole-row switches that screen readers announce with their state.
- Record sections are announced as tabs; day buttons and calendar days read what they show.
- Fixed: the rebook campaign message box showed black text in dark mode.
- Light mode: teal tags and status chips now meet AA contrast.
- CI runs an accessibility scan of 24 screens in dark and light mode.

### Speed (Phase 6 launch slice 4)
- Fixed: lists longer than 1,000 rows (appointments, the client list) were cut off by the hosted API. They now load page by page.
- Appointment lists load the last 18 months plus everything ahead. Visit totals on client profiles and the client list still count every visit.
- Indexes on every foreign key column.

### Security (Phase 6 launch slice 1)
- Staff powers now need an MFA session in the database itself. An admin or support account signed in without the second step is treated as a normal user by every staff function and policy, even when called straight from the API.
- Booking request limits: 3 waiting requests per provider and 10 requests a day per client. Providers booking their own clients are not limited.
- Trigger functions can no longer be called directly.
- New security test (pgTAP 17): every table has RLS, tables without policies are closed, definer functions pin search_path, and signed-out callers can run only an approved list of functions.
- CI now runs Semgrep and a dependency audit, and Dependabot opens weekly update PRs. Third-party GitHub Actions are pinned to a commit. The migrations workflow no longer puts its input straight into a shell.
- Local auth config requires 10-character passwords, matching the app.
- Threat model, rate limit review, scanner results and pen test scope: `docs/phase-6/security.md`.

### Added (Phase 6 slice B: prototype gaps, part 1)
- Tab bar icons, using the prototype's icon shapes.
- Reviews: after a finished visit (within 90 days) a client gives 1 to 5 stars, picks what stood out and writes a few words. Shown with the first name only. Providers can reply in public. Staff can hide a review with an audited reason (admin Reviews page).
- Ratings on Discover and on provider profiles. Discover now sorts providers whose specialties match your record first, then by rating.
- Provider portfolio: up to 30 public photos with a caption and service, and the provider must confirm the client agreed. Shown on the profile and as the Discover thumbnail.
- "Year you started" on the provider profile, shown as years of experience.
- Verified badge: providers send their state, license type, number and a photo. An admin checks it with the state board and approves or rejects it on the admin License checks page, and each decision is audited. The photo is private to the provider and staff.
- Visit reminder details on an upcoming visit: "I'll be there" (shown to the provider), "Before you go" with the service's prep note, record-shared status and a journey photo shortcut, plus the studio address and Directions. Only clients with an upcoming booking can see the address.
- Providers can add a studio address, arrival tips and a "before you come" note for each service.
- Guided journey camera: the live camera walks through four angles, with last time's photo as a faint guide. There are also "How does your hair feel?" chips.
- Before and after with the client's OK: the provider takes both photos at a visit, and they stay private until the client approves. Only then can the provider add the pair to their portfolio, where it shows as B/A. The client can withdraw at any time, which takes it off the portfolio. Nothing is posted to outside apps.
- Studio month card: estimated earnings with weekly bars and the change from last month, rebook rate, no-shows, new clients and average visit.
- Rebook campaign: an in-app message from the provider N weeks after a visit, once per visit, only to clients with nothing booked. It shows how many were sent and booked this month. It runs when the provider opens Studio until a scheduler is set up.
- The data export is now version 9 and includes reviews, portfolio entries, license submissions, before-and-after requests and the rebook campaign.

### Added (Phase 6 slice A: testing kit, test project only)
- Testing kit, switched on only by the test project's seed (`testing.enabled`); off in production and in demo mode.
- Three sample providers (Nafeeza, Krit, Nami) who confirm bookings right away, answer messages with sample replies and can "scan" a share code to open your record.
- One-tap "Load sample data" and "Remove sample data": both roles, a filled record, journey entries, past visits with a note, an upcoming booking, a message thread, and five sample clients with bookings for the provider side.
- A test tour (15 tasks with ticks), a floating test bar to switch between client and provider views, "Report a problem" with the screen and app version, and a version label on Home.
- Admin "Tester feedback" page with new, seen and fixed. The data export is now version 5 and includes your problem reports.

### Added (Phase 5: plans, trials, push, admin and pilot metrics, no Stripe)
- Plans and entitlements: Free, Pro and Studio features in settings, one `has_entitlement` check, and every feature free while the pilot switch is on.
- Free 30-day Pro or Studio trials, once per provider, with no card. Admins can give free days with a reason, and each grant is audited.
- Push notifications for bookings, messages, waitlist openings and a provider rebook digest, each of which can be turned off. They never include record data or message text. The sender (`notify` Edge Function) is written and tested but not deployed yet.
- Admin: Users search, suspend and restore with a reason, free days, settings and flags edited with a reason, and a Pilot metrics page with the pilot gate, rebook rate, weekly active clients and the survey results.
- First-party usage stats with an opt-out that also deletes past events. No third-party analytics.
- Provider referrals: both sides get 30 free Pro days when the invited provider goes live, up to 12 rewards a year. The terms are shown in the app.
- An optional four-question client value survey.
- Export version 4 covers everything above. 100 new pgTAP tests (359 in total), 5 unit tests, 8 push-sender tests and a 6-step web end-to-end test.

### Added (Phase 4: provider tools, no payments)
- Client profiles: visits, no-shows, last and next visit, shared sensitivities, private notes and tags the client never sees. The client list has search and filters (due to rebook, new, lapsed).
- Products and formulas: a shared product catalog with ingredients, formulas per client with amounts and processing time, one-tap reuse, and a warning when a product contains an allergy the client has shared with you.
- Rebooking: after a completed visit, set "back in N weeks", book the next visit, or message the client three open times. Clients due within 14 days show on Today.
- Calendar: week view, split shifts (up to 4 blocks a day), blocked time with a label, a date picker instead of typed dates, and a waitlist. When a booking is cancelled, declined or moved, waiting clients see "a time opened up" in Visits (no push yet).
- Today dashboard: bookings, chair use, new and returning clients, rebook rate, no-show rate and cancellations, for this week or last week.
- Estimated earnings: weekly or monthly totals from the price listed when each visit was booked, plus tips, cash and product sales you record. Visits without a price are counted separately. No money moves.
- Booking link: a handle, a QR code and a public web page at /p/#handle (GitHub Pages) that shows live profiles, services, prices and open times with the publishable key, and opens the app to book. The page deploys from main once Pages is switched to GitHub Actions.
- Pro interest test: "Start free trial" records interest only, says so, and asks for no card. Staff see the count in the admin Providers page.
- The export and account deletion cover all of the above. 42 pgTAP tests (259 in total), 6 unit tests, an 11-step web end-to-end test and a 6-check booking page test.

### Added (Phase 3, slice 8: admin basics and hardening)
- Admin web: a Moderation page (open reports, with only the reported message shown, resolved as actioned or dismissed with a required note) and a Providers page (admins mark a provider verified or remove it, with a required reason). Every action is written to the audit log. Support staff can moderate but cannot verify.
- The data export now includes services, weekly hours, appointments, messages you sent, people you blocked and reports you filed. Account deletion also removes your message photos.
- 16 more pgTAP tests (217 in total), including account deletion for a client and a provider with bookings and messages.

### Added (Phase 3, slice 6: messaging)
- One-to-one threads between a client and a provider, opened only for a connected pair (a booking, a client-list link or a share). Start one from any appointment.
- Text, appointment cards and photos (private `message-photos` bucket, members only). Live updates through Supabase Realtime, unread counts in the Inbox.
- Block and report from the thread menu. Blocking stops messages and bookings both ways. Reports go to a staff-only queue. Sending is limited to 20 messages a minute.
- Messages are written only through `send_message`, which checks membership, blocks and the rate limit. Messages never carry record data.
- 22 pgTAP tests and a 4-step web end-to-end test.

### Added (Phase 3, slices 1 to 5 and 7: booking without payments)
- Provider Studio: business profile (name, bio, city, specialties, cancellation policy), booking rules (approve each request or instant booking, minimum notice) and a Hidden or Live switch that requires a name, a service and hours.
- Services with duration, buffer and a displayed price. No payments are taken.
- Weekly hours and time off. `bookable_slots` turns them into open times every 15 minutes in the provider's time zone, skipping booked times, buffers and time off.
- Booking: clients request a time (or book instantly), providers approve or decline, either side moves or cancels with the policy shown first, and providers mark completed or no-show. Providers can also book anyone on their client list at any free time.
- Double booking is impossible: a database exclusion constraint rejects overlapping live appointments, including buffers. Every change is kept in an append-only history.
- Provider Calendar and Today show requests and the day's schedule. Client Home shows the next appointment, Visits lists upcoming and past ones, and appointments can be added to a calendar app (.ics) with local reminders the evening before and 2 hours before.
- Find a provider: a plain directory of live profiles, filtered by specialty and city.
- Blocking: a blocked client cannot book the provider who blocked them.
- 34 pgTAP tests, 4 unit tests and a 7-step web end-to-end test for booking.

### Fixed
- Switching to the other role from the account card could bounce back on the live build before the new role loaded. It now waits for the role and shows an error if saving fails.

### Added (Phase 2, slice 8: hardening)
- Visit reminders: "Remind me" on the Home next-visit card schedules a local notification 3 days before the suggested date (no server push).
- `purge_expired_sharing_data()` clears expired share codes, old redeem attempts and expired invites. Only staff or a server job can run it.
- The data export now also includes your provider client list and the invites you sent. 3 more pgTAP tests (145 in total).
- CI runs the 5 web end-to-end scripts in Chromium against a fresh web build and fails on any console error.

### Fixed
- Live build: after choosing a role, onboarding did not move on. The app read roles only from a token claim that the hosted project does not add yet. It now falls back to reading the person's own roles from the database, waits for them before leaving onboarding, and shows an error with the reason instead of failing silently.
- The Supabase CI job failed because hosted Supabase blocks direct deletes from storage tables. The test now checks that the provider's delete has no effect.
- Chips are now at least 44 points tall, so they are easier to tap.

### Added (Phase 2, slice 7: home with real data)
- Client Home follows the prototype: greeting, a record card with a completeness ring and the next thing to add, Check in, Book and Add photo actions, the next visit (from the provider's come-back-in suggestion) and the latest note.
- Provider Today: share, joined and invited counts, active shares with sensitivity and photo flags, and import prompts. The schedule and rebooking arrive with booking in Phase 3 and 4.

### Added (Phase 2, slice 6: import and invites)
- Providers import a client list from CSV. The file is parsed on the phone (Square, contacts and spreadsheet headers), previewed, and only confirmed rows are saved, with a 2,000-row cap and duplicate emails skipped.
- Claim-your-record invites (provider to client) and bring-your-stylist invites (client to provider): single-use, 30-day codes stored as hashes, shared through the phone's share sheet. Accepting links the two people but never shares record data.
- Clients see which providers have them on their list. 17 pgTAP tests and 3 CSV parser tests.
- Email delivery of invites needs an email provider, which is not set up yet, so codes go through the share sheet for now.

### Added (Phase 2, slice 5: visit notes)
- Providers with an active grant add structured visit notes (service, summary, products, formula, come back in N weeks) to a shared section. Notes are record entries labelled provider-entered. Corrections create new versions, and the client can hide a note but not rewrite it.
- Client Visits tab shows visit history from notes. My Beauty shows notes per section, and the access log records each note written.
- 13 pgTAP tests.

### Fixed
- Cached data from one account could show briefly after signing in as another account on the same phone. The cache is now cleared whenever the signed-in person changes.

### Added (Phase 2, slice 4: hair journey)
- Journey entries with date, length and note, and guided photos from four angles. Photos are resized and re-encoded to JPEG, which strips EXIF and GPS.
- Private `progress-photos` storage bucket: owners manage their own folder. Providers can read only with an active grant that includes photos, and `provider_read_journey` logs each read.
- Timeline with length change, side-by-side compare, a progress strip in My Beauty, and progress photos in the provider's shared view.
- 16 pgTAP tests, including storage policies and revocation. The export now includes the journey, and account deletion also removes photo files.

### Added (Phase 2, slice 3: privacy center)
- Privacy screen: who can see your record (with view counts), turn off access, full access history, export as PDF or JSON, delete account.
- `export_my_data()` returns profile, roles, every record version, shares and the access log. 8 pgTAP tests.
- `delete-account` Edge Function (admin API, server side only, requires a confirmation phrase). Written but not yet deployed or tested against a live project.

### Added (Phase 2, slice 2: sharing)
- Share codes: 10 characters, 5 minutes, single use, stored only as a SHA-256 hash, shown as a QR and as text. Redeem attempts are rate limited per provider.
- Share grants scoped by section, photo flag and duration (this visit, 30 days, until revoked). Revocation takes effect on the next read.
- Providers read records only through `provider_read_record`, which checks the grant and writes an access log row on every read. The access log is append-only.
- 33 pgTAP tests for sharing. Deliberately breaking the section scope or the revocation check fails them.
- Screens: Share my record (client), Scan a client with camera or typed code (provider), the shared record view, and the provider client list.

### Added (Phase 2, slice 1: beauty record)
- Beauty record schema: records, sections (8 categories plus flagged sensitivities), entries with author and source, and an append-only version history. Writes go through `save_record_entry` and `archive_record_entry`.
- 25 pgTAP tests: owner read and write, other clients, providers, admins and anon denied, history cannot be rewritten even by the database owner, account deletion still removes everything.
- Typed field definitions and validation for every section in `@ofalltradzz/schemas`.
- My Beauty screen, section editor, and per-entry history with changes highlighted, working in demo mode with on-device storage.
- Expo Go preview also publishes from the Phase 2 branch.

### Added (Phase 1 foundation)
- pnpm + Turborepo monorepo with Expo mobile, Next.js web and admin apps.
- Design tokens package with dark and light schemes and WCAG contrast tests.
- Supabase migrations: profiles, roles, client and provider profiles, platform settings, feature flags, append-only admin audit log, role claim hook.
- pgTAP permission suite (30 tests) and CI on PostgreSQL and the Supabase local stack.
- Email sign-up, sign-in, recovery and role selection on web and mobile; Apple and Google sign-in wired behind configuration flags.
- Admin app gated by session, MFA and staff role, with flags, settings and audit log views.
- CI check that fails on Supabase secret or service_role keys in client bundles.
