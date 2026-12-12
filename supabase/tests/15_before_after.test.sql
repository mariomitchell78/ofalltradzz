-- Phase 6 slice B: before and after with the client's OK.
begin;
select plan(16);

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

-- ---------- Request ----------
select tests.login((select id from ids where name = 'pro'));
select throws_like($$select public.request_before_after((select id from ids where name = 'ben'), auth.uid() || '/b.jpg', auth.uid() || '/a.jpg')$$, 'not_your_client%', 'only clients the provider has seen');
select lives_ok($$select public.request_before_after((select id from ids where name = 'ana'), auth.uid() || '/b.jpg', auth.uid() || '/a.jpg', 'Retwist glow-up', (select id from ids where name = 'past'))$$, 'a provider asks a client');
select throws_ok($$select public.request_before_after((select id from ids where name = 'ana'), 'someone/b.jpg', 'someone/a.jpg')$$, '23514', null, 'photos must be the provider''s own');
reset role;
insert into ids select 'req', id from public.before_after_requests;
select tests.login((select id from ids where name = 'pro'));
select throws_like($$insert into public.portfolio_items (id, provider_id, storage_path, before_path, request_id, consent_confirmed)
  values ('44444444-4444-4444-8444-444444444444', auth.uid(), auth.uid() || '/44444444-4444-4444-8444-444444444444.jpg', auth.uid() || '/44444444-4444-4444-8444-444444444444-before.jpg', (select id from ids where name = 'req'), true)$$,
  'not_approved%', 'nothing goes public before the client says yes');

-- ---------- Client decides ----------
select tests.login((select id from ids where name = 'ben'));
select throws_ok($$select public.decide_before_after((select id from ids where name = 'req'), true)$$, '42501', null, 'only the client in the photos decides');
select is((select count(*)::int from public.before_after_requests), 0, 'and nobody else can see the request');
select tests.login((select id from ids where name = 'ana'));
select is((select caption from public.before_after_requests), 'Retwist glow-up', 'the client sees the request');
select is((select provider_name from public.before_after_people(array[(select id from ids where name = 'req')])), 'Nia Studio', 'with the provider''s name');
select lives_ok($$select public.decide_before_after((select id from ids where name = 'req'), true)$$, 'the client approves');
select throws_ok($$select public.decide_before_after((select id from ids where name = 'req'), true)$$, 'P0001', null, 'once');

select tests.login((select id from ids where name = 'pro'));
select lives_ok($$insert into public.portfolio_items (id, provider_id, storage_path, before_path, request_id, consent_confirmed, caption)
  values ('44444444-4444-4444-8444-444444444444', auth.uid(), auth.uid() || '/44444444-4444-4444-8444-444444444444.jpg', auth.uid() || '/44444444-4444-4444-8444-444444444444-before.jpg', (select id from ids where name = 'req'), true, 'Retwist glow-up')$$,
  'after approval the provider publishes the pair');
set local role anon;
select is((select count(*)::int from public.portfolio_items where before_path is not null), 1, 'the pair is public');

select tests.login((select id from ids where name = 'ana'));
select lives_ok($$select public.decide_before_after((select id from ids where name = 'req'), false)$$, 'the client withdraws later');
set local role anon;
select is((select count(*)::int from public.portfolio_items), 0, 'withdrawing takes it off the portfolio at once');
select tests.login((select id from ids where name = 'ana'));
select is((select status from public.before_after_requests), 'withdrawn', 'and the request shows withdrawn');
select is(jsonb_array_length(public.export_my_data() -> 'before_after'), 1, 'the export (version 8) includes it');

select * from finish();
rollback;
