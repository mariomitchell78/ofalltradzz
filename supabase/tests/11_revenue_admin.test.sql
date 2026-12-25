-- Phase 5: plans and trials, push outbox, admin users and suspension, audited
-- settings, pilot metrics, referrals, the client value survey and export v4.
begin;
select plan(100);

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;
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
create function tests.anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

create temp table ids (name text primary key, id uuid) on commit drop;
grant select, insert on ids to anon, authenticated, service_role;
insert into ids values
  ('pro',   tests.new_user('pro@example.test')),
  ('pro2',  tests.new_user('pro2@example.test')),
  ('alice', tests.new_user('alice@example.test')),
  ('bob',   tests.new_user('bob@example.test')),
  ('admin', tests.new_user('admin@example.test'));
insert into public.user_roles (user_id, role) values ((select id from ids where name = 'admin'), 'admin');

select tests.login((select id from ids where name = 'pro'));
select public.select_role('provider');
update public.provider_profiles set business_name = 'Pro Studio', is_public = true, timezone = 'UTC', min_notice_minutes = 0 where user_id = (select id from ids where name = 'pro');
insert into public.services (provider_id, name, duration_minutes, price_cents) values ((select id from ids where name = 'pro'), 'Silk press', 60, 8500);
select public.set_weekly_hours(jsonb_build_array(jsonb_build_object('weekday', extract(dow from now() + interval '1 day')::int, 'start', '09:00', 'end', '17:00')));
select tests.login((select id from ids where name = 'pro2'));
select public.select_role('provider');
select tests.login((select id from ids where name = 'bob'));
select public.select_role('client');
select tests.login((select id from ids where name = 'alice'));
select public.select_role('client');

-- ---------- Plans and entitlements ----------
select tests.login((select id from ids where name = 'pro'));
select is(public.current_plan(), 'free', 'a new provider is on the free plan');
select ok(public.has_entitlement('rebook_messages'), 'during the pilot every feature is on');
reset role;
update public.platform_settings set value = 'false' where key = 'plans.pilot_all_free';
select tests.login((select id from ids where name = 'pro'));
select ok(not public.has_entitlement('rebook_messages'), 'with the pilot switch off, free lacks a Pro feature');
select ok(public.has_entitlement('booking'), 'free still includes booking');
select is((public.start_trial('pro')).source, 'trial', 'a provider starts a free trial with no card');
select is(public.current_plan(), 'pro', 'the trial gives Pro now');
select ok(public.has_entitlement('rebook_messages'), 'Pro features unlock during the trial');
select ok((select trial_used and ends_at > now() + interval '29 days' from public.my_plan()), 'my_plan shows the trial and when it ends');
select throws_like($$select public.start_trial('studio')$$, 'trial_used%', 'one free trial per person');
select throws_ok($$select public.plan_of((select id from ids where name = 'alice'))$$, '42501', null, 'nobody can look up another person''s plan');
select throws_ok($$insert into public.plan_grants (user_id, plan, source, ends_at) values (auth.uid(), 'studio', 'admin', now() + interval '1 year')$$, '42501', null, 'grants cannot be written directly');
select tests.login((select id from ids where name = 'alice'));
select throws_ok($$select public.start_trial('pro')$$, '42501', null, 'a client cannot start a provider trial');
select is((select count(*)::int from public.plan_grants), 0, 'a person sees only their own grants');
select throws_ok($$select public.admin_grant_plan((select id from ids where name = 'alice'), 'pro', 30, 'because')$$, '42501', null, 'only admins grant plans');
select tests.login((select id from ids where name = 'admin'));
select throws_ok($$select public.admin_grant_plan((select id from ids where name = 'pro2'), 'studio', 30, ' ')$$, '22023', null, 'a plan grant needs a reason');
select throws_ok($$select public.admin_grant_plan((select id from ids where name = 'pro2'), 'studio', 400, 'pilot partner')$$, '22023', null, 'a grant is at most 366 days');
select is((public.admin_grant_plan((select id from ids where name = 'pro2'), 'studio', 60, 'pilot partner')).plan, 'studio', 'an admin grants Studio with a reason');
select is((select reason from public.admin_audit_logs where action = 'plan.grant'), 'pilot partner', 'the grant is in the audit log');
reset role;
update public.platform_settings set value = 'true' where key = 'plans.pilot_all_free';

