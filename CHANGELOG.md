# Changelog

## Unreleased

### Added (Phase 1 foundation)
- pnpm + Turborepo monorepo with Expo mobile, Next.js web and admin apps.
- Design tokens package with dark and light schemes and WCAG contrast tests.
- Supabase migrations: profiles, roles, client and provider profiles, platform settings, feature flags, append-only admin audit log, role claim hook.
- pgTAP permission suite (30 tests) and CI on PostgreSQL and the Supabase local stack.
- Email sign-up, sign-in, recovery and role selection on web and mobile; Apple and Google sign-in wired behind configuration flags.
- Admin app gated by session, MFA and staff role, with flags, settings and audit log views.
- CI check that fails on Supabase secret or service_role keys in client bundles.
