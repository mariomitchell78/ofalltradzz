# Changelog

## Unreleased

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
