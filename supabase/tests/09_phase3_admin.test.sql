-- Staff tools for verification and reports, and the Phase 3 export (Phase 3, slice 8).
begin;
select plan(16);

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
grant execute on all functions in schema tests to anon, authenticated;

create temp table ids (name text primary key, id uuid) on commit drop;
grant select, insert on ids to anon, authenticated;
insert into ids values
  ('pro',     tests.new_user('pro@example.test')),
  ('alice',   tests.new_user('alice@example.test')),
  ('admin',   tests.new_user('admin@example.test')),
  ('support', tests.new_user('support@example.test'));
insert into public.user_roles (user_id, role) values ((select id from ids where name = 'admin'), 'admin'), ((select id from ids where name = 'support'), 'support');

select tests.login((select id from ids where name = 'pro'));
select public.select_role('provider');
update public.provider_profiles set business_name = 'Pro Studio', is_public = true, timezone = 'UTC', min_notice_minutes = 0 where user_id = (select id from ids where name = 'pro');
insert into public.services (provider_id, name, duration_minutes) values ((select id from ids where name = 'pro'), 'Cut', 30);
select public.set_weekly_hours(jsonb_build_array(jsonb_build_object('weekday', extract(dow from now() + interval '1 day')::int, 'start', '09:00', 'end', '17:00')));

select tests.login((select id from ids where name = 'alice'));
select public.select_role('client');
select public.request_booking((select id from public.services limit 1), date_trunc('day', now()) + interval '1 day 9 hours');
insert into ids values ('conv', public.open_conversation((select id from ids where name = 'pro'), 'client'));
select public.send_message((select id from ids where name = 'conv'), 'hello');
select tests.login((select id from ids where name = 'pro'));
select public.send_message((select id from ids where name = 'conv'), 'buy followers at spam.example');
select tests.login((select id from ids where name = 'alice'));
select public.report_user((select id from ids where name = 'pro'), 'spam', 'link spam', (select id from ids where name = 'conv'),
  (select id from public.messages where body like 'buy%'));

select is((select jsonb_array_length(public.export_my_data() -> 'appointments')), 1, 'the export includes appointments');
select is((select public.export_my_data() -> 'messages_sent' -> 0 ->> 'body'), 'hello', 'the export includes messages you sent');
select is((select jsonb_array_length(public.export_my_data() -> 'reports_filed')), 1, 'the export includes reports you filed');

-- Non-staff are refused.
select throws_ok($$select * from public.admin_list_reports()$$, '42501', null, 'a client cannot list reports');
select tests.login((select id from ids where name = 'pro'));
select throws_ok($$select public.admin_set_verified((select id from ids where name = 'pro'), true, 'self')$$, '42501', null, 'a provider cannot verify themselves');
select throws_ok($$select * from public.admin_list_providers()$$, '42501', null, 'a provider cannot list providers');

-- Support moderates reports.
select tests.login((select id from ids where name = 'support'));
select is((select message_body from public.admin_list_reports()), 'buy followers at spam.example', 'staff see the reported message');
select is((select count(*)::int from public.messages), 0, 'staff still cannot read message threads');
select throws_ok($$select public.admin_resolve_report((select id from public.admin_list_reports() limit 1), 'actioned', '')$$, '22023', null, 'resolving needs a note');
select public.admin_resolve_report((select id from public.admin_list_reports() limit 1), 'actioned', 'Warned the provider');
select is((select count(*)::int from public.admin_list_reports()), 0, 'the open queue is empty after resolving');
select throws_ok($$select public.admin_set_verified((select id from ids where name = 'pro'), true, 'licence checked')$$, '42501', null, 'support cannot verify providers');

-- Admin verifies.
select tests.login((select id from ids where name = 'admin'));
select public.admin_set_verified((select id from ids where name = 'pro'), true, 'Licence checked in person');
select isnt((select verified_at from public.admin_list_providers() where user_id = (select id from ids where name = 'pro')), null, 'an admin verifies a provider');
select is((select count(*)::int from public.admin_audit_logs where action in ('provider.verify', 'report.actioned')), 2, 'both staff actions are in the audit log');

select tests.login((select id from ids where name = 'alice'));
select isnt((select verified_at from public.provider_profiles where user_id = (select id from ids where name = 'pro')), null, 'clients see the verified badge');

-- Account deletion with bookings, messages, history and reports in place.
reset role;
select lives_ok($$delete from auth.users where id = (select id from ids where name = 'alice')$$, 'a client with bookings and messages can delete their account');
select lives_ok($$delete from auth.users where id = (select id from ids where name = 'pro')$$, 'a provider with bookings, audit entries and reports can delete their account');

select * from finish();
rollback;
