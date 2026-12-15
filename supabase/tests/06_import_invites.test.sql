-- Client import and invites (Phase 2, slice 6).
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

select tests.login((select id from ids where name = 'bob'));
select public.select_role('provider');
select is((select inserted from public.provider_import_clients('[{"name":"Alice A","email":"ALICE@example.test"},{"name":"Krit","phone":"555"},{"name":"Dup","email":"alice@example.test"},{"name":"","email":"x@y.z"},{"name":"Bad","email":"nope"}]')), 2,
  'import adds valid rows and drops duplicates, blanks and bad emails');
select is((select skipped from public.provider_import_clients('[{"name":"Alice again","email":"alice@example.test"}]')), 1, 're-importing an existing email is skipped');
select is((select count(*)::int from public.provider_clients), 2, 'the provider sees their list');
select throws_ok($$ select public.provider_import_clients((select jsonb_agg(jsonb_build_object('name', 'n' || g)) from generate_series(1, 2001) g)) $$, '22023', null, 'imports are capped at 2000 rows');
select throws_ok($$ insert into public.provider_clients (provider_id, display_name, source, client_id) values (auth.uid(), 'x', 'invite', auth.uid()) $$, '42501', null,
  'a provider cannot fake a linked client directly');
insert into codes select 'claim', code from public.create_invite('claim', (select id from public.provider_clients where email = 'alice@example.test'));
select is((select count(*)::int from public.invites), 1, 'the provider sees their invites');
reset role;

select tests.login((select id from ids where name = 'dave'));
select public.select_role('provider');
select is((select count(*)::int from public.provider_clients), 0, 'another provider cannot see bob''s client list');
select throws_ok(format($$ select * from public.create_invite('claim', %L) $$, (select id from public.provider_clients limit 1)), '42501', null,
  'another provider cannot invite bob''s clients');
reset role;
select is((select count(*)::int from public.provider_clients where provider_id = (select id from ids where name='dave')), 0, 'sanity: dave has no clients');

select tests.login((select id from ids where name = 'alice'));
select public.select_role('client');
select throws_ok($$ select * from public.provider_import_clients('[]') $$, '42501', null, 'a client cannot import');
select is((select inviter_name from public.accept_invite(lower((select code from codes where name='claim'))))::text, 'bob', 'a client can accept a claim invite');
select is((select count(*)::int from public.accept_invite((select code from codes where name='claim'))), 0, 'an invite works once');
select is((select provider_name from public.client_list_connections()), 'bob', 'the client sees who has them on their list');
select is((select count(*)::int from public.provider_clients), 0, 'the client cannot read the provider''s list');
insert into codes select 'stylist', code from public.create_invite('stylist');
reset role;

insert into ids values ('eve', tests.new_user('eve@example.test'));
select tests.login((select id from ids where name = 'eve'));
select public.select_role('provider');
select is((select kind::text from public.accept_invite((select code from codes where name='stylist'))), 'stylist', 'a provider can accept a bring-your-stylist invite');
select is((select display_name from public.provider_clients where source = 'invite'), 'alice', 'the inviting client is now on the provider''s list');
select throws_ok(format($$ select * from public.provider_read_record(%L) $$, gen_random_uuid()), '42501', null,
  'being on a list gives no record access without a share');
reset role;

select tests.login((select id from ids where name = 'bob'));
select is((select jsonb_array_length(public.export_my_data() -> 'client_list')), 2, 'a provider''s export includes their client list');
select throws_ok($$ select * from public.purge_expired_sharing_data() $$, '42501', null, 'only staff can purge sharing data');
reset role;
select set_config('request.jwt.claims', '', true);
select lives_ok($$ select * from public.purge_expired_sharing_data() $$, 'a scheduled job (no user) can purge sharing data');

select * from finish();
rollback;
