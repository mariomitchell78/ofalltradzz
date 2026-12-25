-- Round 2, Phase 2: account deletion that finishes, notifications that arrive once, reminders that
-- follow the visit, and asking the client about a new time.
begin;
select no_plan();

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.new_user(p_name text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, raw_user_meta_data) values (v, p_name || '@example.test', jsonb_build_object('display_name', p_name));
  return v;
end $$;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select on ids to anon, authenticated;
create function tests.id(p text) returns uuid language sql as $$ select id from ids where name = p $$;
create function tests.login(p text) returns void language plpgsql as $$
declare v uuid := tests.id(p);
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.server() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into ids select n, tests.new_user(n) from unnest(array['ana', 'ben', 'pro', 'admin', 'admin2']) n;
insert into public.user_roles (user_id, role) values (tests.id('ana'), 'client'), (tests.id('ben'), 'client'), (tests.id('pro'), 'provider'), (tests.id('admin'), 'admin'), (tests.id('admin2'), 'admin');
insert into public.client_profiles (user_id) values (tests.id('ana')), (tests.id('ben')) on conflict do nothing;
insert into public.provider_profiles (user_id, business_name, timezone, is_public, instant_book) values (tests.id('pro'), 'Studio Pro', 'America/New_York', true, true);
insert into public.services (provider_id, name, duration_minutes) values (tests.id('pro'), 'Alopecia consultation', 60);

create function tests.visit(p_client text, p_at timestamptz, p_status public.appointment_status default 'confirmed') returns uuid language sql as $$
  insert into public.appointments (provider_id, client_id, client_name, service_id, service_name, starts_at, ends_at, blocked_until, status, client_note, created_by)
  select tests.id('pro'), tests.id(p_client), p_client, s.id, s.name, p_at, p_at + interval '1 hour', p_at + interval '1 hour', p_status, 'my scalp is sore', tests.id(p_client)
  from public.services s where s.provider_id = tests.id('pro') returning id
$$;
create function tests.last_alert(p text) returns public.notification_outbox language sql as $$
  select o from public.notification_outbox o where o.user_id = tests.id(p) order by o.id desc limit 1 $$;

-- ---------- Only the server can use the new functions ----------
select tests.login('ana');
select throws_ok(format('select public.%s', f), '42501', null, 'apps cannot call ' || split_part(f, '(', 1)) from unnest(array[
  format('prepare_account_deletion(%L)', tests.id('ben')), format('account_files(%L)', tests.id('ben')), format('finish_account_deletion(%L, 0)', tests.id('ben')),
  'files_to_erase()', 'claim_notifications(1)', 'finish_notification(1)', 'claim_receipts()', 'finish_receipts(''[]'')', 'purge_notifications()',
  'queue_visit_reminders()', format('enqueue_notification(%L, ''booking'', ''x'', ''y'')', tests.id('ben')), 'launch_preflight_v1()']) f;
select throws_ok('select * from public.account_deletions', '42501', null, 'apps cannot read the deletion log');
select throws_ok('select * from public.push_receipts', '42501', null, 'apps cannot read receipts');
select tests.server();

-- ---------- Alerts: who and when, never the service ----------
insert into ids values ('v1', tests.visit('ana', now() + interval '5 days', 'pending'));
select ok((tests.last_alert('pro')).body ~ '^ana, \w{3} \w{3} \d+ at \d+:\d\d [AP]M E[SD]T$', 'a request says who and when, with the zone');
select tests.login('pro');
select public.respond_booking(tests.id('v1'), true);
select public.reschedule_booking(tests.id('v1'), (select starts_at + interval '3 hours' from public.appointments where id = tests.id('v1')));
select tests.server();
select is((select count(*)::int from public.notification_outbox where title || body ilike '%alopecia%' or title || body ilike '%scalp%'), 0, 'no alert names the service or the note');