-- ---------- Push: tokens, prefs and the outbox ----------
select tests.login((select id from ids where name = 'pro'));
select throws_ok($$select public.register_push_token('not-a-token', 'ios')$$, '23514', null, 'only Expo push tokens are stored');
select lives_ok($$select public.register_push_token('ExponentPushToken[abcdefghij1234]', 'ios')$$, 'a provider registers a phone');
select tests.login((select id from ids where name = 'bob'));
select public.register_push_token('ExponentPushToken[abcdefghij1234]', 'android');
select tests.login((select id from ids where name = 'pro'));
select is((select count(*)::int from public.push_tokens), 0, 'a token moves to whoever signed in last on that phone');
select public.register_push_token('ExponentPushToken[prophone000001]', 'ios');

select tests.login((select id from ids where name = 'alice'));
insert into ids values ('appt', (public.request_booking((select id from public.services limit 1), date_trunc('day', now()) + interval '1 day 9 hours')).id);
select throws_ok($$select count(*) from public.notification_outbox$$, '42501', null, 'the outbox is not readable by apps');
reset role;
select is((select title from public.notification_outbox where user_id = (select id from ids where name = 'pro') and kind = 'booking'), 'New booking request', 'a booking request alerts the provider');
select ok((select body ~ '^alice, .* at 9:00 AM [A-Z]+$' from public.notification_outbox where user_id = (select id from ids where name = 'pro') and kind = 'booking'), 'the alert says who and when in the provider''s time zone, and never the service');

select tests.login((select id from ids where name = 'pro'));
select public.respond_booking((select id from ids where name = 'appt'), true);
reset role;
select is((select title from public.notification_outbox where user_id = (select id from ids where name = 'alice') order by id desc limit 1), 'Booking confirmed', 'confirming alerts the client');

select tests.login((select id from ids where name = 'alice'));
insert into ids values ('conv', public.open_conversation((select id from ids where name = 'pro'), 'client'));
select public.send_message((select id from ids where name = 'conv'), 'My allergy is to PPD, secret text');
select public.send_message((select id from ids where name = 'conv'), 'second message');
reset role;
select is((select count(*)::int from public.notification_outbox where user_id = (select id from ids where name = 'pro') and kind = 'messages'), 1, 'a burst of messages is one alert');
select is((select count(*)::int from public.notification_outbox where body ilike '%secret%' or title ilike '%secret%' or data::text ilike '%secret%'), 0, 'message text never goes into a notification');
select is((select title from public.notification_outbox where kind = 'messages'), 'New message from alice', 'the alert says only who wrote');

select tests.login((select id from ids where name = 'pro'));
insert into public.notification_prefs (user_id, messages) values (auth.uid(), false);
select tests.login((select id from ids where name = 'alice'));
reset role;
delete from public.notification_outbox where kind = 'messages';
select tests.login((select id from ids where name = 'alice'));
select public.send_message((select id from ids where name = 'conv'), 'third');
reset role;
select is((select count(*)::int from public.notification_outbox where kind = 'messages'), 0, 'turning message alerts off stops them');

select tests.login((select id from ids where name = 'pro'));
select throws_ok($$select * from public.claim_notifications(10)$$, '42501', null, 'apps cannot claim the outbox');
reset role;
create temp table nid on commit drop as select min(id) as id from public.notification_outbox;
grant select on nid to service_role;
set local role service_role;
select ok((select 'ExponentPushToken[prophone000001]' = any (tokens) from public.claim_notifications(100) where user_id = (select id from ids where name = 'pro') limit 1), 'the sender claims alerts with the person''s devices');
select public.finish_notification((select id from nid), null, array['ExponentPushToken[prophone000001]']);
reset role;
select ok((select sent_at is not null from public.notification_outbox where id = (select id from nid)), 'a sent alert is marked sent');
select is((select count(*)::int from public.push_tokens where token = 'ExponentPushToken[prophone000001]'), 0, 'a token Expo says is dead is removed');

