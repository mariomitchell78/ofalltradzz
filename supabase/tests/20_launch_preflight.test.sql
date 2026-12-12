-- Phase 6 launch slice 8: the launch preflight checklist.
begin;
select plan(4);
create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.login(p_uid uuid, p_aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select on ids to authenticated;
insert into ids values ('admin', gen_random_uuid());
insert into auth.users (id, email) select id, 'admin@example.test' from ids;
insert into public.user_roles (user_id, role) select id, 'admin' from ids;

select tests.login((select id from ids), 'aal1');
select throws_ok($$select * from public.launch_preflight()$$, '42501', null, 'the preflight needs staff with MFA');
select tests.login((select id from ids), 'aal2');
select is((select ok from public.launch_preflight() where check_name = 'testing kit off'), true, 'a fresh project has the testing kit off');
select is((select ok from public.launch_preflight() where check_name = 'every table has RLS'), true, 'RLS is on everywhere');
reset role;
select public.test_enable_sample_mode();
select tests.login((select id from ids), 'aal2');
select is((select count(*)::int from public.launch_preflight() where not ok and check_name in ('testing kit off', 'no sample accounts')), 2,
  'turning on sample mode fails both testing checks');
select * from finish();
rollback;
