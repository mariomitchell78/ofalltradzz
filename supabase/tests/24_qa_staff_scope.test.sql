-- QA staff (a support account that is itself synthetic) see and act on synthetic accounts only.
begin;
select plan(22);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.new_user(p_email text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, raw_user_meta_data) values (v, p_email, jsonb_build_object('display_name', split_part(p_email, '@', 1)));
  return v;
end $$;
create function tests.login(p_uid uuid, p_aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select on ids to anon, authenticated;
insert into ids select n, tests.new_user(n || '@example.test') from unnest(array['qaadmin', 'qapro', 'qaclient', 'support', 'realpro', 'realclient']) n;
create function tests.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
grant execute on function tests.id(text) to authenticated;
insert into public.qa_accounts (user_id) select id from ids where name like 'qa%';
insert into public.user_roles (user_id, role) values (tests.id('qaadmin'), 'support'), (tests.id('support'), 'support'),
  (tests.id('qapro'), 'provider'), (tests.id('realpro'), 'provider'), (tests.id('qaclient'), 'client'), (tests.id('realclient'), 'client');
insert into public.provider_profiles (user_id, business_name) values (tests.id('qapro'), 'QA Pro'), (tests.id('realpro'), 'Real Pro');
insert into public.feedback (user_id, note) values (tests.id('qaclient'), 'qa note'), (tests.id('realclient'), 'real note'), (null, 'orphan note');
insert into public.license_submissions (provider_id, state, license_type, license_number)
  values (tests.id('qapro'), 'NV', 'Cosmetology', 'QA-1'), (tests.id('realpro'), 'NV', 'Cosmetology', 'REAL-1');
insert into public.reports (reporter_id, reported_id, reason) values
  (tests.id('qaclient'), tests.id('qapro'), 'spam'), (tests.id('realclient'), tests.id('realpro'), 'spam'), (tests.id('realclient'), tests.id('qapro'), 'spam');

-- ---------- QA staff ----------
select tests.login(tests.id('qaadmin'), 'aal1');
select is(public.is_qa_staff(), false, 'QA staff without a second factor get nothing');
select throws_ok($$select * from public.admin_list_users(null)$$, '42501', null, 'and are refused the lists');
select tests.login(tests.id('qaadmin'));
select is(public.is_qa_staff(), true, 'QA staff with a second factor are QA staff');
select is(public.is_staff(), false, 'but never ordinary staff');
select is(public.has_app_role('support'), false, 'and do not hold the support role in policies');
select bag_eq($$select email from public.admin_list_users(null)$$, array['qaadmin@example.test', 'qapro@example.test', 'qaclient@example.test'], 'users: synthetic only');
select is_empty($$select * from public.admin_list_users('real')$$, 'users: searching for a real person finds nothing');
select bag_eq($$select business_name from public.admin_list_providers()$$, array['QA Pro'], 'providers: synthetic only');
select bag_eq($$select note from public.admin_list_feedback(null)$$, array['qa note'], 'feedback: synthetic only');
select bag_eq($$select license_number from public.admin_list_license_submissions(null)$$, array['QA-1'], 'licenses: synthetic only');
select is((select count(*)::int from public.admin_list_reports('all')), 1, 'reports: only when both people are synthetic');
select is((select count(*)::int from public.profiles), 1, 'profiles: only their own row');
select is((select count(*)::int from public.appointments), 0, 'appointments: none');
select throws_ok($$select public.admin_pilot_metrics(30)$$, '42501', null, 'metrics are refused');
select throws_ok(format($$select public.admin_suspend_user(%L, 'test')$$, tests.id('qaclient')), '42501', null, 'suspending is refused');
select throws_ok(format($$select public.admin_grant_role(%L, 'admin', 'test')$$, tests.id('qaadmin')), '42501', null, 'granting themselves a role is refused');

select set_config('role', 'postgres', true);
create temp table rep on commit drop as select id, reporter_id from public.reports where reported_id = tests.id('qapro');
grant select on rep to authenticated;
select tests.login(tests.id('qaadmin'));
select throws_ok(format($$select public.admin_resolve_report(%L, 'dismissed', 'test')$$, (select id from rep where reporter_id = tests.id('realclient'))), 'P0002', null, 'a real person''s report can''t be resolved');
select lives_ok(format($$select public.admin_resolve_report(%L, 'dismissed', 'test')$$, (select id from rep where reporter_id = tests.id('qaclient'))), 'a synthetic report can');

-- ---------- Everyone else is unchanged ----------
select tests.login(tests.id('support'));
select is(public.is_staff(), true, 'real support is still staff');
select ok((select count(*) from public.admin_list_users(null)) >= 6, 'real support still sees everyone');
select is((select count(*)::int from public.admin_list_feedback(null)), 3, 'including feedback from deleted accounts');
select tests.login(tests.id('qaclient'));
select throws_ok($$select * from public.admin_list_users(null)$$, '42501', null, 'a synthetic client is not staff');

select * from finish();
rollback;