-- ---------- Admin: users, settings, suspension ----------
select tests.login((select id from ids where name = 'alice'));
select throws_ok($$select * from public.admin_list_users()$$, '42501', null, 'clients cannot list users');
select tests.login((select id from ids where name = 'admin'));
select is((select email from public.admin_list_users('pro studio')), 'pro@example.test', 'staff find an account by business name');
select is((select plan from public.admin_list_users('pro2@')), 'studio', 'the list shows the plan');
select throws_ok($$select public.admin_set_setting('plans.trial_days', '"thirty"', 'typo test')$$, '22023', null, 'a setting keeps its type');
select throws_ok($$select public.admin_set_setting('plans.trial_days', '14', '')$$, '22023', null, 'changing a setting needs a reason');
select lives_ok($$select public.admin_set_setting('plans.trial_days', '14', 'shorter pilot trials')$$, 'an admin changes a setting');
select is((select reason from public.admin_audit_logs where target_id = 'plans.trial_days' order by id desc limit 1), 'shorter pilot trials', 'the reason is in the audit log');
select lives_ok($$select public.admin_set_flag('discover', true, 'pilot test')$$, 'an admin flips a flag with a reason');
select is((select reason from public.admin_audit_logs where target_id = 'discover' order by id desc limit 1), 'pilot test', 'the flag change is audited with its reason');

select throws_ok($$select public.admin_suspend_user((select id from ids where name = 'pro'), 'x')$$, '22023', null, 'a suspension needs a reason');
select lives_ok($$select public.admin_suspend_user((select id from ids where name = 'pro'), 'Spam reports confirmed')$$, 'an admin suspends an account');
select is((select status::text from public.appointments where id = (select id from ids where name = 'appt')), 'cancelled', 'their upcoming appointments are cancelled');
reset role;
select is((select count(*)::int from public.notification_outbox where title = 'Appointment cancelled' and body like '%was cancelled.'), 2, 'both sides hear about a support cancellation');
select ok(not (select is_public from public.provider_profiles where user_id = (select id from ids where name = 'pro')), 'their provider page is hidden');
select tests.login((select id from ids where name = 'pro'));
select is((select reason from public.my_suspension()), 'Spam reports confirmed', 'the person can see that they are suspended and why');
select throws_like($$update public.provider_profiles set is_public = true where user_id = auth.uid()$$, 'suspended:%', 'a suspended provider cannot go live again');
select throws_like($$select public.send_message((select id from ids where name = 'conv'), 'hi')$$, 'suspended:%', 'a suspended account cannot send messages');
select ok(public.export_my_data() is not null, 'a suspended person can still export their data');
select tests.login((select id from ids where name = 'admin'));
select throws_ok($$select public.admin_suspend_user(auth.uid(), 'oops test')$$, '22023', null, 'an admin cannot suspend themselves');
select lives_ok($$select public.admin_restore_user((select id from ids where name = 'pro'), 'Appeal accepted')$$, 'an admin restores the account');
select is((select count(*)::int from public.admin_audit_logs where action in ('user.suspend', 'user.restore')), 2, 'suspend and restore are audited');
select tests.login((select id from ids where name = 'pro'));
select lives_ok($$update public.provider_profiles set is_public = true where user_id = auth.uid()$$, 'after restore the provider can go live again');
select tests.login((select id from ids where name = 'admin'));
select is((select count(*)::int from public.record_entries), 0, 'staff still cannot read beauty records');

