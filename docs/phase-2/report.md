# Phase 2 report: the beauty record

Branch `feat/phase-2-record`, draft PR #3 (base `feat/phase-1-foundation`). Plan: https://claude.ai/artifact/W1VxrrhMXUQ7wo9u7hZuo2

## What was built (all 8 slices)

1. **Beauty record.** Nine sections, structured fields, versioned entries (history is insert-only), sensitivities flagged.
2. **QR sharing.** 10-character single-use codes valid for 5 minutes, stored as hashes. Grants are scoped by section, photos and duration, and can be revoked. Providers read only through RPCs that log every read.
3. **Privacy center.** Who can see your record, turning off access, the access history, export as PDF or JSON, and account deletion (Edge Function).
4. **Journey.** Dated entries with photos from four angles, a private storage bucket, EXIF stripped, a compare view.
5. **Visit notes.** Providers with a grant add structured notes. Corrections create versions, and the client can hide a note but not rewrite it.
6. **Import and invites.** Client CSV import on the phone, claim-your-record and bring-your-stylist invites.
7. **Home.** The prototype layout with real data: a completeness ring, the next visit and the latest note. Provider Today shows counts.
8. **Hardening.** A purge job for expired codes and invites, a fuller export, local visit reminders, 44-point tap targets, and web e2e tests in CI.

Every feature works in two modes: against Supabase (RLS and RPCs), and in demo mode, which keeps data on the phone so it runs in Expo Go with no accounts.

## Test results (actual runs, 2026-12-12)

| Check | Result |
|---|---|
| pgTAP (local Postgres with Supabase stub) | 145 of 145 pass, in 7 files |
| Deliberate breaks | record select policy set to `true`: 4 fail. Section scope removed: 2 fail. Revocation check removed: 1 fails |
| Unit tests | tokens 15, schemas 12, api 6, web 6: all pass |
| `turbo build typecheck lint test` | 17 of 17 tasks pass |
| `expo export` iOS, Android, web | succeeds |
| Client secret scan on bundles | clean (41 files) |
| Web e2e in Chromium (demo mode) | record 9 steps, share 12, journey 5, notes 7, invites 6: all pass, no console errors |

CI status for the final commit is on PR #3.

## Not verified
- **On a physical phone:** camera QR scanning, image picker, PDF export, the share sheet and notifications. The web e2e covers the flows but not native modules.
- **Against hosted Supabase:** the migrations have only run on local Postgres. The project is not linked yet.
- **The `delete-account` Edge Function:** written, not deployed or tested.
- **PDF export on web:** it opens the print dialog, which was not exercised.

## Open defects and limits
- CI typecheck runs without generated typed routes. Locally the routes are generated and typecheck passes.
- Demo data lives on one phone and is not shared between devices, so a client and a provider can't share across two phones in demo mode.
- Changes from the baseline (documented): share codes are 10 characters (50 bits, plus a 5-minute TTL and rate limiting) instead of 32-byte tokens, and sharing uses Postgres RPCs instead of Edge Functions.
- Invites are not emailed (no email provider yet). Codes go through the share sheet.
- Reminders are local notifications only, with no server push.
- Dates are typed as YYYY-MM-DD. There is no date picker yet.
- The light-mode warning color is still PROPOSED and needs approval.
- The products catalog is deferred to Phase 4.
- The purge job exists but isn't scheduled. That needs pg_cron or a scheduled function on the hosted project.

## Needed from Rio to go live on Supabase
1. Automatic branching OFF in the Supabase GitHub integration (preview branches are billed by the hour).
2. A GitHub secret `SUPABASE_ACCESS_TOKEN`.
3. The project URL (public, safe to send in chat).
4. Confirmation that the project is test-only.

## Files changed since Phase 1 (54 added, 18 modified)

