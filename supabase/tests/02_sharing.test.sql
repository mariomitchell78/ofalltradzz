-- Permission tests for sharing (Phase 2, slice 2): codes, grants, provider reads, revocation, logs.
begin;
select plan(33);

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
create temp table codes (name text primary key, code text) on commit drop;
grant select, insert on codes to anon, authenticated;
create temp table grants (name text primary key, id uuid) on commit drop;
grant select, insert on grants to anon, authenticated;

-- alice: client with a record
select tests.login((select id from ids where name = 'alice'));
select public.select_role('client');
select public.save_record_entry('hair', '{"texture":"4C"}');
select public.save_record_entry('sensitivities', '{"allergies":["PPD (hair dye)"]}');
select public.save_record_entry('skin', '{"type":"Dry"}');
select throws_ok($$ select public.issue_share_code('{}', false, 'visit') $$, '22023', null, 'a share needs at least one section');
insert into codes select 'c1', code from public.issue_share_code('{hair,sensitivities}', false, 'visit');
select matches((select code from codes where name = 'c1'), '^[0-9A-HJKMNP-TV-Z]{10}$', 'a code is 10 unambiguous characters');
select throws_ok($$ select code_hash from public.share_codes $$, '42501', null, 'the client cannot read code hashes (column not granted)');
reset role;
select is((select count(*)::int from public.share_codes where code_hash = sha256(convert_to((select code from codes where name='c1'), 'UTF8'))), 1,
  'only the SHA-256 hash of the code is stored');

-- dave: a client, not a provider
select tests.login((select id from ids where name = 'dave'));
select public.select_role('client');
select throws_ok(format($$ select * from public.redeem_share_code(%L) $$, (select code from codes where name='c1')), '42501', null,
  'a client without the provider role cannot redeem a code');
select is((select count(*)::int from public.share_codes), 0, 'another client cannot see alice''s codes');
reset role;

-- bob: provider redeems
select tests.login((select id from ids where name = 'bob'));
select public.select_role('provider');
select is((select count(*)::int from public.redeem_share_code('WRONGCODE1')), 0, 'a wrong code opens nothing');
insert into grants select 'g1', grant_id from public.redeem_share_code(lower((select substr(code,1,5) || '-' || substr(code,6) from codes where name='c1')));
select isnt((select id from grants where name='g1'), null, 'a provider can redeem a valid code (case and dash insensitive)');
select is((select count(*)::int from public.redeem_share_code((select code from codes where name='c1'))), 0, 'a code works only once');
select is((select count(*)::int from public.provider_read_record((select id from grants where name='g1'))), 2,
  'the provider sees exactly the shared sections');
select is((select count(*)::int from public.provider_read_record((select id from grants where name='g1')) where section_key = 'skin'), 0,
  'an unshared section stays hidden');
select ok((select bool_or(is_flagged) from public.provider_read_record((select id from grants where name='g1'))), 'sensitivities arrive flagged');
select is((select count(*)::int from public.record_entries), 0, 'a provider still has no direct access to record tables');
select is((select count(*)::int from public.record_entry_versions), 0, 'a provider has no direct access to record history');
select is((select count(*)::int from public.access_logs), 0, 'a provider cannot read the client''s access log');
select is((select client_name from public.provider_list_grants() limit 1), 'alice', 'a provider sees the name of a client who shared');
select is((select count(*)::int from public.share_grants), 1, 'a provider sees their own grant row');
select throws_ok(format($$ select public.revoke_share_grant(%L) $$, (select id from grants where name='g1')), '42501', null,
  'a provider cannot revoke (or extend) a client''s grant');
select throws_ok($$ update public.share_grants set expires_at = null $$, '42501', null, 'a provider cannot change a grant directly');
reset role;

-- eve: another provider
insert into ids values ('eve', tests.new_user('eve@example.test'));
select tests.login((select id from ids where name = 'eve'));
select public.select_role('provider');
select throws_ok(format($$ select * from public.provider_read_record(%L) $$, (select id from grants where name='g1')), '42501', null,
  'another provider cannot use bob''s grant');
select is((select count(*)::int from public.share_grants), 0, 'another provider cannot see bob''s grants');
reset role;

-- admin: no record access through sharing either
select tests.login((select id from ids where name = 'carol'));
select is((select count(*)::int from public.access_logs), 0, 'an admin cannot read client access logs by default');
select is((select count(*)::int from public.share_grants), 0, 'an admin cannot read share grants by default');
reset role;

-- anon
select tests.login_anon();
select throws_ok($$ select * from public.redeem_share_code('ABCDEFGHJK') $$, '42501', null, 'anon cannot redeem codes');
reset role;

-- alice: sees the log, revokes
select tests.login((select id from ids where name = 'alice'));
select is((select count(*)::int from public.access_logs where action = 'view_record'), 3, 'every provider read is in the client''s access log');
select is((select view_count::int from public.client_list_grants()), 3, 'the client sees how often the provider looked');
select lives_ok(format($$ select public.revoke_share_grant(%L) $$, (select id from grants where name='g1')), 'the client can revoke a grant');
insert into codes select 'c2', code from public.issue_share_code('{hair}', true, '30d');
reset role;

select tests.login((select id from ids where name = 'bob'));
select throws_ok(format($$ select * from public.provider_read_record(%L) $$, (select id from grants where name='g1')), '42501', null,
  'revocation takes effect on the provider''s next read');
reset role;

-- expiry: an expired code and an expired grant open nothing
update public.share_codes set expires_at = now() - interval '1 second' where code_hash = sha256(convert_to((select code from codes where name='c2'), 'UTF8'));
select tests.login((select id from ids where name = 'bob'));
select is((select count(*)::int from public.redeem_share_code((select code from codes where name='c2'))), 0, 'an expired code opens nothing');
reset role;
select tests.login((select id from ids where name = 'alice'));
insert into codes select 'c3', code from public.issue_share_code('{hair}', false, 'visit');
reset role;
select tests.login((select id from ids where name = 'bob'));
insert into grants select 'g3', grant_id from public.redeem_share_code((select code from codes where name='c3'));
reset role;
update public.share_grants set starts_at = now() - interval '2 days', expires_at = now() - interval '1 day' where id = (select id from grants where name='g3');
select tests.login((select id from ids where name = 'bob'));
select throws_ok(format($$ select * from public.provider_read_record(%L) $$, (select id from grants where name='g3')), '42501', null,
  'an expired grant opens nothing');
-- brute force: 10 failures lock the provider out for a while
select is((select count(*)::int from (select public.redeem_share_code('ZZZZZZZZZ' || g) from generate_series(1, 7) g) x), 0, 'failed guesses open nothing');
select throws_ok($$ select * from public.redeem_share_code('0000000000') $$, '54000', null, 'repeated failed guesses are rate limited');
reset role;

select throws_ok($$ update public.access_logs set action = 'redeem' $$, '42501', null, 'the access log is append-only, even for the owner');

select * from finish();
rollback;
