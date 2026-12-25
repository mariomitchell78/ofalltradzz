-- Round 2, Phase 1: shares end with their visit, arrival notes wait for confirmation, a
-- before-and-after pair stays private unless it is on the portfolio, and hours keep to the
-- business time zone across daylight-saving changes.
begin;
select plan(41);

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
create function tests.visit(p_provider uuid, p_client uuid, p_status public.appointment_status, p_days_ahead int) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.appointments (provider_id, client_id, client_name, service_name, starts_at, ends_at, blocked_until, status)
  values (p_provider, p_client, 'Client', 'Retwist', now() + make_interval(days => p_days_ahead), now() + make_interval(days => p_days_ahead) + interval '2 hours',
          now() + make_interval(days => p_days_ahead) + interval '2 hours', p_status)
  returning id into v;
  return v;
end $$;
grant execute on all functions in schema tests to anon, authenticated;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select, insert on ids to anon, authenticated;
insert into ids values ('pro', tests.new_user('pro@example.test')), ('ana', tests.new_user('ana@example.test')), ('ben', tests.new_user('ben@example.test'));
insert into public.user_roles (user_id, role) select id, 'provider' from ids where name = 'pro';
insert into public.provider_profiles (user_id, business_name, is_public, address_line, arrival_note, booking_window_days, min_notice_minutes)
  select id, 'Nia Studio', true, '12 Main St', 'Gate code 4412', 365, 0 from ids where name = 'pro';
create function tests.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create function tests.signed_out() returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '', true); perform set_config('role', 'anon', true); end $$;
grant execute on function tests.id(text), tests.signed_out() to anon, authenticated;
select tests.login(tests.id('ana'));
select public.select_role('client');
select public.save_record_entry('hair', '{"texture":"4C"}');
select tests.login(tests.id('ben'));
select public.select_role('client');
reset role;
insert into ids select v.n, tests.visit(tests.id('pro'), tests.id('ana'), v.s::public.appointment_status, v.d)
  from (values ('pending', 'pending', 3), ('confirmed', 'confirmed', 5), ('declined', 'declined', 7), ('cancelled', 'cancelled', 9), ('completed', 'completed', -10)) v(n, s, d);

-- ---------- Address and arrival note, by status ----------
select tests.login(tests.id('ana'));
select results_eq(format($$select address_line, arrival_note from public.appointment_details(%L)$$, tests.id(v.n)),
  case when v.n = 'confirmed' then $$values ('12 Main St'::text, 'Gate code 4412'::text)$$ else $$values (null::text, null::text)$$ end,
  'address and arrival note for a visit that is ' || v.n)
  from (values ('pending'), ('confirmed'), ('declined'), ('cancelled'), ('completed')) v(n);
reset role;
update public.appointments set status = 'cancelled' where id = tests.id('confirmed');
select tests.login(tests.id('ana'));
select is((select arrival_note from public.appointment_details(tests.id('confirmed'))), null, 'cancelling a confirmed visit hides the arrival note again');
select throws_ok($$select arrival_note from public.provider_profiles$$, '42501', null, 'and it cannot be read from the profile');
select tests.login(tests.id('ben'));
select throws_ok(format($$select * from public.appointment_details(%L)$$, tests.id('confirmed')), '42501', null, 'another client gets no details at all');
select is((select count(*)::int from public.appointment_people(array[tests.id('confirmed')])), 0, 'nor the names or time zone');

-- ---------- One open share per visit, and none on an ended visit ----------
select tests.login(tests.id('ana'));
select throws_ok(format($$select public.share_record_for_booking(%L, '{hair}')$$, tests.id('cancelled')), 'P0001', null, 'a cancelled visit cannot carry the record');
select throws_ok(format($$select public.share_record_for_booking(%L, '{hair}')$$, tests.id('declined')), 'P0001', null, 'nor a declined one');
insert into ids values ('grant', public.share_record_for_booking(tests.id('pending'), '{hair}'));
reset role;
select throws_ok(format($$insert into public.share_grants (client_id, provider_id, duration, appointment_id) values (%L, %L, 'visit', %L)$$, tests.id('ana'), tests.id('pro'), tests.id('pending')),
  '23505', null, 'the database refuses a second open share for one visit');
select tests.login(tests.id('ana'));
select is((select provider_timezone from public.appointment_people(array[tests.id('pending')])), 'America/Los_Angeles', 'the client gets the business time zone with the visit');

-- ---------- Before and after ----------
reset role;
insert into storage.buckets (id, name, public) values ('before-after', 'before-after', false) on conflict do nothing;
create function tests.files() returns int language sql stable as $$ select count(*)::int from storage.objects where bucket_id = 'before-after' $$;
grant execute on function tests.files() to anon, authenticated;
select is((select public from storage.buckets where id = 'before-after'), false, 'the before-and-after bucket is private');
select tests.login(tests.id('pro'));
insert into storage.objects (bucket_id, name) values ('before-after', auth.uid() || '/b.jpg'), ('before-after', auth.uid() || '/a.jpg'), ('before-after', auth.uid() || '/other.jpg');
insert into ids values ('ba', public.request_before_after(tests.id('ana'), auth.uid() || '/b.jpg', auth.uid() || '/a.jpg', null, tests.id('completed')));
select tests.signed_out();
select is(tests.files(), 0, 'before the client answers, the public can open no file');
select tests.login(tests.id('ben'));
select is(tests.files(), 0, 'nor can another client');
select tests.login(tests.id('ana'));
select is(tests.files(), 2, 'the client in the photos sees both');
select public.decide_before_after(tests.id('ba'), true);
select tests.signed_out();
select is(tests.files(), 0, 'approved but not on the portfolio is still private');
select tests.login(tests.id('pro'));
select throws_like($$insert into public.portfolio_items (provider_id, storage_path, before_path, request_id, consent_confirmed) values (auth.uid(), auth.uid() || '/other.jpg', auth.uid() || '/b.jpg', tests.id('ba'), true)$$,
  'not_approved%', 'a photo the client did not approve cannot be shown as approved');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('before-after', auth.uid() || '/a.jpg')$$, '42501', null, 'an approved photo cannot be swapped under the same name');
