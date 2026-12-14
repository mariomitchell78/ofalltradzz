-- Phase 6 slice A: the testing kit (off by default, on only after the test seed)
-- and in-app feedback.
begin;
select plan(45);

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
grant execute on all functions in schema tests to anon, authenticated;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select, insert on ids to anon, authenticated;
insert into ids values ('mo', tests.new_user('mo@example.test')), ('admin', tests.new_user('admin@example.test'));
insert into public.user_roles (user_id, role) values ((select id from ids where name = 'admin'), 'admin');

-- ---------- Off by default ----------
select ok(not public.testing_enabled(), 'the testing kit is off unless the test seed turns it on');
select tests.login((select id from ids where name = 'mo'));
select throws_like($$select public.test_load_sample_data()$$, 'testing_off%', 'sample data refuses when the kit is off (production)');
select throws_like($$select public.test_sample_scan('ABCDEFGHJK')$$, 'testing_off%', 'sample scans refuse when the kit is off');
select throws_ok($$select public.test_enable_sample_mode()$$, '42501', null, 'apps cannot turn the kit on');
select throws_ok($$select public.test_act_as(auth.uid())$$, '42501', null, 'apps cannot act as someone else');

-- ---------- The test seed ----------
reset role;
select public.test_enable_sample_mode();
select public.test_enable_sample_mode();
select ok(public.testing_enabled(), 'the seed turns the kit on');
select is((select count(*)::int from public.provider_profiles where is_public and handle like 'sample-%'), 3, 'three live sample providers, and the seed can run twice');
select is((select count(*)::int from public.services s join public.test_sample_accounts t on t.user_id = s.provider_id), 9, 'each sample provider has three services');
select is((select count(*)::int from public.services s join public.test_sample_accounts t on t.user_id = s.provider_id where s.description is not null), 9, 'every sample service has a description');

-- ---------- One tap ----------
select tests.login((select id from ids where name = 'mo'));
select ok((public.test_load_sample_data() ->> 'ok')::boolean, 'one tap loads sample data');
select ok(public.has_app_role('client') and public.has_app_role('provider'), 'the tester gets both roles to switch between');
select is((select count(*)::int from public.record_entries where client_id = auth.uid() and kind = 'profile'), 3, 'a sample record: hair, locs and sensitivities');
select is((select count(*)::int from public.record_entries where client_id = auth.uid() and kind = 'note'), 1, 'a visit note from Nafeeza');
select is((select count(*)::int from public.journey_entries), 3, 'three journey entries');
select is((select count(*)::int from public.appointments where client_id = auth.uid() and status = 'completed'), 2, 'two past visits as a client');
select is((select status::text from public.appointments where client_id = auth.uid() and starts_at > now()), 'confirmed', 'the upcoming booking was confirmed by the sample provider');
select is((select count(*)::int from public.messages), 2, 'a message and the sample provider''s reply');
select ok(exists (select 1 from public.messages where body like 'Yes please, washed%' and sender_id = '5a000000-0000-4000-8000-000000000001'), 'the reply fits the question and comes from the sample provider');
select is((select count(*)::int from public.access_logs where client_id = auth.uid() and action = 'view_record'), 1, 'the access log shows the sample provider opened the record');
select is((select count(*)::int from public.provider_clients where provider_id = auth.uid()), 5, 'five sample clients on the provider side');
select is((select count(*)::int from public.appointments where provider_id = auth.uid() and starts_at > now()), 3, 'two bookings tomorrow and one request waiting');
select is((select count(*)::int from public.appointments where provider_id = auth.uid() and status = 'pending'), 1, 'one request to approve');

-- Loading again does not double up.
select public.test_load_sample_data();
select is((select count(*)::int from public.provider_clients where provider_id = auth.uid()), 5, 'loading again replaces the sample data instead of doubling it');
select is((select count(*)::int from public.journey_entries), 3, 'still three journey entries');

