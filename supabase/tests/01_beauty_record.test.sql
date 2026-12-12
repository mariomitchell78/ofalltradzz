-- Permission tests for the beauty record (Phase 2, slice 1).
-- Owner can read and write; other clients, providers, admins and anon cannot.
-- History is append-only. Runs in one transaction and rolls back.
begin;
select plan(25);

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
insert into public.user_roles (user_id, role) select id, 'admin' from ids where name = 'carol';

-- ---------- alice: client writes her record ----------
select tests.login((select id from ids where name = 'alice'));
select public.select_role('client');
select lives_ok($$ select public.save_record_entry('hair', '{"texture":"4C","porosity":"high"}') $$,
  'a client can save a record entry');
select lives_ok($$ select public.save_record_entry('hair', '{"texture":"4C","porosity":"low"}', 'after a protein treatment') $$,
  'a client can edit the same section');
select is((select count(*)::int from public.record_entries where kind = 'profile'), 1,
  'editing a section keeps one live profile entry');
select is((select current_version from public.record_entries), 2, 'an edit creates version 2');
select is((select count(*)::int from public.record_entry_versions), 2, 'both versions are kept');
select is((select data ->> 'porosity' from public.record_entries_current where section_key = 'hair'), 'low',
  'the current view shows the latest version');
select is((select author_role::text || '/' || source::text from public.record_entries), 'client/client',
  'entries record who wrote them');
select lives_ok($$ select public.save_record_entry('sensitivities', '{"allergies":["PPD"]}') $$,
  'a client can record a sensitivity');
select ok((select is_flagged from public.record_entries_current where section_key = 'sensitivities'),
  'the sensitivities section is flagged');
select throws_ok($$ select public.save_record_entry('skin', '[1,2]') $$, '22023', null, 'entry data must be an object');
select throws_ok($$ update public.record_entry_versions set data = '{}' $$, '42501', null,
  'a client cannot rewrite history directly');
select throws_ok($$ insert into public.record_entries (section_id, client_id, author_role, source)
  select section_id, client_id, 'provider', 'provider' from public.record_entries limit 1 $$, '42501', null,
  'a client cannot insert entries directly (or fake a provider author)');
insert into ids select 'alice_entry', id from public.record_entries where kind = 'profile'
  and section_id = (select id from public.record_sections where section_key = 'hair');
reset role;

-- ---------- dave: another client ----------
select tests.login((select id from ids where name = 'dave'));
select public.select_role('client');
select is((select count(*)::int from public.record_entries), 0, 'another client cannot see alice''s entries');
select is((select count(*)::int from public.record_entry_versions), 0, 'another client cannot see alice''s history');
select is((select count(*)::int from public.beauty_records), 0, 'another client cannot see alice''s record');
select throws_ok(
  format($$ select public.save_record_entry('hair', '{"texture":"1A"}', null, %L) $$, (select id from ids where name = 'alice_entry')),
  '42501', null, 'another client cannot edit alice''s entry');
select throws_ok(
  format($$ select public.archive_record_entry(%L) $$, (select id from ids where name = 'alice_entry')),
  '42501', null, 'another client cannot archive alice''s entry');
reset role;

-- ---------- bob: provider without a client role ----------
select tests.login((select id from ids where name = 'bob'));
select public.select_role('provider');
select is((select count(*)::int from public.record_entries_current), 0, 'a provider without a grant sees no records');
select throws_ok($$ select public.save_record_entry('hair', '{}') $$, '42501', null,
  'a provider without a client role has no record to write');
reset role;

-- ---------- carol: admin ----------
select tests.login((select id from ids where name = 'carol'));
select is((select count(*)::int from public.record_entry_versions), 0, 'an admin cannot read beauty records by default');
reset role;

-- ---------- anon ----------
select tests.login_anon();
select throws_ok($$ select * from public.record_entries $$, '42501', null, 'anon cannot read record entries');
reset role;

-- ---------- archive and history ----------
select tests.login((select id from ids where name = 'alice'));
select lives_ok(format($$ select public.archive_record_entry(%L) $$, (select id from ids where name = 'alice_entry')),
  'a client can archive her own entry');
select is((select count(*)::int from public.record_entries_current where section_key = 'hair'), 0,
  'an archived entry leaves the current view');
reset role;

select throws_ok($$ update public.record_entry_versions set data = '{}' $$, '42501', null,
  'history cannot be rewritten even by the database owner');

-- Account deletion still removes everything (cascade past the append-only guard).
delete from auth.users where id = (select id from ids where name = 'alice');
select is((select count(*)::int from public.record_entry_versions), 0, 'deleting the account deletes the record history');

select * from finish();
rollback;
