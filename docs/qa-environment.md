# Browser QA environment

The real Expo app, built for the web and connected to the hosted Supabase **test** project, so a person or a browser agent can test it without a phone.

| | QA environment | Production |
| --- | --- | --- |
| App | https://ofalltradzz--qa.expo.app on Expo Hosting, on the Expo account's free plan | Doesn't exist yet |
| Database | Test project `krrspwqgaodqeewmivgr` | Will be a new, separate project ([runbook](phase-6/production-runbook.md)) |
| Data | Synthetic QA accounts. The Expo Go test build and the booking page use the same test project | None |

## One address per account

A browser keeps one sign-in per web address, so each standing account has its own address. All four can stay signed in side by side in ordinary tabs. Every address serves the same build.

| Account | Address |
| --- | --- |
| `qa-client-1` | https://ofalltradzz--qa-client-1.expo.app |
| `qa-client-2` | https://ofalltradzz--qa-client-2.expo.app |
| `qa-provider-1` | https://ofalltradzz--qa-provider-1.expo.app |
| `qa-provider-2` | https://ofalltradzz--qa-provider-2.expo.app |

The addresses don't sign anyone in and aren't locked to an account; each tester signs in once at each.

## Which commit is live

The sign-in page and the account card show `Version 0.1.0 · qa · <commit>`. `/qa-build.json` on the site has the full commit and build time.

## What is turned off

- **Demo mode.** The build fails if it isn't connected to the test project, and the app refuses to start without a connection instead of falling back.
- **The testing kit.** The test tour, sample data buttons and test bar are hidden, and the sample providers that answer by themselves are left out of Discover. They still exist in the test project for the Expo Go build.

The switch is `EXPO_PUBLIC_APP_ENV=qa` (`apps/mobile/src/lib/build-info.ts`). Other builds are unchanged.

## Accounts

Two clients, two providers and one restricted admin, all on `@ofalltradzz.invalid`, an address that can't receive mail. Passwords are never in this repo.

| Account | Notes |
| --- | --- |
| `qa-client-1`, `qa-client-2` | Each has a filled-in beauty record |
| `qa-provider-1` (QA Loc Studio) | Approves each booking by hand |
| `qa-provider-2` (QA Color Bar) | Books instantly |
| `qa-admin` | `support` role only, and only after a second factor. It can read staff lists and handle reports, reviews and feedback. It can't suspend people, change settings or verify providers |

## QA admin dashboard

`apps/admin` can be hosted for QA by `qa-admin.yml`, on Netlify's free plan. The workflow does nothing until the repository has a `NETLIFY_AUTH_TOKEN` secret.

The limit on the QA admin is in the database (`20261225000200_qa_staff_scope.sql`), not only in the dashboard. Accounts listed in `qa_accounts` can't hold the admin or support role for the rest of the platform. After the second factor they get a narrower staff view: people, providers, reports, reviews, license submissions and feedback, for listed synthetic accounts only. Settings, flags, metrics, the audit log and crash reports are refused.

### Who can do what

| | QA support | Support | Admin |
| --- | --- | --- | --- |
| People, providers, license requests: view | Synthetic only | Yes | Yes |
| Reports, reviews, feedback: view and handle | Synthetic only | Yes | Yes |
| Metrics, app errors, launch checks, flags and settings: view | No | Yes | Yes |
| Verify a provider, decide a license request | No | No | Yes |
| Suspend, restore, give free days | No | No | Yes |
| Change flags and settings, read the audit log | No | No | Yes |

The database enforces this (`supabase/tests/28_staff_permissions.test.sql` calls every staff function as every role). The dashboard leaves out what a role can't use, from `apps/admin/src/lib/permissions.ts`, and refuses its pages and form submissions as well. A new page or `admin_*` function has to be added to both lists, or it is refused or fails the test.

### Disposable test data

Run `qa-accounts.yml` with **admin test data** for a fresh set of reports, feedback, reviews and license requests between `qa-seed-*` accounts. Running it again replaces the set, so testers can hide, resolve and mark everything. Those accounts can't sign in and their provider pages aren't public, so people testing the app don't see them. License requests can be viewed by the QA admin and decided only by an admin.

## Workflows

- `qa-web.yml` builds and deploys on every app change on `main`, checks that every address reports the right commit, and then runs the live tests against it.
- `live-e2e.yml` runs the [live tests](../apps/mobile/e2e/live/README.md) against the test project on pull requests, with throwaway accounts that are deleted afterwards.
- `qa-admin.yml` builds and deploys the QA admin dashboard, then runs the live tests against it.
- `staff-roles.yml` tests the dashboard as an admin, support, QA support and a client, on a local Supabase stack.
- `qa-accounts.yml` is run by hand. **Admin test data** replaces the disposable staff dashboard data. **New passwords** creates the accounts, or gives them new passwords and keeps their data. It prints the new passwords encrypted to `apps/mobile/e2e/qa/credentials-public-key.txt`; replace that file with your own public key to be able to read them. Or give your own key as `public_key` when you run it. The task "disposable accounts" makes `qa-disposable-*` accounts for testing account deletion.

## What a browser can't test

Push notifications, the live camera and QR scanning, Apple sign-in, and anything specific to iOS or Android.
