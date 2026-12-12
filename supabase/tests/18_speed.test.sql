-- Phase 6 launch slice 4: indexes and lifetime client stats.
begin;
select plan(6);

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
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select on ids to anon, authenticated;
insert into ids values ('pro', tests.new_user('pro@example.test')), ('pro2', tests.new_user('pro2@example.test')),
  ('ann', tests.new_user('ann@example.test')), ('ben', tests.new_user('ben@example.test'));
insert into public.provider_profiles (user_id) select id from ids where name in ('pro', 'pro2') on conflict do nothing;

-- Ann: 3 completed (one 3 years ago), 1 no-show, 1 cancelled. Ben: 1 pending ahead. Pro2 also saw Ann once.
insert into public.appointments (provider_id, client_id, client_name, service_name, starts_at, ends_at, blocked_until, status)
select (select id from ids where name = v.p), (select id from ids where name = v.c), 'C', 'S', now() + v.off, now() + v.off + interval '1 hour', now() + v.off + interval '1 hour', v.st::public.appointment_status
from (values ('pro', 'ann', interval '-1095 days', 'completed'), ('pro', 'ann', interval '-60 days', 'completed'), ('pro', 'ann', interval '-30 days', 'completed'),
             ('pro', 'ann', interval '-20 days', 'no_show'), ('pro', 'ann', interval '-10 days', 'cancelled'), ('pro', 'ben', interval '5 days', 'pending'),
             ('pro2', 'ann', interval '-5 days', 'completed')) v(p, c, off, st);

select is(
  (select count(*)::int from pg_constraint c join pg_class t on t.oid = c.conrelid join pg_namespace n on n.oid = t.relnamespace
    where c.contype = 'f' and n.nspname = 'public'
      and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])),
  0, 'every foreign key column has an index');

select tests.login((select id from ids where name = 'pro'));
select is((select visits from public.provider_client_stats() where client_key = (select id from ids where name = 'ann')::text), 3,
  'lifetime completed visits include ones older than the app''s list window');
select is((select no_shows from public.provider_client_stats() where client_key = (select id from ids where name = 'ann')::text), 1, 'no-shows are counted');
select ok((select first_at < now() - interval '1000 days' from public.provider_client_stats() where client_key = (select id from ids where name = 'ann')::text),
  'first visit reaches back past the window, so she is not a new client');
select is((select count(*)::int from public.provider_client_stats()), 2, 'a provider sees only their own clients');

select tests.login((select id from ids where name = 'ann'));
select is((select count(*)::int from public.provider_client_stats()), 0, 'a client gets no provider stats');

select * from finish();
rollback;