-- ---------- Pilot metrics ----------
select tests.login((select id from ids where name = 'alice'));
select throws_ok($$select public.track_event('app_open', '{"email":"alice@example.test"}')$$, '22023', null, 'events refuse unknown props');
select throws_ok($$select public.track_event('screen_view', '{"screen":"Alice Smith"}')$$, '22023', null, 'event values are short slugs, so names do not fit');
select throws_ok($$select public.track_event('made_up', '{}')$$, '23514', null, 'only known events are kept');
select lives_ok($$select public.track_event('screen_view', '{"screen":"record/allergies"}')$$, 'a known event is tracked');
select throws_ok($$select count(*) from public.analytics_events$$, '42501', null, 'nobody reads raw events');
select throws_ok($$select public.admin_pilot_metrics()$$, '42501', null, 'metrics are staff only');
reset role;
-- A completed visit last week with the record opened, and an older one that was rebooked.
insert into public.appointments (provider_id, client_id, client_name, service_name, starts_at, ends_at, blocked_until, status, created_by) values
  ((select id from ids where name = 'pro'), (select id from ids where name = 'alice'), 'alice', 'Silk press', now() - interval '7 days', now() - interval '7 days' + interval '1 hour', now() - interval '7 days' + interval '1 hour', 'completed', (select id from ids where name = 'alice')),
  ((select id from ids where name = 'pro'), (select id from ids where name = 'alice'), 'alice', 'Silk press', now() - interval '20 days', now() - interval '20 days' + interval '1 hour', now() - interval '20 days' + interval '1 hour', 'completed', (select id from ids where name = 'alice')),
  ((select id from ids where name = 'pro'), (select id from ids where name = 'bob'), 'bob', 'Silk press', now() - interval '25 days', now() - interval '25 days' + interval '1 hour', now() - interval '25 days' + interval '1 hour', 'completed', (select id from ids where name = 'bob'));
insert into public.access_logs (client_id, provider_id, action, created_at) values
  ((select id from ids where name = 'alice'), (select id from ids where name = 'pro'), 'view_record', now() - interval '7 days');
select tests.login((select id from ids where name = 'admin'));
select is((public.admin_pilot_metrics() ->> 'live_providers')::int, 1, 'live providers are counted');
select is((public.admin_pilot_metrics() ->> 'completed_visits')::int, 3, 'completed visits in the window');
select is((public.admin_pilot_metrics() ->> 'visits_with_record')::int, 1, 'visits where the record was opened');
select is((public.admin_pilot_metrics() ->> 'rebook_rate')::numeric, 0.5, 'rebook rate: alice came back, bob did not');
select ok((public.admin_pilot_metrics() ->> 'weekly_active_clients')::int >= 1, 'weekly active clients are counted');
select is((public.admin_pilot_metrics() -> 'events' ->> 'screen_view')::int, 1, 'event totals, never rows');
select tests.login((select id from ids where name = 'alice'));
update public.profiles set analytics_opt_out = true where id = auth.uid();
select public.track_event('app_open');
reset role;
select is((select count(*)::int from public.analytics_events where user_id = (select id from ids where name = 'alice')), 0, 'opting out deletes past events and stops new ones');