-- ---------- The provider moved it: ask the client ----------
select is((tests.last_alert('ana')).title, 'New time for your visit', 'the client hears about the new time');
select is((select count(*)::int from public.notification_outbox where user_id = tests.id('ana') and skipped is null), 1, 'one alert for two quick changes');
select ok((select moved_from is not null and status = 'confirmed' from public.appointments where id = tests.id('v1')), 'the visit is held, and waits for the client''s answer');
select tests.login('ben');
select throws_ok(format('select public.accept_new_time(%L, now())', tests.id('v1')), 'P0001', null, 'someone else cannot answer');
select tests.login('pro');
select throws_ok(format('select public.accept_new_time(%L, %L)', tests.id('v1'), (select starts_at from public.appointments where id = tests.id('v1'))), 'P0001', null, 'the provider cannot answer for the client');
select tests.login('ana');
select throws_ok(format('select public.accept_new_time(%L, %L)', tests.id('v1'), (select moved_from from public.appointments where id = tests.id('v1'))), 'P0001', null, 'the client cannot agree to a time that is no longer the time');
select lives_ok(format('select public.accept_new_time(%L, %L)', tests.id('v1'), (select starts_at from public.appointments where id = tests.id('v1'))), 'the client agrees');
select tests.server();
select is((select moved_from from public.appointments where id = tests.id('v1')), null, 'nothing is waiting any more');
select is((tests.last_alert('pro')).title, 'New time accepted', 'the provider hears');
select tests.login('pro');
select public.reschedule_booking(tests.id('v1'), (select starts_at + interval '1 day' from public.appointments where id = tests.id('v1')));
select public.reschedule_booking(tests.id('v1'), (select moved_from from public.appointments where id = tests.id('v1')));
select is((select moved_from from public.appointments where id = tests.id('v1')), null, 'moving it back to the agreed time asks nothing');
select tests.server();

-- ---------- Sent once ----------
delete from public.notification_outbox;
insert into public.push_tokens (token, user_id, platform) values ('ExponentPushToken[anaphone000001]', tests.id('ana'), 'ios');
select public.enqueue_notification(tests.id('ana'), 'waitlist', 'Hello', 'World');
create temp table n on commit drop as select * from public.claim_notifications(10);
select is((select count(*)::int from n), 1, 'the first run takes it');
select is((select count(*)::int from public.claim_notifications(10)), 0, 'a second run finds nothing while the first is sending');
select public.finish_notification((select id from n), 'http 503');
select is((select count(*)::int from public.claim_notifications(10)), 0, 'after a failure it waits');
select is((select next_attempt_at from public.notification_outbox), now() + interval '2 minutes', 'two minutes the first time');
update public.notification_outbox set next_attempt_at = now();
select is((select count(*)::int from public.claim_notifications(10)), 1, 'then it is tried again');
select public.finish_notification((select id from n), null, '{}', '[{"id":"t-1","token":"ExponentPushToken[anaphone000001]"}]');
select ok((select sent_at is not null from public.notification_outbox), 'and is sent');
update public.notification_outbox set next_attempt_at = now();
select is((select count(*)::int from public.claim_notifications(10)), 0, 'a sent alert is never taken again');
update public.notification_outbox set sent_at = null, attempts = 5;
select is((select count(*)::int from public.claim_notifications(10)), 0, 'five tries at most');
update public.notification_outbox set attempts = 0, expires_at = now();
select is((select count(*)::int from public.claim_notifications(10)), 0, 'an old alert is not sent late');

