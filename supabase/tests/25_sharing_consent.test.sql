-- Round 1 QA: booking never shares by itself (OFT-001), a share says which visit it is for
-- (OFT-002), and the access log says whether the client or the visit ended it (OFT-003).
begin;
select plan(18);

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
insert into ids values ('pro', tests.new_user('pro@example.test')), ('ana', tests.new_user('ana@example.test')),
  ('ben', tests.new_user('ben@example.test')), ('other', tests.new_user('other@example.test'));
insert into public.user_roles (user_id, role) select id, 'provider' from ids where name in ('pro', 'other');
insert into public.provider_profiles (user_id, business_name, is_public, address_line)
  select id, 'Nia Studio', true, '12 Main St' from ids where name = 'pro';
insert into public.provider_profiles (user_id, business_name, is_public) select id, 'Other', true from ids where name = 'other';
insert into ids select v.n, tests.visit((select id from ids where name = 'pro'), (select id from ids where name = 'ana'), 'pending', v.d)
  from (values ('one', 3), ('two', 5), ('three', 7), ('four', 9)) v(n, d);
create temp table grants (name text primary key, id uuid) on commit drop;
grant select, insert on grants to anon, authenticated;

select tests.login((select id from ids where name = 'ana'));
select public.select_role('client');
select public.save_record_entry('hair', '{"texture":"4C"}');

-- ---------- OFT-001: a booking alone shares nothing ----------
select is((select count(*)::int from public.share_grants), 0, 'four bookings, no share');
select is((select count(*)::int from public.client_list_grants()), 0, 'and none in the client''s list');
select tests.login((select id from ids where name = 'pro'));
select is(public.has_active_grant((select id from ids where name = 'ana'), 'hair'), false, 'the provider has no access from a booking');
select is((select count(*)::int from public.provider_list_grants()), 0, 'and sees no shared record');

-- ---------- OFT-002: each share names its visit ----------
select tests.login((select id from ids where name = 'ana'));
insert into grants values ('one', public.share_record_for_booking((select id from ids where name = 'one'), '{hair}'));
select is((select appointment_id from public.client_list_grants()), (select id from ids where name = 'one'), 'the share belongs to the visit it was made for');
select is((select visit_service from public.client_list_grants()), 'Retwist', 'with the service');
select is((select visit_starts_at from public.client_list_grants()), (select starts_at from public.appointments where id = (select id from ids where name = 'one')), 'and the time');
select is((select count(*)::int from public.client_list_grants() where appointment_id = (select id from ids where name = 'two')), 0, 'another visit with the same provider is not marked as shared');
reset role;
insert into public.share_grants (client_id, provider_id, duration) select a.id, p.id, 'until_revoked' from ids a, ids p where a.name = 'ana' and p.name = 'pro';
select tests.login((select id from ids where name = 'ana'));
select is((select count(*)::int from public.client_list_grants() where appointment_id is null and is_active), 1, 'access from a share code names no visit');

-- ---------- OFT-003: who ended it ----------
select public.revoke_share_grant((select id from grants where name = 'one'));
select is((select action from public.client_access_log() limit 1), 'revoke', 'the client turning it off is logged as theirs');
reset role;
update public.appointments set status = 'cancelled' where id = (select id from ids where name = 'one');
select tests.login((select id from ids where name = 'ana'));
select is((select count(*)::int from public.client_access_log() where action like 'revoke%'), 1, 'cancelling later adds no second ending');
insert into grants values ('two', public.share_record_for_booking((select id from ids where name = 'two'), '{hair}')),
  ('three', public.share_record_for_booking((select id from ids where name = 'three'), '{hair}'));
reset role;
update public.appointments set status = 'cancelled' where id = (select id from ids where name = 'two');
update public.appointments set status = 'declined' where id = (select id from ids where name = 'three');
select tests.login((select id from ids where name = 'ana'));
select is((select action from public.access_logs where grant_id = (select id from grants where name = 'two') order by id desc limit 1), 'revoke_visit_cancelled', 'a cancelled visit is logged as automatic');
select is((select action from public.access_logs where grant_id = (select id from grants where name = 'three') order by id desc limit 1), 'revoke_visit_declined', 'so is a declined one');
select is((select count(*)::int from public.client_list_grants() where appointment_id is null and is_active), 1, 'cancelling does not touch access given with a code');

-- Rows written before this fix: automatic endings were logged as a plain 'revoke'.
reset role;
insert into public.share_grants (id, client_id, provider_id, duration, appointment_id, revoked_at)
  select '00000000-0000-4000-8000-000000000001', a.id, p.id, 'visit', v.id, now() from ids a, ids p, ids v where a.name = 'ana' and p.name = 'pro' and v.name = 'two';
insert into public.access_logs (grant_id, client_id, provider_id, action, created_at)
  select '00000000-0000-4000-8000-000000000001', a.id, p.id, 'revoke', t.at from ids a, ids p, (values (now()), (now() - interval '1 hour')) t(at) where a.name = 'ana' and p.name = 'pro';
select tests.login((select id from ids where name = 'ana'));
select results_eq($$select action from public.client_access_log() where grant_id = '00000000-0000-4000-8000-000000000001' order by created_at$$,
  $$values ('revoke'::text), ('revoke_visit_cancelled'::text)$$, 'older automatic rows are read as automatic, manual ones stay manual');
select is((select count(*)::int from public.access_logs where grant_id = '00000000-0000-4000-8000-000000000001' and action = 'revoke'), 2, 'and the stored rows are unchanged');

select tests.login((select id from ids where name = 'pro'));
select is((select count(*)::int from public.client_access_log()), 0, 'a provider gets nothing from the client''s log');
reset role;
select is(has_function_privilege('anon', 'public.client_access_log(int)', 'execute'), false, 'signed-out callers cannot run it');

select * from finish();
rollback;