-- ---------- Referrals ----------
select tests.login((select id from ids where name = 'pro'));
insert into ids values ('code_owner', auth.uid());
select ok(public.my_referral_code() ~ '^[A-Z2-9]{8}$', 'a provider gets a referral code');
select is(public.my_referral_code(), public.my_referral_code(), 'the code stays the same');
select throws_like(format('select public.redeem_referral_code(%L)', public.my_referral_code()), 'self_referral%', 'you cannot use your own code');
create temp table code (c text) on commit drop;
grant select on code to authenticated;
insert into code select public.my_referral_code();
select tests.login((select id from ids where name = 'alice'));
select throws_ok($$select public.my_referral_code()$$, '42501', null, 'clients do not get provider referral codes');
select tests.login((select id from ids where name = 'pro2'));
select throws_like($$select public.redeem_referral_code('NOPE2345')$$, 'invalid_code%', 'an unknown code is refused');
select lives_ok($$select public.redeem_referral_code(lower((select c from code)))$$, 'a new provider enters a code (any case)');
select throws_like($$select public.redeem_referral_code((select c from code))$$, 'already_referred%', 'one code per account');
select is((select status from public.referrals), 'pending', 'nothing is rewarded until they go live');
update public.provider_profiles set is_public = true, business_name = 'Two' where user_id = auth.uid();
select is((select status from public.referrals), 'rewarded', 'going live rewards the referral');
select is((select count(*)::int from public.plan_grants where source = 'referral'), 1, 'the new provider gets Pro days');
select tests.login((select id from ids where name = 'pro'));
select is((select joined from public.my_referrals()), 1, 'the referrer sees one join');
select is((select days_earned from public.my_referrals()), 30, 'the referrer earns the reward days');
select ok((select ends_at from public.plan_grants where source = 'referral') >= (select ends_at from public.plan_grants where source = 'trial'), 'reward days start after the current trial ends');
select is((select count(*)::int from public.referrals where referred_id = (select id from ids where name = 'pro2')), 1, 'the referrer can see the referral row');
reset role;
-- The cap: a referrer already at the yearly limit gets nothing more.
update public.platform_settings set value = '1' where key = 'referrals.max_rewards_per_year';
insert into ids values ('pro3', tests.new_user('pro3@example.test'));
select tests.login((select id from ids where name = 'pro3'));
select public.select_role('provider');
select public.redeem_referral_code((select c from code));
update public.provider_profiles set is_public = true, business_name = 'Three' where user_id = auth.uid();
select is((select status from public.referrals where referred_id = auth.uid()), 'capped', 'over the yearly cap the referrer gets no more days');
select is((select count(*)::int from public.plan_grants where source = 'referral'), 1, 'the new provider still gets their days');

-- ---------- Survey ----------
select tests.login((select id from ids where name = 'bob'));
select throws_ok($$select public.submit_survey('client_value_v1', '{"useful": 9, "would_miss": "very", "would_pay": "yes"}')$$, '22023', null, 'answers are checked');
select throws_ok($$select public.submit_survey('client_value_v1', '{"useful": 4, "would_miss": "very", "would_pay": "yes", "email": "x"}')$$, '22023', null, 'unknown answers are refused');
select lives_ok($$select public.submit_survey('client_value_v1', '{"useful": 4, "would_miss": "very", "would_pay": "maybe", "comment": "Love seeing my allergies saved"}')$$, 'a client answers the survey');
select lives_ok($$select public.submit_survey('client_value_v1', '{"useful": 5, "would_miss": "very", "would_pay": "yes"}')$$, 'answering again replaces the answer');
select is((select count(*)::int from public.survey_responses), 1, 'one answer per person');
select throws_ok($$select public.admin_survey_summary()$$, '42501', null, 'the summary is staff only');
select tests.login((select id from ids where name = 'admin'));
select is((public.admin_survey_summary() ->> 'useful_avg')::numeric, 5.00, 'staff see the average');
select is((select count(*)::int from public.survey_responses), 0, 'staff never read individual answers');
select is((public.admin_referral_summary() ->> 'rewarded')::int, 1, 'staff see referral totals');

-- ---------- Export v4 ----------
select tests.login((select id from ids where name = 'pro'));
select ok((public.export_my_data() ->> 'version')::int >= 4, 'the export is version 4 or later');
select ok(jsonb_array_length(public.export_my_data() -> 'plan_grants') >= 2, 'the export includes trials and rewards');
select ok(public.export_my_data() ? 'appointments', 'the export still has everything from version 3');
select is(public.export_my_data() ->> 'referral_code', (select c from code), 'the export includes the referral code');
select throws_ok($$select public.export_my_data_v3()$$, '42501', null, 'the old export is internal');
select tests.login((select id from ids where name = 'bob'));
select is(jsonb_array_length(public.export_my_data() -> 'survey_responses'), 1, 'the export includes survey answers');

select * from finish();
rollback;
