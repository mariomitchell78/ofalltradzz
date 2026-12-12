-- Visit notes (Phase 2, slice 5).
begin;
select plan(15);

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
create temp table x (name text primary key, id uuid) on commit drop;
grant select, insert on x to authenticated;

select tests.login((select id from ids where name = 'alice'));
select public.select_role('client');
select public.save_record_entry('hair', '{"texture":"4C"}');
insert into codes select 'c', code from public.issue_share_code('{hair,sensitivities}', false, 'visit');
reset role;

select tests.login((select id from ids where name = 'bob'));
select public.select_role('provider');
update public.provider_profiles set business_name = 'Bob Locs' where user_id = auth.uid();
insert into x select 'g', grant_id from public.redeem_share_code((select code from codes where name='c'));
insert into x select 'n', public.provider_save_visit_note((select id from x where name='g'), 'hair', '{"service":"Retwist","summary":"Low tension at temples","next_visit_weeks":6}');
select isnt((select id from x where name='n'), null, 'a provider with a grant can add a visit note');
select throws_ok(format($$ select public.provider_save_visit_note(%L, 'skin', '{"summary":"x"}') $$, (select id from x where name='g')), '42501', null,
  'a provider cannot write to a section that was not shared');
select throws_ok(format($$ select public.provider_save_visit_note(%L, 'hair', '{"service":"x"}') $$, (select id from x where name='g')), '22023', null,
  'a visit note needs a summary');
select lives_ok(format($$ select public.provider_save_visit_note(%L, 'hair', '{"service":"Retwist","summary":"Low tension at temples, edges recovering"}', %L) $$,
  (select id from x where name='g'), (select id from x where name='n')), 'a provider can correct their own note');
select is((select count(*)::int from public.provider_read_record((select id from x where name='g')) where kind = 'note'), 1,
  'the provider sees their note in the shared record');
select is((select bool_and(is_mine) from public.provider_read_record((select id from x where name='g')) where kind = 'note'), true,
  'the provider''s own note is marked as theirs');
select is((select bool_or(is_mine) from public.provider_read_record((select id from x where name='g')) where kind = 'profile'), false,
  'the client''s entries are not marked as the provider''s');
reset role;

insert into ids values ('eve', tests.new_user('eve@example.test'));
select tests.login((select id from ids where name = 'eve'));
select public.select_role('provider');
select throws_ok(format($$ select public.provider_save_visit_note(%L, 'hair', '{"summary":"spam"}') $$, (select id from x where name='g')), '42501', null,
  'another provider cannot write with someone else''s grant');
reset role;

select tests.login((select id from ids where name = 'alice'));
select is((select author_role::text || '/' || source::text || '/v' || current_version from public.record_entries_current where kind = 'note'), 'provider/provider/v2',
  'the client sees the note as provider-entered, with its correction');
select is((select name from public.record_note_authors()), 'Bob Locs', 'the client sees who wrote it');
select throws_ok(format($$ select public.save_record_entry('hair', '{"summary":"changed"}', null, %L) $$, (select id from x where name='n')), '42501', null,
  'the client cannot rewrite a provider''s note');
select is((select count(*)::int from public.access_logs where action = 'add_note'), 2, 'notes written are in the client''s access log');
select lives_ok(format($$ select public.archive_record_entry(%L) $$, (select id from x where name='n')), 'the client can hide a provider note');
select public.revoke_share_grant((select id from x where name='g'));
reset role;

select tests.login((select id from ids where name = 'bob'));
select throws_ok(format($$ select public.provider_save_visit_note(%L, 'hair', '{"summary":"late"}') $$, (select id from x where name='g')), '42501', null,
  'after revocation the provider cannot add notes');
reset role;
select is((select count(*)::int from public.record_entry_versions where author_role = 'provider'), 2, 'note history is kept even after hiding');

select * from finish();
rollback;
