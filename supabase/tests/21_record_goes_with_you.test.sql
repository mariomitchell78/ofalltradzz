-- Phase 6 (Rio, 2026-12-13): the record goes with you when you book, and the address shows once confirmed.
begin;
select plan(20);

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
insert into ids values
  ('req', tests.visit((select id from ids where name = 'pro'), (select id from ids where name = 'ana'), 'pending', 3)),
  ('req2', tests.visit((select id from ids where name = 'pro'), (select id from ids where name = 'ana'), 'pending', 5)),
  ('old', tests.visit((select id from ids where name = 'pro'), (select id from ids where name = 'ana'), 'completed', -10));
create temp table grants (name text primary key, id uuid) on commit drop;
grant select, insert on grants to anon, authenticated;

select tests.login((select id from ids where name = 'ana'));
select public.select_role('client');
select public.save_record_entry('hair', '{"texture":"4C"}');
select public.save_record_entry('sensitivities', '{"allergies":["PPD (hair dye)"]}');
select public.save_record_entry('skin', '{"type":"Dry"}');

-- ---------- Address only once confirmed ----------
select is((select address_line from public.appointment_details((select id from ids where name = 'req'))), null, 'no address while the request waits');
select is((select record_shared from public.appointment_details((select id from ids where name = 'req'))), false, 'nothing shared yet');

-- ---------- Sharing with the booking ----------
select throws_ok($$select public.share_record_for_booking((select id from ids where name = 'req'), '{}')$$, '22023', null, 'a share needs a section');
select throws_ok($$select public.share_record_for_booking((select id from ids where name = 'old'), '{hair}')$$, 'P0001', null, 'a past visit cannot carry the record');
insert into grants values ('g', public.share_record_for_booking((select id from ids where name = 'req'), '{hair,sensitivities,hair}'));
select isnt((select id from grants where name = 'g'), null, 'the client shares their record with the booking');
select is((select count(*)::int from public.share_grant_sections where grant_id = (select id from grants where name = 'g')), 2, 'only the chosen sections, once each');
select is((select expires_at from public.share_grants where id = (select id from grants where name = 'g')),
  (select ends_at + interval '12 hours' from public.appointments where id = (select id from ids where name = 'req')), 'it lasts until 12 hours after the visit');
select is((select count(*)::int from public.access_logs where action = 'share_booking'), 1, 'the client''s log shows it');
select is(public.share_record_for_booking((select id from ids where name = 'req'), '{hair}'), (select id from grants where name = 'g'), 'sharing again updates the same share');
select is((select count(*)::int from public.share_grant_sections where grant_id = (select id from grants where name = 'g')), 1, 'with the new sections');
select is((select record_shared from public.appointment_details((select id from ids where name = 'req'))), true, 'the visit shows the record is shared');

select tests.login((select id from ids where name = 'ben'));
select throws_ok($$select public.share_record_for_booking((select id from ids where name = 'req'), '{hair}')$$, '42501', null, 'nobody else can share on that booking');
select tests.login((select id from ids where name = 'pro'));
select throws_ok($$select public.share_record_for_booking((select id from ids where name = 'req'), '{hair}')$$, '42501', null, 'not even the provider');
select is((select count(*)::int from public.provider_read_record((select id from grants where name = 'g'))), 1, 'the provider reads the shared section');
select tests.login((select id from ids where name = 'other'));
select throws_ok(format($$select * from public.provider_read_record(%L)$$, (select id from grants where name = 'g')), '42501', null, 'another provider cannot');

-- ---------- The share follows the visit ----------
reset role;
update public.appointments set status = 'confirmed' where id = (select id from ids where name = 'req');
update public.appointments set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day', blocked_until = blocked_until + interval '1 day'
  where id = (select id from ids where name = 'req');
select is((select expires_at from public.share_grants where id = (select id from grants where name = 'g')),
  (select ends_at + interval '12 hours' from public.appointments where id = (select id from ids where name = 'req')), 'moving the visit moves the end of the share');
select tests.login((select id from ids where name = 'ana'));
select is((select address_line from public.appointment_details((select id from ids where name = 'req'))), '12 Main St', 'the address shows once confirmed');
reset role;
update public.appointments set status = 'cancelled' where id = (select id from ids where name = 'req');
select ok((select revoked_at is not null from public.share_grants where id = (select id from grants where name = 'g')), 'cancelling ends the share');
select tests.login((select id from ids where name = 'pro'));
select throws_ok(format($$select * from public.provider_read_record(%L)$$, (select id from grants where name = 'g')), '42501', null, 'and the provider can no longer read it');
select tests.login((select id from ids where name = 'ana'));
select is((select count(*)::int from public.access_logs where action = 'revoke_visit_cancelled'), 1, 'the client''s log shows the share ended with the visit');

select * from finish();
rollback;