-- ---------- Receipts ----------
select is((select count(*)::int from public.claim_receipts()), 0, 'a receipt is not asked for at once');
update public.push_receipts set check_after = now();
select is((select array_agg(ticket_id) from public.claim_receipts()), array['t-1'], 'and is after 15 minutes');
update public.push_tokens set last_seen_at = now() + interval '1 minute';
insert into public.push_receipts (ticket_id, outbox_id, token) select 't-2', id, 'ExponentPushToken[anaphone000001]' from public.notification_outbox;
select public.finish_receipts('[{"id":"t-1","error":"DeviceNotRegistered"}]');
select is((select count(*)::int from public.push_tokens), 1, 'a phone that registered again since is kept');
select is((select last_error from public.notification_outbox), 'not delivered: DeviceNotRegistered', 'the failure is recorded');
update public.push_tokens set last_seen_at = now();
select public.finish_receipts('[{"id":"t-2","error":"DeviceNotRegistered"}]');
select is((select count(*)::int from public.push_tokens), 0, 'a phone without the app is forgotten');
select is((select count(*)::int from public.push_receipts), 0, 'answered receipts are removed');

-- ---------- Reminders ----------
-- now() is fixed in a test, so visits are placed around it.
delete from public.appointments;
delete from public.notification_outbox;
insert into ids values ('soon', tests.visit('ana', now() + interval '90 minutes'));
select is(public.queue_visit_reminders(), 0, 'someone who booked 90 minutes ahead gets no 2-hour reminder');
-- As if it had been booked a week ago.
create function tests.booked_earlier() returns void language sql as $$
  alter table public.appointment_status_history disable trigger appointment_status_history_append_only;
  update public.appointment_status_history set created_at = created_at - interval '7 days';
  alter table public.appointment_status_history enable trigger appointment_status_history_append_only;
$$;
select tests.booked_earlier();
delete from public.notification_outbox;
select is(public.queue_visit_reminders(), 1, 'a visit in 90 minutes gets a reminder');
select public.queue_visit_reminders();
select is((select count(*)::int from public.notification_outbox), 1, 'once, however often the job runs');
select ok((tests.last_alert('ana')).body ~ '^With Studio Pro at \d+:\d\d [AP]M E[SD]T$', 'it says who and when');
update public.appointments set starts_at = starts_at + interval '1 minute', ends_at = ends_at + interval '1 minute', blocked_until = blocked_until + interval '1 minute' where id = tests.id('soon');
select is((select count(*)::int from public.claim_notifications(10) where title = 'Your visit is soon'), 0, 'a moved visit does not send the old reminder');
select is((select skipped from public.notification_outbox where remind_for is not null), 'visit changed', 'and says why');
select tests.booked_earlier();
select public.queue_visit_reminders();
select is((select count(*)::int from public.notification_outbox where remind_for is not null and skipped is null), 1, 'the new time gets its own');
update public.appointments set status = 'cancelled', cancelled_by = tests.id('ana') where id = tests.id('soon');
select is((select count(*)::int from public.claim_notifications(10) where title = 'Your visit is soon'), 0, 'a cancelled visit sends none');

-- The evening before, 6 PM on the business clock. The zone is chosen so that it is 6 PM there now.
delete from public.appointments;
delete from public.notification_outbox;
update public.provider_profiles set timezone = (select name from pg_timezone_names
  where extract(hour from now() at time zone name) = 18 and name ~ '^Etc/GMT[+-]' order by name limit 1) where user_id = tests.id('pro');
select tests.visit('ana', (((now() at time zone p.timezone)::date + 1) + time '15:30') at time zone p.timezone) from public.provider_profiles p where p.user_id = tests.id('pro');
select tests.booked_earlier();
delete from public.notification_outbox;
select public.queue_visit_reminders();
select is((tests.last_alert('ana')).title, 'Your visit is tomorrow', 'at 6 PM the evening before, on the business clock');
select ok((tests.last_alert('ana')).body like 'With Studio Pro at 3:30 PM%', 'with the visit''s time there');
delete from public.appointments;
update public.provider_profiles set timezone = 'America/New_York' where user_id = tests.id('pro');

-- ---------- Files ----------
insert into public.conversations (client_id, provider_id) values (tests.id('ana'), tests.id('pro')), (tests.id('ben'), tests.id('pro'));
insert into public.before_after_requests (provider_id, client_id, before_path, after_path, status)
  select tests.id('pro'), tests.id(c), tests.id('pro') || '/' || c || s || '-1.jpg', tests.id('pro') || '/' || c || s || '-2.jpg', s
  from unnest(array['ana', 'ben']) c, unnest(array['approved', 'withdrawn', 'declined']) s;
