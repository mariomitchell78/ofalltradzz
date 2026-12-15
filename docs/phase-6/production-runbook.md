# Phase 6 launch slice 8: production setup and runbook

**Nothing here has been done to production.** There is no production project yet. Each step marked **Rio** needs Rio's yes, and most need a paid plan (E2).

## 1. Shape of production

| Piece | Test (today) | Production (proposed) |
| --- | --- | --- |
| Supabase project | `krrspwqgaodqeewmivgr`, Free plan, test data, testing kit on | A **new, separate** project, Pro plan ($25 a month, E2), daily backups, no sample data, testing kit off |
| App updates | Expo branches `preview` (demo) and `live` (test backend) | Expo channel `production` (store builds only), published by hand |
| Admin site | Local or a preview deploy | Vercel (or similar), pointed at production, MFA required (already enforced in the database) |
| Booking page | GitHub Pages, test backend | Same site, switched to the production project's public key at launch |
| Secrets | GitHub secrets for the test project | Separate secrets with `PROD_` names, in a GitHub **environment** called `production` that needs Rio's approval for every run |

## 2. One-time setup (in order)

1. **Rio:** create the production Supabase project on the Pro plan. Region near the pilot city. Turn on Point-in-Time Recovery if the budget allows.
2. **Rio:** in that project, set Authentication > Email minimum password length to 10, turn on leaked password protection, keep TOTP MFA on, turn off anonymous sign-ins, and set the site URL and redirect URLs.
3. **Rio:** create a project-scoped access token and save it as the GitHub secret `PROD_SUPABASE_ACCESS_TOKEN` inside a `production` environment with Rio as required reviewer.
4. **Me:** add a production job to the migrations workflow that only runs in that environment. It does a dry run first and never runs `seed.sql` (the seed turns on the testing kit).
5. **Me:** apply all migrations. Then, as the first admin, run admin > **Launch checks** (`launch_preflight()`). Every check must pass: testing kit off, no sample accounts, RLS everywhere, scheduler installed, staff present.
6. **Me:** deploy the `notify` and `delete-account` functions with their secrets, and schedule the jobs (slice 2's steps, repeated on production).
7. **Rio:** make the first admin account (sign up, then one SQL line that grants the role, run by Rio in the dashboard), and enrol an authenticator app.
8. **Me:** build the store apps with the `production` profile once the logo and accounts exist (slice 6). Submitting is Rio's call.

## 3. Releasing a change

1. The PR is green in CI (types, lint, unit, pgTAP, browser tests, accessibility, Semgrep, audit, secret scan).
2. Migrations go to the **test** project first and are checked there.
3. Rio approves the production run in GitHub. Migrations apply.
4. JavaScript-only changes ship as an Expo update to the `production` channel. Anything native (new module, permission, icon) needs a new store build and review.
5. Watch admin > App errors and Pilot metrics for 24 hours.

## 4. Rolling back

| What broke | Do this |
| --- | --- |
| A JavaScript update | Republish the previous update group to the `production` channel (`eas update:republish`). Phones get it on the next launch |
| A migration | Write a new migration that reverses it. Never edit an applied migration. If data was damaged, restore from backup (Pro plan) to a new project and copy the rows back |
| A bad store build | Expire the build in TestFlight or halt the staged rollout in Google Play |

## 5. Incidents

1. **Data exposure suspected** (one user saw another's data): turn the affected feature off with a feature flag or revoke the function's execute right, then investigate. Record what happened, who was affected, and when they were told. Data protection laws can require notifying users and regulators within days, so tell Rio at once.
2. **Outage:** check the Supabase status page, then admin > App errors. Post a short note to pilot testers.
3. **Abuse:** suspend the account from admin > Users (audited). Reports come in through admin > Reports.

## 6. Regular jobs

| Job | How often | Owner |
| --- | --- | --- |
| Read App errors and Tester feedback | Weekly in the pilot | Me |
| Merge Dependabot PRs after CI | Weekly | Me, Rio approves merges |
| Check backups restore | Monthly, to a scratch project | Me (after Pro) |
| Review staff accounts and audit log | Monthly | Rio |
| Rotate access tokens | Every 90 days, or when someone leaves | Rio |
