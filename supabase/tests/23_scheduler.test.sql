-- Launch slice 2: scheduler secret and setup are not reachable from the apps.
begin;
select plan(9);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select on ids to anon, authenticated;
insert into ids values ('user', gen_random_uuid()), ('admin', gen_random_uuid());
insert into auth.users (id, email) select id, name || '@example.test' from ids;
insert into public.user_roles (user_id, role) select id, 'admin' from ids where name = 'admin';

select is(length((select value from private.job_settings where name = 'notify_secret')), 64, 'a long random scheduler secret is created');
select ok(public.notify_secret_ok((select value from private.job_settings where name = 'notify_secret')), 'the right secret passes');
select ok(not public.notify_secret_ok('nope'), 'a wrong secret fails');
select throws_ok($$select public.configure_scheduler('https://evil.example.com/functions/v1')$$, '22023', null, 'only a Supabase functions URL is accepted');

select tests.login((select id from ids where name = 'user'));
select throws_ok($$select public.notify_secret_ok('x')$$, '42501', null, 'apps cannot test secrets');
select throws_ok($$select public.configure_scheduler('https://abc.supabase.co/functions/v1')$$, '42501', null, 'apps cannot change the scheduler');
select throws_ok($$select value from private.job_settings$$, '42501', null, 'apps cannot read the secret');
select throws_ok($$select * from public.admin_scheduler_status()$$, '42501', null, 'job status is for staff');
select tests.login((select id from ids where name = 'admin'));
select lives_ok($$select * from public.admin_scheduler_status()$$, 'staff can see job status');

select * from finish();
rollback;
