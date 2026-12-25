-- Disposable data for testing the staff dashboard: reports, feedback, reviews and license
-- requests between made-up people. TEST PROJECT ONLY (qa-accounts.yml, "admin test data").
--
-- Running it again deletes what is left of the last set, including anything testers did to it,
-- and makes a fresh one. It only ever touches the qa-seed-* accounts below. They can't sign in,
-- their provider pages are not public, and they are on the synthetic list, so the QA admin
-- sees them and clients and providers testing the app don't. Entries that staff actions wrote to
-- the audit log stay, because that log can't be changed.
do $seed$
declare
  r record;
  v_a uuid; v_b uuid; v_loc uuid; v_color uuid; v_nails uuid;
  v_conv uuid; v_msg uuid; v_appt uuid;
begin
  if not exists (select 1 from public.qa_accounts q join auth.users u on u.id = q.user_id where u.email = 'qa-admin@ofalltradzz.invalid') then
    raise exception 'This is not the QA test project: qa-admin is missing from qa_accounts';
  end if;

  -- One at a time, providers first: deleting both sides of a visit at once breaks its foreign keys.
  for r in select id from auth.users where email like 'qa-seed-%@ofalltradzz.invalid' order by email desc loop
    delete from public.feedback where user_id = r.id;
    delete from public.reports where reporter_id = r.id or reported_id = r.id;
    delete from auth.users where id = r.id;
  end loop;

  for r in select * from (values
    ('qa-seed-client-a', 'Seed Client A (QA)', 'client'), ('qa-seed-client-b', 'Seed Client B (QA)', 'client'),
    ('qa-seed-provider-color', 'Seed Color (QA)', 'provider'), ('qa-seed-provider-loc', 'Seed Loc (QA)', 'provider'),
    ('qa-seed-provider-nails', 'Seed Nails (QA)', 'provider')
  ) as t(handle, name, role) loop
    -- No password and no identity, so nobody can sign in as them.
    insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', r.handle || '@ofalltradzz.invalid', now(),
        '{}', jsonb_build_object('display_name', r.name), now(), now(), '', '', '', '')
      returning id into v_a;
    insert into public.qa_accounts (user_id) values (v_a);
    insert into public.user_roles (user_id, role) values (v_a, r.role::public.app_role) on conflict do nothing;
    if r.role = 'provider' then
      insert into public.provider_profiles (user_id, business_name, city, region, is_public)
        values (v_a, replace(r.name, ' (QA)', ' Studio (QA)'), 'Las Vegas', 'NV', false)
        on conflict (user_id) do update set business_name = excluded.business_name, city = excluded.city, region = excluded.region;
    end if;
  end loop;
  select id into v_a from auth.users where email = 'qa-seed-client-a@ofalltradzz.invalid';
  select id into v_b from auth.users where email = 'qa-seed-client-b@ofalltradzz.invalid';
  select id into v_loc from auth.users where email = 'qa-seed-provider-loc@ofalltradzz.invalid';
  select id into v_color from auth.users where email = 'qa-seed-provider-color@ofalltradzz.invalid';
  select id into v_nails from auth.users where email = 'qa-seed-provider-nails@ofalltradzz.invalid';

  -- ---------- Reports: four open, one of them about a message, and one of each outcome ----------
  insert into public.conversations (client_id, provider_id) values (v_a, v_loc) returning id into v_conv;
  insert into public.messages (conversation_id, sender_id, body) values (v_conv, v_loc, 'Pay me outside the app or lose your spot. (synthetic)') returning id into v_msg;
  insert into public.reports (reporter_id, reported_id, conversation_id, message_id, reason, details, status, resolution_note, handled_at, created_at) values
    (v_a, v_loc, v_conv, v_msg, 'harassment', 'Seed report 1: pressured me in a message.', 'open', null, null, now() - interval '3 days'),
    (v_b, v_loc, null, null, 'safety', 'Seed report 2: tools were not cleaned.', 'open', null, null, now() - interval '2 days'),
    (v_a, v_color, null, null, 'spam', 'Seed report 3: keeps sending promotions.', 'open', null, null, now() - interval '1 day'),
    (v_nails, v_b, null, null, 'other', 'Seed report 4: a provider reporting a client.', 'open', null, null, now() - interval '5 hours'),
    (v_b, v_color, null, null, 'inappropriate', 'Seed report 5: already handled.', 'actioned', 'Seed: warned the provider.', now() - interval '4 days', now() - interval '6 days'),
    (v_a, v_nails, null, null, 'spam', 'Seed report 6: already dismissed.', 'dismissed', 'Seed: not spam.', now() - interval '4 days', now() - interval '6 days');

  -- ---------- Feedback: three new, one seen, one fixed ----------
  insert into public.feedback (user_id, screen, note, app_version, platform, status, created_at) values
    (v_a, '/book', 'Seed feedback 1: the time list is slow to open.', 'seed', 'web', 'new', now() - interval '3 hours'),
    (v_b, '/share', 'Seed feedback 2: I could not find my share code.', 'seed', 'ios', 'new', now() - interval '1 day'),
    (v_loc, '/pro/calendar', E'Seed feedback 3: two lines,\nto check how a long note is shown.', 'seed', 'android', 'new', now() - interval '2 days'),
    (v_color, '/pro/services', 'Seed feedback 4: marked as seen.', 'seed', 'web', 'seen', now() - interval '4 days'),
    (v_a, '/home', 'Seed feedback 5: marked as fixed.', 'seed', 'web', 'fixed', now() - interval '5 days');

  -- ---------- Reviews: three shown, one hidden. Each needs a finished visit ----------
  for r in select * from (values
    (v_a, 'Seed Client A (QA)', v_loc, 5, 'Seed review 1: gentle and on time.', null, null),
    (v_b, 'Seed Client B (QA)', v_loc, 1, 'Seed review 2: breaks the rules, use it to test Hide.', null, null),
    (v_a, 'Seed Client A (QA)', v_color, 4, 'Seed review 3: with a reply.', 'Seed reply: thank you!', null),
    (v_b, 'Seed Client B (QA)', v_color, 2, 'Seed review 4: already hidden, use it to test Show.', null, 'Seed: private details')
  ) as t(client, client_name, provider, rating, body, reply, hidden_reason) loop
    insert into public.appointments (provider_id, client_id, client_name, service_name, starts_at, ends_at, blocked_until, status)
      select r.provider, r.client, r.client_name, 'Seed service', s, s + interval '1 hour', s + interval '1 hour', 'completed'
        from (select date_trunc('hour', now()) - interval '5 days' - r.rating * interval '1 day' as s) t
      returning id into v_appt;
    insert into public.reviews (appointment_id, provider_id, client_id, rating, body, reply, replied_at, hidden_at, hidden_reason)
      values (v_appt, r.provider, r.client, r.rating, r.body, r.reply, case when r.reply is not null then now() end,
              case when r.hidden_reason is not null then now() end, r.hidden_reason);
  end loop;

  -- ---------- License requests: two waiting, one approved, one rejected ----------
  insert into public.license_submissions (provider_id, state, license_type, license_number, insured, status, staff_note, reviewed_at, created_at) values
    (v_loc, 'NV', 'Cosmetology', 'SEED-0001', true, 'pending', null, null, now() - interval '2 days'),
    (v_color, 'NV', 'Hair design', 'SEED-0002', false, 'pending', null, null, now() - interval '1 day'),
    (v_nails, 'NV', 'Nail technology', 'SEED-0003', false, 'approved', 'Seed: number checked.', now() - interval '3 days', now() - interval '8 days'),
    (v_color, 'CA', 'Hair design', 'SEED-0004', false, 'rejected', 'Seed: number not found.', now() - interval '5 days', now() - interval '9 days');
  update public.provider_profiles set verified_at = now() - interval '3 days' where user_id = v_nails;

  -- The sample data above would otherwise queue alerts for these accounts.
  delete from public.notification_outbox where user_id in (v_a, v_b, v_loc, v_color, v_nails);
end $seed$;
