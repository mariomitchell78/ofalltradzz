# Browser QA environment

The real Expo app, built for the web and connected to the hosted Supabase **test** project, so a person or a browser agent can test it without a phone.

| | QA environment | Production |
| --- | --- | --- |
| App | https://ofalltradzz--qa.expo.app on Expo Hosting, on the Expo account's free plan | Doesn't exist yet |
| Database | Test project `krrspwqgaodqeewmivgr` | Will be a new, separate project ([runbook](phase-6/production-runbook.md)) |
| Data | Synthetic QA accounts. The Expo Go test build and the booking page use the same test project | None |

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

The admin account is for the separate admin dashboard (`apps/admin`), which isn't hosted anywhere yet. Staff lists cover everyone in the test project, not just QA accounts.

## Workflows

- `qa-web.yml` builds and deploys on every app change on `main`, and checks that the live site reports the right commit.
- `qa-accounts.yml` is run by hand. It creates the accounts or gives them new passwords, checks their permissions, and then uses the live site as a client and a provider. It prints the new passwords encrypted to `apps/mobile/e2e/qa/credentials-public-key.txt`; replace that file with your own public key to be able to read them.

## What a browser can't test

Push notifications, the live camera and QR scanning, Apple sign-in, and anything specific to iOS or Android.
