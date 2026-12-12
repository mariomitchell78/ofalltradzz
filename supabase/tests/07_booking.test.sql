-- Services, hours, open times and booking (Phase 3, slices 1 to 3).
begin;
select plan(34);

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
create function tests.login_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;

create temp table ids (name text primary key, id uuid) on commit drop;
grant select, insert, update on ids to anon, authenticated;
insert into ids values
  ('pro',    tests.new_user('pro@example.test')),
  ('pro2',   tests.new_user('pro2@example.test')),
  ('alice',  tests.new_user('alice@example.test')),
  ('bob',    tests.new_user('bob@example.test')),
  ('carol',  tests.new_user('carol@example.test'));
-- Tomorrow 10:00 UTC, the first open time once hours are set.
create temp table t (name text primary key, at timestamptz) on commit drop;
grant select, insert on t to anon, authenticated;
insert into t values ('slot', date_trunc('day', now()) + interval '1 day 10 hours');

-- ---------- Provider setup ----------
select tests.login((select id from ids where name = 'pro'));
select public.select_role('provider');
update public.provider_profiles set business_name = 'Pro Studio', is_public = true, timezone = 'UTC', min_notice_minutes = 0,
  specialties = '{hair,locs_braids}', cancellation_policy = 'Cancel 24 hours ahead.' where user_id = (select id from ids where name = 'pro');
select is((select business_name from public.provider_profiles where user_id = (select id from ids where name = 'pro')), 'Pro Studio', 'a provider edits their profile');
select throws_ok($$update public.provider_profiles set verified_at = now() where user_id = (select id from ids where name = 'pro')$$,
  '42501', null, 'a provider cannot mark themselves verified');
select throws_ok($$update public.provider_profiles set timezone = 'Mars/Olympus' where user_id = (select id from ids where name = 'pro')$$,
  '23514', null, 'an unknown time zone is rejected');

insert into public.services (provider_id, name, duration_minutes, buffer_minutes, price_cents, category)
values ((select id from ids where name = 'pro'), 'Silk press', 60, 15, 8500, 'hair');
insert into public.services (provider_id, name, duration_minutes, active)
values ((select id from ids where name = 'pro'), 'Hidden', 30, false);
select is((select count(*)::int from public.services), 2, 'the provider sees all their services');
select public.set_weekly_hours(jsonb_build_array(
  jsonb_build_object('weekday', extract(dow from (select at from t where name = 'slot'))::int, 'start', '10:00', 'end', '13:00')));
select is((select count(*)::int from public.availability_rules), 1, 'set_weekly_hours saves the week');
select throws_ok($$select public.set_weekly_hours('[{"weekday":1,"start":"12:00","end":"11:00"}]')$$, '23514', null, 'an hours block must end after it starts');
create temp table svc (name text primary key, id uuid) on commit drop;
grant select on svc to anon, authenticated;
insert into svc select 'press', id from public.services where name = 'Silk press';

-- Pro2 is not public.
select tests.login((select id from ids where name = 'pro2'));
select public.select_role('provider');
select throws_ok($$insert into public.services (provider_id, name, duration_minutes) values ((select id from ids where name = 'pro'), 'Fake', 30)$$,
  '42501', null, 'a provider cannot add services for someone else');

-- ---------- Public reads ----------
select tests.login_anon();
select is((select count(*)::int from public.services), 1, 'anyone sees active services of public providers only');
select throws_ok($$select count(*) from public.availability_rules$$, '42501', null, 'weekly hours are not public');
select is((select count(*)::int from public.bookable_slots((select id from svc), current_date, 3)), 9,
  '60-minute service with 15-minute buffer gives 9 starts in a 10:00 to 13:00 window');

-- ---------- Booking ----------
select tests.login((select id from ids where name = 'alice'));
select public.select_role('client');
select is((select status::text from public.request_booking((select id from svc), (select at from t where name = 'slot'), 'first visit')),
  'pending', 'a client request starts as pending');
select is((select count(*)::int from public.bookable_slots((select id from svc), current_date, 3)), 4,
  'the booked hour plus its buffer is no longer offered');

select tests.login((select id from ids where name = 'bob'));
select public.select_role('client');
select throws_like($$select public.request_booking((select id from svc), (select at from t where name = 'slot'))$$,
  'slot_taken%', 'a second client cannot book the same time');
