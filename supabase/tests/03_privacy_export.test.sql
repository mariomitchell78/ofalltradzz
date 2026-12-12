-- Export (Phase 2, slice 3): complete for the caller, nothing about anyone else.
begin;
select plan(8);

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
grant select, insert on ids to anon, authenticated;
insert into ids values
  ('alice', tests.new_user('alice@example.test')),
  ('dave',  tests.new_user('dave@example.test')),
  ('bob',   tests.new_user('bob@example.test')),
  ('carol', tests.new_user('carol@example.test'));
create temp table codes (name text primary key, code text) on commit drop;
grant select, insert on codes to authenticated;

select tests.login((select id from ids where name = 'alice'));
select public.select_role('client');
select public.save_record_entry('hair', '{"texture":"4C"}');
select public.save_record_entry('hair', '{"texture":"4B"}');
insert into codes select 'c', code from public.issue_share_code('{hair}', false, '30d');
reset role;
select tests.login((select id from ids where name = 'bob'));
select public.select_role('provider');
select grant_id from public.redeem_share_code((select code from codes where name='c'));
select count(*) from public.provider_read_record((select id from public.share_grants limit 1));
reset role;
select tests.login((select id from ids where name = 'dave'));
select public.select_role('client');
select public.save_record_entry('skin', '{"type":"Dry"}');
reset role;

select tests.login((select id from ids where name = 'alice'));
create temp table ex as select public.export_my_data() as j;
select is((select j->'profile'->>'display_name' from ex), 'alice', 'the export has the profile');
select is((select jsonb_array_length(j->'record') from ex), 1, 'the export has every record entry');
select is((select jsonb_array_length(j->'record'->0->'versions') from ex), 2, 'the export has the full version history');
select is((select jsonb_array_length(j->'shares_given') from ex), 1, 'the export has shares given');
select is((select count(*)::int from ex, jsonb_array_elements(ex.j->'access_log') e where e->>'action' = 'view_record'), 1, 'the export has the access log');
select ok((select j::text not like '%Dry%' from ex), 'the export has nothing from another client');
reset role;

select tests.login_anon();
select throws_ok($$ select public.export_my_data() $$, '42501', null, 'anon cannot export');
reset role;

delete from auth.users where id = (select id from ids where name = 'alice');
select is((select count(*)::int from public.access_logs) + (select count(*)::int from public.share_grants) + (select count(*)::int from public.record_entries where client_id = (select id from ids where name='alice')), 0,
  'deleting the account removes the record, shares and access log');

select * from finish();
rollback;
