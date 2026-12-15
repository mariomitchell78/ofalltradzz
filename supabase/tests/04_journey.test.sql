-- Journey and photo permissions (Phase 2, slice 4).
begin;
select plan(16);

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
grant select, insert on codes to authenticated;
create temp table ent (name text primary key, id uuid) on commit drop;
grant select, insert on ent to authenticated;

select tests.login((select id from ids where name = 'alice'));
select public.select_role('client');
with x as (insert into public.journey_entries (client_id, length_in, note) values (auth.uid(), 8.5, 'wash day') returning id)
insert into ent select 'e1', id from x;
select lives_ok(format($$ insert into public.progress_photos (entry_id, client_id, angle, storage_path) values (%L, auth.uid(), 'front', auth.uid() || '/' || %L || '/front.jpg') $$,
  (select id from ent where name='e1'), (select id from ent where name='e1')), 'a client can add a photo to her own entry');
select throws_ok(format($$ insert into public.progress_photos (entry_id, client_id, angle, storage_path) values (%L, auth.uid(), 'back', 'elsewhere/x.jpg') $$,
  (select id from ent where name='e1')), '23514', null, 'a photo path must sit in the owner''s folder');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('progress-photos', auth.uid() || '/a/front.jpg') $$, 'a client can upload into her own folder');
select throws_ok(format($$ insert into storage.objects (bucket_id, name) values ('progress-photos', %L || '/a/front.jpg') $$, (select id from ids where name='dave')),
  '42501', null, 'a client cannot upload into someone else''s folder');
insert into codes select 'nophotos', code from public.issue_share_code('{hair}', false, 'visit');
insert into codes select 'photos', code from public.issue_share_code('{hair}', true, 'visit');
reset role;

select tests.login((select id from ids where name = 'dave'));
select public.select_role('client');
select is((select count(*)::int from public.journey_entries), 0, 'another client cannot see alice''s journey');
select is((select count(*)::int from storage.objects where bucket_id = 'progress-photos'), 0, 'another client cannot see alice''s photo files');
select throws_ok(format($$ insert into public.journey_entries (client_id) values (%L) $$, (select id from ids where name='alice')), '42501', null,
  'another client cannot add to alice''s journey');
reset role;

select tests.login((select id from ids where name = 'bob'));
select public.select_role('provider');
insert into ent select 'g_no', grant_id from public.redeem_share_code((select code from codes where name='nophotos'));
select is((select count(*)::int from storage.objects where bucket_id = 'progress-photos'), 0, 'a grant without photos shows no photo files');
select throws_ok(format($$ select * from public.provider_read_journey(%L) $$, (select id from ent where name='g_no')), '42501', null,
  'a grant without photos cannot read the journey');
insert into ent select 'g_yes', grant_id from public.redeem_share_code((select code from codes where name='photos'));
select is((select count(*)::int from storage.objects where bucket_id = 'progress-photos'), 1, 'a grant with photos can read the photo files');
select is((select count(*)::int from public.provider_read_journey((select id from ent where name='g_yes'))), 1, 'a grant with photos can read the journey');
select is((select count(*)::int from public.journey_entries), 0, 'a provider still cannot read journey tables directly');
-- Hosted Supabase also blocks direct deletes with a trigger; either way nothing may be removed.
do $$ begin delete from storage.objects where bucket_id = 'progress-photos'; exception when others then null; end $$;
reset role;
select is((select count(*)::int from storage.objects where bucket_id = 'progress-photos'), 1, 'a provider cannot delete a client''s photos');

select tests.login((select id from ids where name = 'alice'));
select public.revoke_share_grant((select id from ent where name='g_yes'));
select is((select count(*)::int from public.access_logs where action = 'view_photos'), 1, 'photo reads are in the client''s access log');
reset role;
select tests.login((select id from ids where name = 'bob'));
select is((select count(*)::int from storage.objects where bucket_id = 'progress-photos'), 0, 'revoking removes photo access at once');
reset role;

select tests.login((select id from ids where name = 'carol'));
select is((select count(*)::int from storage.objects where bucket_id = 'progress-photos'), 0, 'an admin cannot read photo files by default');
reset role;

select * from finish();
rollback;