select throws_like($$select public.request_before_after(tests.id('ana'), auth.uid() || '/b.jpg', auth.uid() || '/other.jpg')$$, 'photo_already_used%', 'nor put to someone else for an OK');
select lives_ok($$insert into public.portfolio_items (provider_id, storage_path, before_path, request_id, consent_confirmed) values (auth.uid(), auth.uid() || '/a.jpg', auth.uid() || '/b.jpg', tests.id('ba'), true)$$, 'the approved pair goes on the portfolio');
select throws_ok($$insert into public.portfolio_items (provider_id, storage_path, consent_confirmed) values (auth.uid(), auth.uid() || '/other.jpg', true)$$, '23514', null, 'an ordinary portfolio photo still needs its own public file');
select tests.signed_out();
select is(tests.files(), 2, 'now the public can open those two files, and no others');
reset role;
update public.provider_profiles set is_public = false where user_id = tests.id('pro');
select tests.signed_out();
select is(tests.files(), 0, 'hiding the profile closes them');
reset role;
update public.provider_profiles set is_public = true where user_id = tests.id('pro');
select tests.login(tests.id('ana'));
select public.decide_before_after(tests.id('ba'), false);
select tests.signed_out();
select is(tests.files(), 0, 'withdrawing closes them at once');
select tests.login(tests.id('ben'));
select is(tests.files(), 0, 'for signed-in people too');
select tests.login(tests.id('pro'));
select throws_like($$insert into public.portfolio_items (provider_id, storage_path, before_path, request_id, consent_confirmed) values (auth.uid(), auth.uid() || '/a.jpg', auth.uid() || '/b.jpg', tests.id('ba'), true)$$,
  'not_approved%', 'and the provider cannot put a withdrawn pair back');
reset role;
select is((select count(*)::int from storage.objects where bucket_id = 'portfolio'), 0, 'nothing was ever copied to the public bucket');

-- ---------- Business hours and daylight saving ----------
insert into public.services (id, provider_id, name, duration_minutes) select '55555555-5555-4555-8555-555555555555', tests.id('pro'), 'Retwist', 60;
insert into public.availability_rules (provider_id, weekday, start_time, end_time) select tests.id('pro'), d, '09:00', '11:00' from generate_series(0, 6) d;
-- The next change in this zone that is inside the booking window, and the days around it.
create temp table dst as
  select d::date as day from generate_series(current_date + 2, current_date + 360, interval '1 day') d
   where extract(hour from (d + interval '12 hours') at time zone 'America/Los_Angeles' at time zone 'UTC')
      <> extract(hour from (d - interval '12 hours') at time zone 'America/Los_Angeles' at time zone 'UTC')
   order by d limit 2;
grant select on dst to anon, authenticated;
select is((select count(*)::int from dst), 2, 'a year has two clock changes');
select tests.login(tests.id('ben'));
create function pg_temp.first_slot(p_day date) returns text language sql as $$
  select to_char(starts_at at time zone 'America/Los_Angeles', 'YYYY-MM-DD HH24:MI') from public.bookable_slots('55555555-5555-4555-8555-555555555555', p_day, 1) order by 1 limit 1 $$;
select is(pg_temp.first_slot(day + o), to_char(day + o, 'YYYY-MM-DD') || ' 09:00', 'the first time stays 9:00 at the business, ' || o || ' days from a clock change')
  from dst, (values (-1), (0), (1)) v(o);
-- The app's own copy of this rule (packages/schemas/src/timezone.ts) is tested against these two.
select is('2027-03-14 02:30'::timestamp at time zone 'America/Los_Angeles', '2027-03-14T10:30Z'::timestamptz, 'a skipped time moves forward');
select is('2027-11-07 01:30'::timestamp at time zone 'America/Los_Angeles', '2027-11-07T09:30Z'::timestamptz, 'a repeated time is the second one');
-- A client moves a visit across the change; it lands on the time they picked, for the same length.
insert into ids select 'moved', (public.request_booking('55555555-5555-4555-8555-555555555555', (select min(starts_at) from public.bookable_slots('55555555-5555-4555-8555-555555555555', (select min(day) - 1 from dst), 1)))).id;
select lives_ok($$select public.reschedule_booking(tests.id('moved'), (select min(starts_at) from public.bookable_slots('55555555-5555-4555-8555-555555555555', (select min(day) + 1 from dst), 1)))$$, 'a visit moves across a clock change');
select is((select to_char(starts_at at time zone 'America/Los_Angeles', 'HH24:MI') || ' ' || (ends_at - starts_at)::text from public.appointments where id = tests.id('moved')), '09:00 01:00:00', 'to 9:00, still one hour');
select tests.login(tests.id('pro'));
select throws_ok($$update public.provider_profiles set timezone = 'Mars/Olympus' where user_id = auth.uid()$$, '23514', null, 'a time zone must be real');

select * from finish();
rollback;
