-- Permission tests for Phase 1 identity, roles, settings, flags and audit log.
-- Every allow has a matching deny. Runs in one transaction and rolls back.
begin;
select plan(30);

-- ---------- helpers (exist only inside this transaction) ----------
create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.new_user(p_email text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, raw_user_meta_data) values (v, p_email, jsonb_build_object('display_name', split_part(p_email, '@', 1)));
  return v;
end $$;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.login_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;

create temp table ids (name text primary key, id uuid) on commit drop;
grant select on ids to anon, authenticated;
insert into ids values
  ('alice', tests.new_user('alice@example.test')),
  ('bob',   tests.new_user('bob@example.test')),
  ('carol', tests.new_user('carol@example.test')),
  ('dave',  tests.new_user('dave@example.test'));
-- carol is an admin, granted directly as the database owner (bootstrap path).
insert into public.user_roles (user_id, role) select id, 'admin' from ids where name = 'carol';

-- ---------- structure ----------
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'every public table has RLS enabled');

select is((select count(*)::int from public.profiles where id in (select id from ids)), 4,
  'sign-up creates a profile for each auth user');

-- ---------- alice: client ----------
select tests.login((select id from ids where name = 'alice'));
select lives_ok($$ select public.select_role('client') $$, 'a user can choose the client role');
select throws_ok($$ select public.select_role('admin') $$, '42501', null, 'a user cannot self-select admin');
select throws_ok($$ select public.select_role('studio_owner') $$, '42501', null, 'a user cannot self-select studio_owner');
select is((select count(*)::int from public.profiles where id = (select id from ids where name = 'alice')), 1,
  'alice can read her own profile');
select is((select count(*)::int from public.profiles where id = (select id from ids where name = 'dave')), 0,
  'alice cannot read another user''s profile');
select is((select count(*)::int from public.user_roles where user_id <> (select id from ids where name = 'alice')), 0,
  'alice cannot read other users'' roles');
select throws_ok(
  $$ insert into public.user_roles (user_id, role) values ((select id from ids where name = 'alice'), 'admin') $$,
  '42501', null, 'alice cannot insert roles directly');
update public.profiles set display_name = 'hacked' where id = (select id from ids where name = 'dave');
select throws_ok($$ update public.profiles set id = gen_random_uuid() where id = auth.uid() $$, '42501', null,
  'alice cannot change her profile id (column not granted)');
select throws_ok(
  $$ select public.admin_grant_role((select id from ids where name = 'alice'), 'admin', 'please') $$,
  '42501', null, 'a non-admin cannot grant roles');
select is((select count(*)::int from public.admin_audit_logs), 0, 'a non-admin sees no audit log rows');
update public.platform_settings set value = '0' where key = 'fees.platform_take_rate';
select is((select count(*)::int from public.platform_settings where key = 'sharing.qr_token_ttl_seconds'), 0,
  'a non-admin cannot read private settings');
reset role;

select is((select display_name from public.profiles where id = (select id from ids where name = 'dave')), 'dave',
  'alice''s update of another profile changed nothing');
select is((select value from public.platform_settings where key = 'fees.platform_take_rate'), '0.015'::jsonb,
  'a non-admin''s settings update changed nothing');

-- ---------- dave: client, isolated from alice ----------
select tests.login((select id from ids where name = 'dave'));
select public.select_role('client');
select is((select count(*)::int from public.client_profiles), 1, 'a client sees only their own client profile');
reset role;

-- ---------- bob: provider ----------
select tests.login((select id from ids where name = 'bob'));
select lives_ok($$ select public.select_role('provider') $$, 'a user can choose the provider role');
select is((select count(*)::int from public.provider_profiles where user_id = auth.uid()), 1,
  'choosing provider creates a provider profile');
reset role;

select tests.login((select id from ids where name = 'alice'));
select is((select count(*)::int from public.provider_profiles where user_id = (select id from ids where name = 'bob')), 0,
  'a private provider profile is hidden from other users');
reset role;

select tests.login((select id from ids where name = 'bob'));
update public.provider_profiles set is_public = true, business_name = 'Bob Cuts' where user_id = auth.uid();
reset role;

select tests.login_anon();
select is((select count(*)::int from public.provider_profiles where business_name = 'Bob Cuts'), 1,
  'anyone can read a public provider profile');
select is((select display_name from public.profiles where id = (select id from ids where name = 'bob')), 'bob',
  'anyone can read a public provider''s display name');
select throws_ok($$ select * from public.client_profiles $$, '42501', null, 'anon cannot read client profiles');
select is((select count(*)::int from public.platform_settings where not is_public), 0,
  'anon sees only public settings');
reset role;

-- ---------- carol: admin ----------
select tests.login((select id from ids where name = 'carol'));
select lives_ok(
  $$ select public.admin_grant_role((select id from ids where name = 'alice'), 'support', 'pilot support rota') $$,
  'an admin can grant a role with a reason');
select throws_ok(
  $$ select public.admin_grant_role((select id from ids where name = 'dave'), 'support', '  ') $$,
  '22023', null, 'a role grant without a reason is refused');
select throws_ok(
  $$ select public.admin_revoke_role(auth.uid(), 'admin', 'oops') $$,
  '42501', null, 'an admin cannot revoke their own admin role');
update public.platform_settings set value = '0.02' where key = 'fees.platform_take_rate';
select is(
  (select count(*)::int from public.admin_audit_logs
    where actor_id = auth.uid() and target_id = 'fees.platform_take_rate' and action = 'update'),
  1, 'a settings change is audited with the admin as actor');
reset role;

-- ---------- audit log is append-only, even for the owner ----------
select throws_ok($$ update public.admin_audit_logs set reason = 'x' $$, '42501', null, 'audit rows cannot be updated');
select throws_ok($$ delete from public.admin_audit_logs $$, '42501', null, 'audit rows cannot be deleted');

-- ---------- access token hook ----------
select ok(
  (public.custom_access_token_hook(jsonb_build_object('user_id', (select id from ids where name = 'carol'), 'claims', '{}'::jsonb))
    -> 'claims' -> 'app_roles') ? 'admin',
  'the token hook adds roles to the JWT claims');

select * from finish();
rollback;