insert into storage.objects (bucket_id, name) select 'before-after', unnest(array[before_path, after_path]) from public.before_after_requests;
insert into storage.objects (bucket_id, name) select 'message-photos', c.id || '/x.jpg' from public.conversations c;
insert into storage.objects (bucket_id, name) values
  ('progress-photos', tests.id('ana') || '/e/front.jpg'), ('progress-photos', tests.id('ana') || '/no-row.jpg'), ('progress-photos', tests.id('ben') || '/e/front.jpg'),
  ('licenses', tests.id('pro') || '/1.jpg'), ('portfolio', tests.id('pro') || '/new.jpg'), ('before-after', tests.id('pro') || '/being-sent.jpg');
select is((select count(*)::int from public.account_files(tests.id('ana'))), 9, 'a client''s files: photos (with or without a row), message photos, and the pairs of them');
select is((select count(*)::int from public.account_files(tests.id('ana')) where name like tests.id('ben') || '%' or name like '%ben%'), 0, 'and nobody else''s');
select is((select count(*)::int from public.account_files(tests.id('pro'))), 17, 'a provider''s files: license, portfolio, pairs and message photos');
select is((select count(*)::int from public.files_to_erase()), 8, 'pairs the client declined or withdrew are listed for removal');
select is((select array_agg(distinct reason) from public.files_to_erase()), array['client said no'], 'and nothing that is in use or just being sent');
update storage.objects set created_at = now() - interval '2 days';
select is((select array_agg(distinct reason order by reason) from public.files_to_erase()), array['client said no', 'never sent', 'not on a portfolio'], 'a day later, unused uploads too');

-- ---------- Deleting a client ----------
insert into ids values ('next', tests.visit('ana', now() + interval '4 days')), ('past', tests.visit('ana', now() - interval '9 days', 'completed')), ('bens', tests.visit('ben', now() + interval '6 days'));
insert into public.provider_clients (provider_id, display_name, email, private_note, source, client_id) values (tests.id('pro'), 'Ana A', 'ana@example.test', 'likes tea', 'booking', tests.id('ana'));
insert into public.provider_clients (provider_id, display_name, email, source, client_id) values (tests.id('pro'), 'Ben B', 'ben@example.test', 'import', tests.id('ben'));
insert into public.feedback (user_id, note) values (tests.id('ana'), 'it broke');
select tests.login('ana');
select public.share_record_for_booking(tests.id('next'), '{hair}');
select tests.server();
update public.notification_outbox set sent_at = now();
select lives_ok(format('select public.prepare_account_deletion(%L)', tests.id('ana')), 'a client''s deletion is prepared');
select is((select status::text from public.appointments where id = tests.id('next')), 'cancelled', 'the upcoming visit is cancelled, so the time is free');
select is((tests.last_alert('pro')).body like 'ana cancelled, %', true, 'the provider is told');
select is((select count(*)::int from public.share_grants where client_id = tests.id('ana') and revoked_at is null), 0, 'and has no access to the record');
select is((select count(*)::int from public.notification_outbox where user_id = tests.id('pro') and sent_at is not null and body ilike '%ana%'), 0, 'older alerts naming them are gone');
select is((select count(*)::int from public.appointments where client_name = 'ana' or (client_id = tests.id('ana') and client_note is not null)), 0, 'no visit keeps their name or note');
select is((select client_name || client_note from public.appointments where id = tests.id('bens')), 'benmy scalp is sore', 'another client''s visit is untouched');
select ok((select display_name = 'Deleted client' and email is null and private_note is null from public.provider_clients where client_id = tests.id('ana')), 'nor does the provider''s client list');
select lives_ok(format('select public.prepare_account_deletion(%L)', tests.id('ana')), 'it can run again after a failure');
select throws_ok(format('select public.finish_account_deletion(%L, 9)', tests.id('ana')), 'P0001', null, 'it is not finished while the account exists');
select lives_ok(format('delete from auth.users where id = %L', tests.id('ana')), 'the account is deleted');
select public.finish_account_deletion(tests.id('ana'), 9);
select ok((select user_id is null and visits_cancelled = 1 and files_removed = 9 and finished_at is not null from public.account_deletions), 'the log says what, not who');
select is((select count(*)::int from public.appointments where id = tests.id('past') and client_id is null), 1, 'the provider keeps the past visit');
select is((select count(*)::int from public.record_entries where client_id = tests.id('ana')) + (select count(*)::int from public.access_logs where client_id = tests.id('ana'))
  + (select count(*)::int from public.share_grants where client_id = tests.id('ana')) + (select count(*)::int from public.feedback where note = 'it broke'), 0, 'record, shares, access log and feedback are gone');