select throws_like($$select public.request_booking((select id from svc), (select at from t where name = 'slot') + interval '30 minutes')$$,
  'slot_taken%', 'an overlapping time is refused too');
select throws_like($$select public.request_booking((select id from svc), (select at from t where name = 'slot') + interval '7 minutes')$$,
  'slot_taken%', 'a time off the 15-minute grid is refused');
select is((select count(*)::int from public.appointments), 0, 'bob cannot see alice''s appointment');
select throws_ok($$insert into public.appointments (provider_id, client_name, service_name, starts_at, ends_at, blocked_until, status)
  values ((select id from ids where name = 'pro'), 'x', 'x', now(), now() + interval '1 hour', now() + interval '1 hour', 'confirmed')$$,
  '42501', null, 'appointments cannot be written directly');

select tests.login((select id from ids where name = 'pro'));
select is((select count(*)::int from public.appointments), 1, 'the provider sees the request');
select is((select count(*)::int from public.provider_clients where source = 'booking'), 1, 'booking adds the client to the provider''s list');
select is((select status::text from public.respond_booking((select id from public.appointments limit 1), true)), 'confirmed', 'the provider approves');
select throws_ok($$select public.respond_booking((select id from public.appointments limit 1), true)$$, 'P0002', null, 'a request is answered only once');

-- Exclusion constraint is the last line of defence, even for the provider.
select throws_like($$select public.provider_book((select id from public.provider_clients limit 1), (select id from svc), (select at from t where name = 'slot') + interval '1 hour')$$,
  'slot_taken%', 'the buffer after an appointment blocks the provider too');
select is((select status::text from public.provider_book((select id from public.provider_clients limit 1), (select id from svc), (select at from t where name = 'slot') + interval '4 hours')),
  'confirmed', 'a provider books a client outside their posted hours');

select tests.login((select id from ids where name = 'pro2'));
select throws_ok($$select public.respond_booking((select id from ids where name = 'pro'), true)$$, 'P0002', null, 'another provider cannot answer it');
select is((select count(*)::int from public.appointments), 0, 'another provider sees nothing');

-- Instant booking.
select tests.login((select id from ids where name = 'pro'));
update public.provider_profiles set instant_book = true where user_id = (select id from ids where name = 'pro');
select tests.login((select id from ids where name = 'bob'));
select is((select status::text from public.request_booking((select id from svc), (select at from t where name = 'slot') + interval '105 minutes')),
  'confirmed', 'with instant booking a request is confirmed at once');

-- Reschedule and cancel.
select tests.login((select id from ids where name = 'alice'));
select throws_like($$select public.reschedule_booking((select id from public.appointments order by starts_at limit 1), (select at from t where name = 'slot') + interval '105 minutes')$$,
  'slot_taken%', 'a client cannot move onto a taken time');
select is((select starts_at from public.reschedule_booking((select id from public.appointments order by starts_at limit 1), (select at from t where name = 'slot') + interval '15 minutes')),
  (select at from t where name = 'slot') + interval '15 minutes', 'a client moves to an open time, overlapping only their own old time');
select is((select count(*)::int from public.appointment_status_history), 4, 'every change is kept in the history (3 for the request, 1 for the provider booking)');
select is((select status::text from public.cancel_booking((select id from public.appointments order by starts_at limit 1), 'sick')), 'cancelled', 'the client cancels');
select throws_ok($$select public.finish_booking((select id from public.appointments limit 1), 'completed')$$, 'P0002', null, 'a client cannot mark a visit completed');
select throws_ok($$delete from public.appointment_status_history$$, '42501', null, 'history cannot be deleted');

-- Blocking stops bookings.
select tests.login((select id from ids where name = 'pro'));
insert into public.user_blocks (blocker_id, blocked_id) values ((select id from ids where name = 'pro'), (select id from ids where name = 'carol'));
select tests.login((select id from ids where name = 'carol'));
select public.select_role('client');
select throws_ok($$select public.request_booking((select id from svc), (select at from t where name = 'slot'))$$, 'P0002', null, 'a blocked client cannot book');
select is((select count(*)::int from public.user_blocks), 0, 'the blocked person cannot see the block');

select * from finish();
rollback;
