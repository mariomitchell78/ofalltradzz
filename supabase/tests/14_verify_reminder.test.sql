-- Phase 6 slice B: license submission (verified badge) and visit reminder details.
begin;
select plan(26);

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

-- ---------- License submission ----------
select tests.login((select id from ids where name = 'ana'));
select throws_ok($$select public.submit_license('Nevada', 'Cosmetologist', 'C123')$$, '42501', null, 'only providers submit a license');
select tests.login((select id from ids where name = 'pro'));
select lives_ok($$select public.submit_license(' Nevada ', 'Cosmetologist', ' c-12345 ', auth.uid() || '/lic.jpg', true)$$, 'a provider submits their license');
select is((select license_number from public.license_submissions), 'C-12345', 'the number is tidied');
select throws_like($$select public.submit_license('Nevada', 'Cosmetologist', 'C1')$$, 'license_pending%', 'one pending check at a time');
select throws_ok($$insert into public.license_submissions (provider_id, state, license_type, license_number) values (auth.uid(), 'NV', 'X', 'Y')$$, '42501', null, 'submissions only go through the function');
select throws_ok($$select public.submit_license('NV', 'Barber', 'B1', 'someone-else/lic.jpg')$$, 'P0001', null, 'still one at a time');
select tests.login((select id from ids where name = 'support'));
select is((select count(*)::int from public.admin_list_license_submissions()), 1, 'staff see the queue');
select throws_ok($$select public.admin_review_license((select id from public.admin_list_license_submissions() limit 1), true, 'Checked NV board')$$, '42501', null, 'support cannot approve');
select tests.login((select id from ids where name = 'admin'));
select lives_ok($$select public.admin_review_license((select id from public.admin_list_license_submissions() limit 1), true, 'Checked NV board')$$, 'an admin approves');
reset role;
select ok((select verified_at is not null from public.provider_profiles where user_id = (select id from ids where name = 'pro')), 'approval sets the verified badge');
select is((select count(*)::int from public.admin_audit_logs where action = 'provider.verify'), 1, 'and is audited');
select tests.login((select id from ids where name = 'pro'));
select is((select status from public.license_submissions), 'approved', 'the provider sees the outcome');
select is(jsonb_array_length(public.export_my_data() -> 'license_submissions'), 1, 'the export (version 7) includes license submissions');

-- ---------- Address and reminder ----------
select lives_ok($$update public.provider_profiles set address_line = '12 Main St, Suite 4', arrival_note = 'Parking in back' where user_id = auth.uid()$$, 'a provider sets a studio address');
select is((select address_line from public.my_studio_details()), '12 Main St, Suite 4', 'and can read it back');
select lives_ok($$update public.services set prep_note = 'Come with hair washed and fully dry.' where provider_id = auth.uid()$$, 'and a prep note per service');
set local role anon;
select throws_ok($$select address_line from public.provider_profiles$$, '42501', null, 'the public cannot read the address');
select lives_ok($$select business_name, city from public.provider_profiles$$, 'but can read the public profile');
select tests.login((select id from ids where name = 'ben'));
select throws_ok($$select * from public.appointment_details((select id from ids where name = 'soon'))$$, '42501', null, 'other clients get nothing');
select tests.login((select id from ids where name = 'ana'));
select is((select address_line from public.appointment_details((select id from ids where name = 'soon'))), '12 Main St, Suite 4', 'a booked client sees the address');
select is((select prep_note from public.appointment_details((select id from ids where name = 'soon'))), 'Come with hair washed and fully dry.', 'and what to do before');
select is((select address_line from public.appointment_details((select id from ids where name = 'past'))), null, 'but not for an old visit');
select lives_ok($$select public.confirm_attendance((select id from ids where name = 'soon'))$$, 'the client taps I''ll be there');
select throws_like($$select public.confirm_attendance((select id from ids where name = 'past'))$$, 'not_confirmable%', 'a past visit cannot be confirmed');
select tests.login((select id from ids where name = 'pro'));
select ok((select client_confirmed_at is not null from public.appointment_details((select id from ids where name = 'soon'))), 'the provider sees the client is coming');
reset role;
update public.appointments set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day', blocked_until = blocked_until + interval '1 day' where id = (select id from ids where name = 'soon');
select ok((select client_confirmed_at is null from public.appointments where id = (select id from ids where name = 'soon')), 'moving the visit clears the confirmation');

select * from finish();
rollback;