select is((select count(*)::int from public.files_to_erase() where reason in ('account deleted', 'conversation deleted')), 3, 'a file left behind is found by the hourly clean-up');

-- ---------- Deleting a provider ----------
select public.prepare_account_deletion(tests.id('pro'));
select ok((tests.last_alert('ben')).body like 'Studio Pro cancelled your visit, %', 'the client of an upcoming visit is told');
select lives_ok(format('delete from auth.users where id = %L', tests.id('pro')), 'the provider is deleted');
select ok((tests.last_alert('ben')).body like 'Studio Pro cancelled your visit, %' and (tests.last_alert('ben')).skipped is null, 'the alert is still there to send');

-- An imported contact is the provider's own record: only unlinked.
insert into ids values ('pro2', tests.new_user('pro2'));
insert into public.user_roles (user_id, role) values (tests.id('pro2'), 'provider');
insert into public.provider_profiles (user_id) values (tests.id('pro2'));
insert into public.provider_clients (provider_id, display_name, source, client_id) values (tests.id('pro2'), 'Ben B', 'import', tests.id('ben'));
select public.prepare_account_deletion(tests.id('ben'));
delete from auth.users where id = tests.id('ben');
select is((select display_name || coalesce(client_id::text, '') from public.provider_clients where provider_id = tests.id('pro2')), 'Ben B', 'an imported contact is kept, and no longer linked');

-- ---------- Staff ----------
select throws_ok(format('select public.prepare_account_deletion(%L)', tests.id('admin')), 'P0001', null, 'a staff account is not deleted from the app');
insert into public.user_roles (user_id, role, granted_by) values (tests.id('pro2'), 'client', tests.id('admin'));
insert into public.admin_audit_logs (actor_id, action) values (tests.id('admin'), 'test.act');
update public.feature_flags set updated_by = tests.id('admin');
delete from public.user_roles where user_id = tests.id('admin');
select lives_ok(format('delete from auth.users where id = %L', tests.id('admin')), 'a former staff member who granted roles can be deleted');
select is((select actor_id from public.admin_audit_logs where action = 'test.act'), tests.id('admin'), 'and the audit log is unchanged');

-- ---------- Launch checks ----------
select tests.login('admin2');
select is((select ok from public.launch_preflight() where check_name = 'removed photos erased'), false, 'Launch checks shows photos still waiting to be removed');
select is((select ok from public.launch_preflight() where check_name = 'account deletions finished'), true, 'and unfinished deletions');
select is((select count(*)::int from public.launch_preflight()), 10, 'all the earlier checks are still there');
select tests.server();

-- ---------- History stays append-only for everyone else ----------
select throws_ok('update public.appointment_status_history set note = null where note is not null or true', '42501', null, 'visit history cannot be cleared outside a deletion')
  where exists (select 1 from public.appointment_status_history where note is not null);
select throws_ok($$update public.appointment_status_history set status = 'completed'$$, '42501', null, 'or changed') where exists (select 1 from public.appointment_status_history);

select * from finish();
rollback;
