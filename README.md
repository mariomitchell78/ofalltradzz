# OFALLTRADZZ

The beauty record that follows you. A client-owned beauty record for every trade: hair, barbering, nails, skin, lashes and makeup. Share it with the providers you choose, track your journey, and book in one place.

- **Clickable prototype:** https://mariomitchell78.github.io/ofalltradzz/ (served from `index.html` at the repo root)
- **Phase 0 baseline:** `docs/phase-0/` (on the docs branch until merged)
- **Try the app on your phone:** `docs/run-on-your-phone.md` (Expo Go, demo mode, no accounts)

## Monorepo

| Path | What |
| --- | --- |
| `apps/mobile` | Expo (SDK 58) app for clients and providers, Expo Router |
| `apps/web` | Next.js 16: marketing, auth, (later) booking pages and provider dashboard |
| `apps/admin` | Next.js 16 admin, separate deploy, MFA-gated |
| `packages/tokens` | Design tokens (dark and light), contrast tests, CSS variables |
| `packages/schemas` | Zod schemas shared by every app |
| `packages/api` | Typed Supabase client and role helpers |
| `supabase/` | SQL migrations (source of truth), pgTAP permission tests, local config |
| `docs/adr` | Architecture decision records |

## Getting started

Requires Node 22 and pnpm 10.

```bash
pnpm install
pnpm turbo run build typecheck lint test   # everything CI runs for the apps
pnpm db:test                               # RLS tests on a throwaway PostgreSQL (needs postgres + pgTAP)
```

Copy each app's `.env.example` to `.env.local` (web, admin) or `.env` (mobile). Only Supabase **publishable** keys go in apps; CI fails if a secret or `service_role` key appears in any client bundle.

To run against a full local Supabase stack (Docker required): `supabase start`, then `supabase test db`.

## Rules of the road

- Authorization lives in Postgres row-level security. Every table has RLS on and a deny test.
- Prices, fees and flags are rows in `platform_settings` and `feature_flags`, never constants.
- Feature branches, small commits, PRs with green CI. Production deploys need the CPO/CTO's approval.
