# Phase 6 launch slice 7: beta plan and crash reports

## Crash and error reports (built)

Decision E3: our own table, no Sentry (no new paid service, no third party holding stack traces).

- **What is sent:** the error message, the stack, the screen's route template (like `/appointment/[id]`, never the id), the app version and the platform. Never record contents, names or messages. The server also masks emails and long numbers.
- **When:** a screen crashes (the app shows "Something went wrong on this screen" with Try again instead of a blank screen), or an error goes unhandled anywhere. The same error is sent at most once a minute from one phone, 50 a day per person, and 200 an hour from signed-out phones in total.
- **Where to look:** admin site > App errors, grouped by message, with how many reports and people, versions, platforms and screens. Last day, 7 or 30 days.
- **Kept:** 30 days (`purge_client_errors()`, scheduled with the other jobs in slice 2). A person's own reports are in their data export and are deleted with their account.
- **Proof:** pgTAP 19 (11 tests). Not yet seen on a real phone: a native crash report needs the phone checklist or the first pilot crash.
- **Limits:** native crashes that kill the app before JavaScript runs aren't caught. Those need store builds and Apple's and Google's own crash reports (free, after E4).

## Beta plan

### Stage 1: internal (now, Expo Go)
- **Who:** Rio plus 2 or 3 trusted testers, on the live test backend with sample data.
- **How:** the live Expo Go link, the test tour, and the phone checklist.
- **Done when:** the phone checklist passes, and there are no open critical or high defects.

### Stage 2: closed pilot (after slice 2 and store accounts)
- **Who:** 10 providers in the pilot city (D7) and the clients they invite.
- **How:** a `pilot` build through TestFlight and Google internal testing, so push and deep links work. Testers report problems from the app (Report a problem).
- **Weekly routine (30 minutes):** read admin > App errors and Tester feedback, triage into the defect log, ship fixes as updates (no new store review needed for JavaScript-only fixes), and post a short changelog to testers.
- **Watch:**
  | Measure | Target | Where |
  | --- | --- | --- |
  | Providers live | 10 or more | admin > Pilot metrics (pilot gate) |
  | Visits where the provider opened the record | 50% or more | admin > Pilot metrics (pilot gate) |
  | Crash reports per 100 app opens | under 1 | App errors (crashes) against app opens in Pilot metrics |
  | Open critical or high defects | 0 | defect log |
- **Exit:** the pilot gate is met for 4 weeks in a row with the crash target met. Then Rio decides on public launch, with the pen test (E5) and the lawyer review (E6) done first.

### What testers are told
- It's a test: data may be reset, and payments are off.
- Their record is private. Nothing is shared unless they share it.
- How to report a problem, and that we read every report.
