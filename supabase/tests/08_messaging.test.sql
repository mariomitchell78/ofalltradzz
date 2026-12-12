-- Messaging, blocking and reports (Phase 3, slice 6).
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
  ('pro',   tests.new_user('pro@example.test')),
  ('alice', tests.new_user('alice@example.test')),
  ('bob',   tests.new_user('bob@example.test'));

-- Pro is public with a service; alice books, which connects them.
select tests.login((select id from ids where name = 'pro'));
select public.select_role('provider');
update public.provider_profiles set business_name = 'Pro Studio', is_public = true, timezone = 'UTC', min_notice_minutes = 0 where user_id = (select id from ids where name = 'pro');
insert into public.services (provider_id, name, duration_minutes) values ((select id from ids where name = 'pro'), 'Cut', 30);
select public.set_weekly_hours(jsonb_build_array(jsonb_build_object('weekday', extract(dow from now() + interval '1 day')::int, 'start', '09:00', 'end', '17:00')));

select tests.login((select id from ids where name = 'alice'));
select public.select_role('client');
select public.request_booking((select id from public.services limit 1), date_trunc('day', now()) + interval '1 day 9 hours');

select tests.login((select id from ids where name = 'bob'));
select public.select_role('client');
select throws_like($$select public.open_conversation((select id from ids where name = 'pro'), 'client')$$, 'not_connected%', 'a stranger cannot open a thread with a provider');

select tests.login((select id from ids where name = 'alice'));
insert into ids values ('conv', public.open_conversation((select id from ids where name = 'pro'), 'client'));
select isnt((select id from ids where name = 'conv'), null, 'a client with a booking opens a thread');
select is(public.open_conversation((select id from ids where name = 'pro'), 'client'), (select id from ids where name = 'conv'), 'opening again returns the same thread');
select is((select body from public.send_message((select id from ids where name = 'conv'), '  Hi! Can I bring my own products?  ')), 'Hi! Can I bring my own products?', 'a member sends a message, trimmed');
select throws_ok($$select public.send_message((select id from ids where name = 'conv'), '   ')$$, '23514', null, 'an empty message is refused');
select throws_ok($$insert into public.messages (conversation_id, sender_id, body) values ((select id from ids where name = 'conv'), (select id from ids where name = 'alice'), 'x')$$,
  '42501', null, 'messages cannot be inserted directly');
select is((select kind from public.send_message((select id from ids where name = 'conv'), null, 'appointment', (select id from public.appointments limit 1))), 'appointment', 'an appointment card can be sent');
select throws_ok($$select public.send_message((select id from ids where name = 'conv'), null, 'photo', null, 'elsewhere/x.jpg')$$, '22023', null, 'a photo must live in this thread''s folder');

select tests.login((select id from ids where name = 'pro'));
select is((select count(*)::int from public.messages), 2, 'the provider reads the thread');
select is((select unread from public.list_conversations()), 2, 'unread count before reading');
select is((select other_name from public.list_conversations()), 'alice', 'the provider sees the client''s name');
select public.mark_conversation_read((select id from ids where name = 'conv'));
select is((select unread from public.list_conversations()), 0, 'unread count after reading');
select public.send_message((select id from ids where name = 'conv'), 'Of course!');

select tests.login((select id from ids where name = 'bob'));
select is((select count(*)::int from public.messages), 0, 'an outsider sees no messages');
select is((select count(*)::int from public.conversations), 0, 'an outsider sees no threads');
select throws_ok($$select public.send_message((select id from ids where name = 'conv'), 'let me in')$$, '42501', null, 'an outsider cannot post into a thread');

select tests.login((select id from ids where name = 'alice'));
select is((select other_name from public.list_conversations()), 'Pro Studio', 'the client sees the business name');
-- Report, then block.
select isnt(public.report_user((select id from ids where name = 'pro'), 'harassment', 'test', (select id from ids where name = 'conv'),
  (select id from public.messages where body = 'Of course!')), null, 'a member reports a message');
select throws_ok($$select public.report_user((select id from ids where name = 'pro'), 'spam', null, (select id from ids where name = 'conv'),
  (select id from public.messages where body like 'Hi!%'))$$, '22023', null, 'you cannot report someone for your own message');
insert into public.user_blocks (blocker_id, blocked_id) values ((select id from ids where name = 'alice'), (select id from ids where name = 'pro'));
select is((select blocked from public.list_conversations()), true, 'the thread shows as blocked');

select tests.login((select id from ids where name = 'pro'));
select throws_like($$select public.send_message((select id from ids where name = 'conv'), 'hello?')$$, 'blocked%', 'the blocked person cannot message');
select is((select count(*)::int from public.reports), 0, 'the reported person cannot see the report');

-- Rate limit: 20 messages a minute.
select tests.login((select id from ids where name = 'alice'));
delete from public.user_blocks;
select public.send_message((select id from ids where name = 'conv'), 'msg ' || g) from generate_series(1, 18) g;
select throws_like($$select public.send_message((select id from ids where name = 'conv'), 'one too many')$$, 'rate_limited%', 'the 21st message in a minute is refused');

select * from finish();
rollback;
