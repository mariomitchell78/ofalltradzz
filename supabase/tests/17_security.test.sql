-- Phase 6 launch slice 1: security coverage.
-- Proves: staff powers need an MFA (aal2) session, every public table has RLS,
-- tables with no policies are closed to API roles, definer functions pin
-- search_path, anon can call only the intended functions, booking request limits.
begin;
select plan(20);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.new_user(p_email text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, raw_user_meta_data) values (v, p_email, jsonb_build_object('display_name', split_part(p_email, '@', 1)));
  return v;
end $$;
create function tests.login_aal(p_uid uuid, p_aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.as_owner() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select on ids to anon, authenticated;
insert into ids values
  ('admin',   tests.new_user('admin@example.test')),
  ('support', tests.new_user('support@example.test')),
  ('pro',     tests.new_user('pro@example.test')),
  ('client',  tests.new_user('client@example.test'));
insert into public.user_roles (user_id, role) select id, 'admin' from ids where name = 'admin';
insert into public.user_roles (user_id, role) select id, 'support' from ids where name = 'support';
insert into public.user_roles (user_id, role) select id, 'provider' from ids where name = 'pro';
insert into public.user_roles (user_id, role) select id, 'client' from ids where name = 'client';
insert into public.provider_profiles (user_id, business_name) select id, 'Pro' from ids where name = 'pro';
insert into public.admin_audit_logs (action, reason) values ('test.probe', 'security test');

-- ---------- Structure ----------
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  0, 'every public table has RLS enabled');
select is(
  (select array_agg(c.relname::text order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and not exists (select 1 from pg_policy p where p.polrelid = c.oid)),
  array['account_deletions', 'analytics_events', 'client_errors', 'notification_outbox', 'push_receipts', 'qa_accounts', 'share_redeem_attempts', 'test_seed_rows'],
  'only the known internal tables have no policies');
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and not exists (select 1 from pg_policy p where p.polrelid = c.oid)
      and (has_table_privilege('anon', c.oid, 'select,insert,update,delete')
        or has_table_privilege('authenticated', c.oid, 'select,insert,update,delete'))),
  0, 'tables without policies grant nothing to API roles');
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('v', 'm')
      and not coalesce('security_invoker=true' = any(c.reloptions), false)),
  0, 'every public view runs as the caller (security_invoker)');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  0, 'every security definer function pins search_path');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
  0, 'trigger functions cannot be called directly');
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege('anon', p.oid, 'execute')),
  array['bookable_slots', 'has_app_role', 'is_staff', 'normalize_share_code', 'provider_ratings', 'provider_reviews',
        'report_client_error', 'session_has_mfa', 'testing_enabled', 'valid_event_props', 'valid_formula_items', 'valid_tags', 'valid_timezone'],
  'signed-out callers can run only the intended public functions');

-- ---------- Staff need MFA ----------
select tests.login_aal((select id from ids where name = 'admin'), 'aal1');
select is(public.is_staff(), false, 'an admin without MFA is not treated as staff');
select is(public.has_app_role('admin'), false, 'an admin without MFA does not hold the admin role');
select throws_ok($$select public.admin_pilot_metrics(30)$$, '42501', null, 'staff functions refuse an admin without MFA');
select is((select count(*)::int from public.admin_audit_logs), 0, 'an admin without MFA cannot read the audit log');

select tests.login_aal((select id from ids where name = 'admin'), 'aal2');
select is(public.is_staff(), true, 'an admin with MFA is staff');
select lives_ok($$select public.admin_pilot_metrics(30)$$, 'staff functions work for an admin with MFA');
select ok((select count(*) from public.admin_audit_logs) > 0, 'an admin with MFA can read the audit log');

select tests.login_aal((select id from ids where name = 'support'), 'aal1');
select is(public.is_staff(), false, 'support without MFA is not staff');
select tests.login_aal((select id from ids where name = 'support'), 'aal2');
select is(public.is_staff(), true, 'support with MFA is staff');

select tests.login_aal((select id from ids where name = 'pro'), 'aal1');
select is(public.has_app_role('provider'), true, 'ordinary roles do not need MFA');

-- ---------- Booking request limits ----------
select tests.as_owner();
create function tests.req(p_hours int) returns void language sql as $$
  insert into public.appointments (provider_id, client_id, client_name, service_name, starts_at, ends_at, blocked_until, status, created_by)
  select p.id, c.id, 'Client', 'Retwist', now() + make_interval(hours => p_hours), now() + make_interval(hours => p_hours + 1),
         now() + make_interval(hours => p_hours + 1), 'pending', c.id
  from ids p, ids c where p.name = 'pro' and c.name = 'client';
$$;
select tests.req(24); select tests.req(48); select tests.req(72);
select throws_like($$select tests.req(96)$$, 'rate_limited%', 'a 4th waiting request with the same provider is refused');
insert into public.appointments (provider_id, client_id, client_name, service_name, starts_at, ends_at, blocked_until, status, created_by)
  select p.id, c.id, 'Client', 'Retwist', now() + interval '120 hours', now() + interval '121 hours', now() + interval '121 hours', 'pending', p.id
  from ids p, ids c where p.name = 'pro' and c.name = 'client';
select is((select count(*)::int from public.appointments where client_id = (select id from ids where name = 'client')), 4,
  'a provider booking their own client is not limited');
update public.appointments set status = 'cancelled' where created_by = (select id from ids where name = 'client');
select tests.req(150); select tests.req(170); select tests.req(190);
update public.appointments set status = 'cancelled' where created_by = (select id from ids where name = 'client');
select tests.req(210); select tests.req(230); select tests.req(250);
update public.appointments set status = 'cancelled' where created_by = (select id from ids where name = 'client');
select tests.req(270);
select throws_like($$select tests.req(290)$$, 'rate_limited%', 'more than 10 booking requests in a day are refused');

select * from finish();
rollback;
