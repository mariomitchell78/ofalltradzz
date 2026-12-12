-- Launch slice 8: a read-only checklist staff run on a project before it takes
-- real users. It changes nothing. Production setup itself waits for Rio.
create or replace function public.launch_preflight()
returns table (check_name text, ok boolean, detail text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  return query select 'testing kit off', not public.testing_enabled(),
    'testing.enabled must be false outside the test project';
  return query select 'no sample accounts', not exists (select 1 from public.test_sample_accounts),
    'sample providers (Nafeeza, Krit, Nami) exist only on the test project; never run seed.sql on production';
  return query select 'every table has RLS',
    not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity),
    'all public tables must have row level security';
  return query select 'scheduler installed', exists (select 1 from pg_extension where extname = 'pg_cron'),
    'pg_cron runs notify, purges and the rebook campaign (slice 2)';
  return query select 'staff exist', exists (select 1 from public.user_roles where role in ('admin', 'support')),
    'at least one admin, signed in with two-step verification';
  return query select 'pilot pricing setting', public.setting('plans.pilot_all_free') is not null,
    'plans.pilot_all_free is set on purpose (true for the pilot)';
end $$;
revoke execute on function public.launch_preflight() from public, anon;
grant execute on function public.launch_preflight() to authenticated;
