# ADR-003: Postgres row-level security is the authorization layer

- Status: Accepted (Phase 0 baseline)
- Decision: Clients talk to Postgres through Supabase with the user's JWT. Every table enables RLS and grants only needed columns. Roles live in `public.user_roles`; the `app_roles` JWT claim (custom access token hook) is a UX cache and is never trusted by policies. Privileged changes go through narrow `security definer` functions with `search_path = ''`.
- Testing: pgTAP tests in `supabase/tests` assert an allow and a deny per role and run in CI on plain PostgreSQL (with a Supabase stub) and on the Supabase local stack. A deliberately broken policy fails the suite.
- Note: helper is named `has_app_role` because pgTAP ships a `has_role` function.