-- Messages to a sample provider get answers; to anyone else they don't.
select public.send_message((select id from public.conversations limit 1), 'Running 10 min late');
select ok(exists (select 1 from public.messages where body = 'No problem, thanks for the heads up.'), 'a sample provider answers a new message');
select is((select count(*)::int from public.messages), 4, 'one reply per message');

-- A sample provider scans my check-in code.
create temp table code (c text) on commit drop;
grant select, insert on code to authenticated;
insert into code select s.code from public.issue_share_code(array['hair']::public.record_section_key[], false, 'visit') s;
select is(public.test_sample_scan((select c from code), '5a000000-0000-4000-8000-000000000003'), 'Crown Studio (sample)', 'a sample provider scans my code');
select throws_ok($$select public.test_sample_scan('ZZZZZZZZZZ', (select id from ids where name = 'admin'))$$, '42501', null, 'only sample providers can be used to scan');

-- Reset
select lives_ok($$select public.test_reset_sample_data()$$, 'reset clears the sample data');
select is((select count(*)::int from public.provider_clients where provider_id = auth.uid()), 0, 'sample clients are gone');
select is((select count(*)::int from public.appointments where client_id = auth.uid() or provider_id = auth.uid()), 0, 'sample appointments are gone');
select is((select count(*)::int from public.record_entries where client_id = auth.uid()), 0, 'the sample record is gone');
select is((select count(*)::int from public.conversations), 0, 'the sample thread is gone');
select is((select count(*)::int from public.share_grants where client_id = auth.uid()), 0, 'sample shares are gone');

-- A real provider never gets automatic replies.
reset role;
insert into ids values ('realpro', tests.new_user('realpro@example.test'));
select tests.login((select id from ids where name = 'realpro'));
select public.select_role('provider');
update public.provider_profiles set business_name = 'Real', is_public = true, timezone = 'UTC', min_notice_minutes = 0 where user_id = auth.uid();
insert into public.services (provider_id, name, duration_minutes) values (auth.uid(), 'Cut', 60);
select public.set_weekly_hours(jsonb_build_array(jsonb_build_object('weekday', extract(dow from now() + interval '1 day')::int, 'start', '09:00', 'end', '17:00')));
select tests.login((select id from ids where name = 'mo'));
select is((public.request_booking((select id from public.services where name = 'Cut'), date_trunc('day', now()) + interval '1 day 9 hours')).status::text, 'pending', 'a booking with a real provider waits for them');
reset role;
select is((select status::text from public.appointments where service_name = 'Cut'), 'pending', 'and nothing confirms it automatically');

-- ---------- Feedback ----------
select tests.login((select id from ids where name = 'mo'));
select isnt(public.submit_feedback('The book button is hard to find', '/book', '0.1.0 (abc123)', 'ios'), null, 'anyone can report a problem');
select throws_ok($$select public.submit_feedback('   ')$$, '23514', null, 'a report needs words');
select is((select count(*)::int from public.feedback), 1, 'people see their own reports');
select throws_ok($$select * from public.admin_list_feedback()$$, '42501', null, 'only staff list reports');
select tests.login((select id from ids where name = 'admin'));
select is((select note from public.admin_list_feedback('new')), 'The book button is hard to find', 'staff see new reports');
select public.admin_set_feedback_status((select id from public.admin_list_feedback()), 'fixed');
select is((select count(*)::int from public.admin_list_feedback('fixed')), 1, 'staff mark a report fixed');
select tests.login((select id from ids where name = 'mo'));
select ok((public.export_my_data() ->> 'version')::int >= 5, 'the export is version 5 or later');
select is(jsonb_array_length(public.export_my_data() -> 'feedback'), 1, 'the export includes reports');

-- ---------- Turning it off ----------
reset role;
select public.test_disable_sample_mode();
select is((select count(*)::int from public.provider_profiles where is_public and handle like 'sample-%'), 0, 'turning the kit off hides the sample providers');

select * from finish();
rollback;
