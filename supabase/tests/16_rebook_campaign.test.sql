-- Phase 6 slice B: the automatic rebook campaign.
begin;
select plan(14);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.new_user(p_email text, p_name text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, raw_user_meta_data) values (v, p_email, jsonb_build_object('display_name', p_name));
  return v;
end $$;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.visit(p_provider uuid, p_client uuid, p_status public.appointment_status, p_days_ago int) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.appointments (provider_id, client_id, client_name, service_name, starts_at, ends_at, blocked_until, status)
  values (p_provider, p_client, 'Client', 'Retwist', now() - make_interval(days => p_days_ago), now() - make_interval(days => p_days_ago) + interval '2 hours',
          now() - make_interval(days => p_days_ago) + interval '2 hours', p_status)
  returning id into v;
  return v;
end $$;
grant execute on all functions in schema tests to anon, authenticated;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select, insert on ids to anon, authenticated;
insert into ids values ('pro', tests.new_user('pro@example.test', 'Nia')), ('ana', tests.new_user('ana@example.test', 'Ana')),
  ('ben', tests.new_user('ben@example.test', 'Ben')), ('admin', tests.new_user('admin@example.test', 'Admin')),
  ('support', tests.new_user('support@example.test', 'Support'));
insert into public.user_roles (user_id, role) select id, 'provider' from ids where name = 'pro';
insert into public.user_roles (user_id, role) select id, 'client' from ids where name in ('ana', 'ben');
insert into public.user_roles (user_id, role) values ((select id from ids where name = 'admin'), 'admin'), ((select id from ids where name = 'support'), 'support');
insert into public.provider_profiles (user_id, business_name, is_public) select id, 'Nia Studio', true from ids where name = 'pro';
insert into public.services (id, provider_id, name, duration_minutes) select '33333333-3333-4333-8333-333333333333', id, 'Retwist', 60 from ids where name = 'pro';
insert into ids values
  ('soon', tests.visit((select id from ids where name = 'pro'), (select id from ids where name = 'ana'), 'confirmed', -2)),
  ('past', tests.visit((select id from ids where name = 'pro'), (select id from ids where name = 'ana'), 'completed', 10));
update public.appointments set service_id = '33333333-3333-4333-8333-333333333333';

-- 'past' is Ana's completed visit 10 days ago with Nia.
insert into ids values ('old', tests.visit((select id from ids where name = 'pro'), (select id from ids where name = 'ben'), 'completed', 400));

select tests.login((select id from ids where name = 'pro'));
select is(public.run_my_rebook_campaign(), 0, 'nothing is sent while the campaign is off');
select lives_ok($$insert into public.rebook_campaigns (provider_id, enabled, weeks, message) values (auth.uid(), true, 1, 'Hi {name}, time for your next {service}?')$$, 'a provider turns the campaign on');
-- 'soon' is an upcoming confirmed visit for Ana, so she is already booked.
select is(public.run_my_rebook_campaign(), 0, 'a client who already has a visit booked is skipped');
reset role;
update public.appointments set status = 'cancelled' where id = (select id from ids where name = 'soon');
select tests.login((select id from ids where name = 'pro'));
select is(public.run_my_rebook_campaign(), 1, 'a client due for a rebook gets one message');
select is(public.run_my_rebook_campaign(), 0, 'only once per visit');
select is((select body from public.messages order by created_at desc limit 1), 'Hi Ana, time for your next retwist?', 'the message is personal');
select is((select count(*)::int from public.rebook_campaign_sends where client_id = (select id from ids where name = 'ben')), 0, 'very old visits are not dug up');
select is((select sent from public.my_rebook_campaign_stats()), 1, 'the provider sees how many were sent');
select is((select booked from public.my_rebook_campaign_stats()), 0, 'and none booked yet');
reset role;
insert into public.appointments (provider_id, client_id, client_name, service_name, starts_at, ends_at, blocked_until, status)
  select (select id from ids where name = 'pro'), (select id from ids where name = 'ana'), 'Ana', 'Retwist', now() + interval '5 days', now() + interval '5 days 1 hour', now() + interval '5 days 1 hour', 'confirmed';
select tests.login((select id from ids where name = 'pro'));
select is((select booked from public.my_rebook_campaign_stats()), 1, 'a booking after the message counts as booked from it');

select tests.login((select id from ids where name = 'ana'));
select throws_ok($$select public.run_rebook_campaigns()$$, '42501', null, 'clients cannot run everyone''s campaigns');
select is(public.run_my_rebook_campaign(), 0, 'a client running their own does nothing');
select is((select count(*)::int from public.rebook_campaigns), 0, 'clients cannot see providers'' campaigns');
select tests.login((select id from ids where name = 'pro'));
select ok(public.export_my_data() ? 'rebook_campaign', 'the export (version 9) includes the campaign');

select * from finish();
rollback;
