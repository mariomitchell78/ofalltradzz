-- Phase 6 launch slice 7: crash and error reports.
begin;
select plan(11);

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
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.login_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select on ids to anon, authenticated;
insert into ids values ('ann', tests.new_user('ann@example.test')), ('staff', tests.new_user('staff@example.test'));
insert into public.user_roles (user_id, role) select id, 'support' from ids where name = 'staff';

select tests.login((select id from ids where name = 'ann'));
select lives_ok($$select public.report_client_error('render', 'Cannot read x of undefined for ann@example.com card 4111111111111111', 'at Home (home.tsx:12)', '/appointment/abc?token=secret', '0.1.0', 'ios', true)$$,
  'a signed-in user can report an error');
select throws_ok($$select * from public.client_errors$$, '42501', null, 'users cannot read error reports');
select ok((public.export_my_data() -> 'error_reports' -> 0 ->> 'message') like 'Cannot read%', 'a user''s own reports are in their export');
select is((public.export_my_data() ->> 'version')::int, 10, 'the export is version 10');
select throws_ok($$select * from public.admin_list_client_errors(7)$$, '42501', null, 'only staff list errors');
select public.report_client_error('js', 'x') from generate_series(1, 60);
reset role;
select is((select count(*)::int from public.client_errors where user_id = (select id from ids where name = 'ann')), 50, 'one person can send at most 50 reports a day');
select is((select message from public.client_errors where kind = 'render'), 'Cannot read x of undefined for [email] card [number]', 'emails and long numbers are masked');
select is((select screen from public.client_errors where kind = 'render'), '/appointment/abc', 'query strings are dropped from the screen path');

select tests.login_anon();
select lives_ok($$select public.report_client_error('js', 'Crash on sign in', null, '/sign-in', '0.1.0', 'android')$$, 'signed-out crashes can be reported');
reset role;

select tests.login((select id from ids where name = 'staff'));
select is((select reports from public.admin_list_client_errors(7) where message = 'x'), 49, 'staff see errors grouped by message (49 after the first report, under the cap)');
select is((select people from public.admin_list_client_errors(7) where message = 'Crash on sign in'), 0, 'signed-out reports count no people');

select * from finish();
rollback;