- modified `.github/workflows/ci.yml`
- modified `.github/workflows/expo-preview.yml`
- modified `CHANGELOG.md`
- modified `apps/mobile/.gitignore`
- modified `apps/mobile/app.json`
- added `apps/mobile/e2e/README.md`
- added `apps/mobile/e2e/fixtures/clients.csv`
- added `apps/mobile/e2e/fixtures/photo.jpg`
- added `apps/mobile/e2e/invites.web.cjs`
- added `apps/mobile/e2e/journey.web.cjs`
- added `apps/mobile/e2e/notes.web.cjs`
- added `apps/mobile/e2e/record.web.cjs`
- added `apps/mobile/e2e/serve.cjs`
- added `apps/mobile/e2e/share.web.cjs`
- modified `apps/mobile/package.json`
- modified `apps/mobile/src/app/(client)/home.tsx`
- modified `apps/mobile/src/app/(client)/my-beauty.tsx`
- modified `apps/mobile/src/app/(client)/visits.tsx`
- added `apps/mobile/src/app/clients/import.tsx`
- added `apps/mobile/src/app/invite.tsx`
- added `apps/mobile/src/app/journey/compare.tsx`
- added `apps/mobile/src/app/journey/index.tsx`
- added `apps/mobile/src/app/journey/new.tsx`
- added `apps/mobile/src/app/privacy.tsx`
- modified `apps/mobile/src/app/pro/clients.tsx`
- modified `apps/mobile/src/app/pro/today.tsx`
- added `apps/mobile/src/app/record/[section].tsx`
- added `apps/mobile/src/app/record/history/[id].tsx`
- added `apps/mobile/src/app/scan.tsx`
- added `apps/mobile/src/app/share.tsx`
- added `apps/mobile/src/app/shared/[grant].tsx`
- added `apps/mobile/src/app/shared/note.tsx`
- modified `apps/mobile/src/lib/auth.tsx`
- modified `apps/mobile/src/lib/backend.ts`
- added `apps/mobile/src/lib/demo-db.ts`
- added `apps/mobile/src/lib/invites.ts`
- added `apps/mobile/src/lib/journey.ts`
- added `apps/mobile/src/lib/privacy.ts`
- added `apps/mobile/src/lib/record.ts`
- added `apps/mobile/src/lib/reminders.ts`
- added `apps/mobile/src/lib/sharing.ts`
- added `apps/mobile/src/lib/use-invites.ts`
- added `apps/mobile/src/lib/use-journey.ts`
- added `apps/mobile/src/lib/use-record.ts`
- added `apps/mobile/src/lib/use-sharing.ts`
- added `apps/mobile/src/ui/journey.tsx`
- added `apps/mobile/src/ui/record.tsx`
- added `apps/mobile/src/ui/ring.tsx`
- added `apps/mobile/src/ui/visit-note.tsx`
- modified `packages/api/src/database.ts`
- added `packages/schemas/src/csv.test.ts`
- added `packages/schemas/src/csv.ts`
- modified `packages/schemas/src/index.ts`
- added `packages/schemas/src/record.test.ts`
- added `packages/schemas/src/record.ts`
- modified `pnpm-lock.yaml`
- modified `scripts/check-client-secrets.mjs`
- added `supabase/functions/delete-account/index.ts`
- modified `supabase/local/supabase_stub.sql`
- added `supabase/migrations/20261212000100_beauty_record.sql`
- added `supabase/migrations/20261212000200_sharing.sql`
- added `supabase/migrations/20261212000300_privacy_export.sql`
- added `supabase/migrations/20261212000400_journey.sql`
- added `supabase/migrations/20261212000500_visit_notes.sql`
- added `supabase/migrations/20261212000600_import_invites.sql`
- added `supabase/migrations/20261212000700_hardening.sql`
- added `supabase/tests/01_beauty_record.test.sql`
- added `supabase/tests/02_sharing.test.sql`
- added `supabase/tests/03_privacy_export.test.sql`
- added `supabase/tests/04_journey.test.sql`
- added `supabase/tests/05_visit_notes.test.sql`
- added `supabase/tests/06_import_invites.test.sql`
- added `docs/phase-2/report.md`
