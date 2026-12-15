-- Phase 6, slice A: a testing kit so one person can try the whole app on one phone.
-- Everything here is OFF unless the setting testing.enabled is true. Only the test
-- project turns it on, through supabase/seed.sql (applied with --include-seed by the
-- manual workflow). Production never runs the seed, so there it all refuses.
--
-- Also adds in-app feedback ("Report a problem"), which is not test-only.

insert into public.platform_settings (key, value, description, is_public) values
  ('testing.enabled', 'false', 'Test project only: sample providers, one-tap sample data and auto-replies. Must stay false in production.', true)
on conflict (key) do nothing;

create function public.testing_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value)::boolean from public.platform_settings where key = 'testing.enabled'), false)
$$;
grant execute on function public.testing_enabled() to anon, authenticated;

create table public.test_sample_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
-- Rows the kit made for a tester, so Reset removes exactly those.
create table public.test_seed_rows (
  owner_id uuid not null references public.profiles (id) on delete cascade,
  tbl text not null,
  row_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, tbl, row_id)
);
alter table public.test_sample_accounts enable row level security;
alter table public.test_seed_rows enable row level security;
create policy test_sample_accounts_read on public.test_sample_accounts for select to authenticated using (true);
revoke all on public.test_sample_accounts, public.test_seed_rows from anon, authenticated;
grant select on public.test_sample_accounts to authenticated;

create function public.is_sample_account(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.test_sample_accounts where user_id = p_user)
$$;
revoke execute on function public.is_sample_account(uuid) from public, anon, authenticated;

-- Run the next calls as someone else inside this transaction (used only by the kit,
-- which only ever acts as the caller or as a sample provider). Returns the old claims.
create function public.test_act_as(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_prev text := coalesce(current_setting('request.jwt.claims', true), '') || chr(31) || coalesce(current_setting('request.jwt.claim.sub', true), '');
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  return v_prev;
end $$;
create function public.test_restore(p_prev text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('request.jwt.claims', split_part(p_prev, chr(31), 1), true);
  perform set_config('request.jwt.claim.sub', split_part(p_prev, chr(31), 2), true);
end $$;
revoke execute on function public.test_act_as(uuid), public.test_restore(text) from public, anon, authenticated;

-- ---------- Sample providers (Nafeeza, Krit, Nami from the prototype) ----------
-- Called by the test project's seed. Not callable from the apps.
create function public.test_enable_sample_mode() returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  d int;
begin
  update public.platform_settings set value = 'true' where key = 'testing.enabled';
  for r in select * from (values
    ('5a000000-0000-4000-8000-000000000001'::uuid, 'nafeeza.sample@ofalltradzz.invalid', 'Nafeeza', 'The Natural Hair Effect (sample)', 'sample-nafeeza', 'Loctician for 9 years. Mature locs, interlocking and low-tension retwists. A sample provider for testing.', array['locs_braids', 'hair']::public.record_section_key[]),
    ('5a000000-0000-4000-8000-000000000002'::uuid, 'krit.sample@ofalltradzz.invalid', 'Krit', 'Braid Bar (sample)', 'sample-krit', 'Braids and edge-safe styling. A sample provider for testing.', array['locs_braids', 'barbering']::public.record_section_key[]),
    ('5a000000-0000-4000-8000-000000000003'::uuid, 'nami.sample@ofalltradzz.invalid', 'Nami', 'Crown Studio (sample)', 'sample-nami', 'Colorist. Gloss, balayage and color correction. A sample provider for testing.', array['color', 'hair']::public.record_section_key[])
  ) as t(id, email, display_name, business, handle, bio, specialties)
  loop
    insert into auth.users (id, email, raw_user_meta_data) values (r.id, r.email, jsonb_build_object('display_name', r.display_name))
      on conflict (id) do nothing;
    insert into public.profiles (id, display_name) values (r.id, r.display_name) on conflict (id) do nothing;
    insert into public.user_roles (user_id, role) values (r.id, 'provider') on conflict do nothing;
    insert into public.provider_profiles (user_id) values (r.id) on conflict do nothing;
    insert into public.test_sample_accounts (user_id) values (r.id) on conflict do nothing;
    if not exists (select 1 from public.services where provider_id = r.id) then
      if r.handle = 'sample-nafeeza' then
        insert into public.services (provider_id, name, duration_minutes, price_cents, category, sort) values
          (r.id, 'Retwist', 120, 9500, 'locs_braids', 0), (r.id, 'Interlocking maintenance', 150, 12000, 'locs_braids', 1), (r.id, 'Consultation', 30, 0, 'locs_braids', 2);
      elsif r.handle = 'sample-krit' then
        insert into public.services (provider_id, name, duration_minutes, price_cents, category, sort) values
          (r.id, 'Knotless braids', 240, 22000, 'locs_braids', 0), (r.id, 'Cornrows', 90, 7000, 'locs_braids', 1), (r.id, 'Fade', 45, 4000, 'barbering', 2);
      else
        insert into public.services (provider_id, name, duration_minutes, price_cents, category, sort) values
          (r.id, 'Gloss', 60, 8500, 'color', 0), (r.id, 'Balayage', 180, 26000, 'color', 1), (r.id, 'Silk press', 90, 9000, 'hair', 2);
      end if;
    end if;
    if not exists (select 1 from public.availability_rules where provider_id = r.id) then
      for d in 1..6 loop
        insert into public.availability_rules (provider_id, weekday, start_time, end_time) values (r.id, d, '09:00', '18:00');
      end loop;
    end if;
    update public.provider_profiles set business_name = r.business, bio = r.bio, city = 'Las Vegas', region = 'NV',
      specialties = r.specialties, timezone = 'America/Los_Angeles', instant_book = false, min_notice_minutes = 0,
      handle = r.handle, verified_at = coalesce(verified_at, now()), is_public = true
    where user_id = r.id;
  end loop;
end $$;
revoke execute on function public.test_enable_sample_mode() from public, anon, authenticated;

create function public.test_disable_sample_mode() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.platform_settings set value = 'false' where key = 'testing.enabled';
  update public.provider_profiles set is_public = false where user_id in (select user_id from public.test_sample_accounts);
end $$;
revoke execute on function public.test_disable_sample_mode() from public, anon, authenticated;

-- ---------- Sample providers answer ----------
create function public.test_bot_appointment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_prev text;
begin
  if new.status = 'pending' and public.testing_enabled() and public.is_sample_account(new.provider_id) then
    v_prev := public.test_act_as(new.provider_id);
    perform public.respond_booking(new.id, true);
    perform public.test_restore(v_prev);
  end if;
  return new;
end $$;
create trigger appointments_test_bot after insert on public.appointments
  for each row execute function public.test_bot_appointment();

create function public.test_bot_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c public.conversations;
  v_prev text;
  v_reply text;
begin
  if not public.testing_enabled() then return new; end if;
  select * into c from public.conversations where id = new.conversation_id;
  if not public.is_sample_account(c.provider_id) or new.sender_id is distinct from c.client_id then return new; end if;
  v_reply := case
    when new.kind = 'appointment' then 'Got it, see you then!'
    when new.kind = 'photo' then 'Thanks for the photo. That helps me plan.'
    when new.body ilike '%wash%' then 'Yes please, washed and fully dry. See you soon!'
    when new.body ilike '%late%' then 'No problem, thanks for the heads up.'
    when new.body ilike '%cancel%' or new.body ilike '%resched%' then 'No worries. You can move it from your booking, and I''ll see the new time.'
    else 'Got your message! I looked over your record. Anything else I should know before your visit? (This is a sample provider replying automatically.)'
  end;
  v_prev := public.test_act_as(c.provider_id);
  perform public.send_message(c.id, v_reply);
  perform public.test_restore(v_prev);
  return new;
end $$;
create trigger messages_test_bot after insert on public.messages
  for each row execute function public.test_bot_message();

-- A sample provider "scans" the tester's check-in code and opens the record.
create function public.test_sample_scan(p_code text, p_provider uuid default '5a000000-0000-4000-8000-000000000001')
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_prev text;
  v_grant uuid;
  v_client uuid;
begin
  if v_me is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not public.testing_enabled() or not public.is_sample_account(p_provider) then
    raise exception 'testing_off: sample providers are only on the test project' using errcode = '42501';
  end if;
  v_prev := public.test_act_as(p_provider);
  select r.grant_id, r.client_id into v_grant, v_client from public.redeem_share_code(p_code) r;
  if v_client is distinct from v_me then
    perform public.test_restore(v_prev);
    raise exception 'that code is not yours' using errcode = '42501';
  end if;
  perform public.provider_read_record(v_grant);
  perform public.test_restore(v_prev);
  insert into public.test_seed_rows (owner_id, tbl, row_id) values (v_me, 'share_grants', v_grant) on conflict do nothing;
  return (select business_name from public.provider_profiles where user_id = p_provider);
end $$;

-- ---------- One tap: fill my account with sample data ----------
create function public.test_track(p_owner uuid, p_tbl text, p_id uuid) returns uuid
language sql security definer set search_path = '' as $$
  insert into public.test_seed_rows (owner_id, tbl, row_id) values (p_owner, p_tbl, p_id) on conflict do nothing returning row_id
$$;
revoke execute on function public.test_track(uuid, text, uuid) from public, anon, authenticated;

create function public.test_reset_sample_data() returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid());
begin
  if v_me is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not public.testing_enabled() then raise exception 'testing_off: sample data is only on the test project' using errcode = '42501'; end if;
  delete from public.conversations c where c.client_id = v_me and public.is_sample_account(c.provider_id);
  delete from public.appointments a where a.id in (select row_id from public.test_seed_rows where owner_id = v_me and tbl = 'appointments')
     or (a.client_id = v_me and public.is_sample_account(a.provider_id));
  delete from public.share_grants g where g.client_id = v_me and public.is_sample_account(g.provider_id);
  delete from public.record_entries e where e.id in (select row_id from public.test_seed_rows where owner_id = v_me and tbl = 'record_entries')
     or (e.client_id = v_me and public.is_sample_account(e.author_id));
  delete from public.journey_entries j where j.id in (select row_id from public.test_seed_rows where owner_id = v_me and tbl = 'journey_entries');
  delete from public.provider_clients p where p.id in (select row_id from public.test_seed_rows where owner_id = v_me and tbl = 'provider_clients');
  delete from public.services s where s.id in (select row_id from public.test_seed_rows where owner_id = v_me and tbl = 'services');
  delete from public.availability_rules r where r.id in (select row_id from public.test_seed_rows where owner_id = v_me and tbl = 'availability_rules');
  delete from public.test_seed_rows where owner_id = v_me;
end $$;

create function public.test_load_sample_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_naf uuid := '5a000000-0000-4000-8000-000000000001';
  v_retwist uuid;
  v_code text;
  v_grant uuid;
  v_prev text;
  v_slot timestamptz;
  v_conv uuid;
  v_name text;
  v_tz text;
  v_svc uuid;
  v_id uuid;
  v_pc uuid;
  i int;
  c record;
begin
  if v_me is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not public.testing_enabled() then raise exception 'testing_off: sample data is only on the test project' using errcode = '42501'; end if;
  if public.is_sample_account(v_me) then raise exception 'sample accounts cannot load sample data' using errcode = '42501'; end if;
  perform public.test_reset_sample_data();

  -- Both sides, so one person can switch between them.
  perform public.select_role('client');
  perform public.select_role('provider');
  v_name := coalesce((select nullif(btrim(display_name), '') from public.profiles where id = v_me), 'You');

  -- ----- Client side -----
  if not exists (select 1 from public.record_entries e join public.record_sections s on s.id = e.section_id where e.client_id = v_me and s.section_key = 'hair' and e.kind = 'profile' and e.archived_at is null) then
    perform public.test_track(v_me, 'record_entries', public.save_record_entry('hair', '{"texture":"4C","porosity":"High","density":"High","length_in":8.5,"scalp":"Sensitive"}'::jsonb, 'Sample data'));
  end if;
  if not exists (select 1 from public.record_entries e join public.record_sections s on s.id = e.section_id where e.client_id = v_me and s.section_key = 'locs_braids' and e.kind = 'profile' and e.archived_at is null) then
    perform public.test_track(v_me, 'record_entries', public.save_record_entry('locs_braids', '{"style":"Locs","method":"Interlocking","started":"2024-03-01","interval_weeks":6}'::jsonb, 'Sample data'));
  end if;
  if not exists (select 1 from public.record_entries e join public.record_sections s on s.id = e.section_id where e.client_id = v_me and s.section_key = 'sensitivities' and e.kind = 'profile' and e.archived_at is null) then
    perform public.test_track(v_me, 'record_entries', public.save_record_entry('sensitivities', '{"allergies":["Fragrance"],"tender_areas":"Tender front hairline. No tension at the temples."}'::jsonb, 'Sample data'));
  end if;
  for i in 1..3 loop
    insert into public.journey_entries (client_id, section_key, taken_on, length_in, note)
      values (v_me, 'hair', current_date - (i * 90), 8.5 - i * 0.25, case i when 1 then 'Wash day. Scalp a little itchy.' when 2 then 'Switched to low-tension retwists.' else 'Loc year one.' end)
      returning id into v_id;
    perform public.test_track(v_me, 'journey_entries', v_id);
  end loop;

  select id into v_retwist from public.services where provider_id = v_naf and name = 'Retwist';
  if v_retwist is null then raise exception 'sample providers are missing; run the test seed' using errcode = 'P0002'; end if;
  -- Two past visits with Nafeeza.
  for i in 1..2 loop
    v_slot := (date_trunc('day', now() at time zone 'America/Los_Angeles') - make_interval(days => i * 42) + interval '10 hours') at time zone 'America/Los_Angeles';
    insert into public.appointments (provider_id, client_id, client_name, service_id, service_name, starts_at, ends_at, blocked_until, status, created_by)
      values (v_naf, v_me, v_name, v_retwist, 'Retwist', v_slot, v_slot + interval '2 hours', v_slot + interval '2 hours', 'completed', v_me)
      returning id into v_id;
    perform public.test_track(v_me, 'appointments', v_id);
  end loop;

  -- Share with Nafeeza for 30 days; she opens the record and leaves a visit note.
  select s.code into v_code from public.issue_share_code(array['hair', 'locs_braids', 'sensitivities']::public.record_section_key[], false, '30d') s;
  v_prev := public.test_act_as(v_naf);
  select r.grant_id into v_grant from public.redeem_share_code(v_code) r;
  perform public.provider_save_visit_note(v_grant, 'locs_braids', '{"service":"Full retwist","summary":"Hairline is recovering well. Kept the temples low tension. Two thin locs at the nape to combine next time.","next_visit_weeks":6}'::jsonb);
  perform public.provider_read_record(v_grant);
  perform public.test_restore(v_prev);
  perform public.test_track(v_me, 'share_grants', v_grant);

  -- An upcoming booking (Nafeeza confirms it automatically) and a message thread.
  select b.starts_at into v_slot from public.bookable_slots(v_retwist, current_date + 3, 14) b order by b.starts_at limit 1;
  if v_slot is not null then
    perform public.test_track(v_me, 'appointments', (public.request_booking(v_retwist, v_slot, 'Sample booking')).id);
  end if;
  v_conv := public.open_conversation(v_naf, 'client');
  perform public.send_message(v_conv, 'Should I come in with it washed?');

  -- ----- Provider side -----
  update public.provider_profiles set business_name = coalesce(business_name, v_name || '''s Studio (test)') where user_id = v_me;
  v_tz := coalesce((select timezone from public.provider_profiles where user_id = v_me), 'America/Los_Angeles');
  select id into v_svc from public.services where provider_id = v_me and active order by sort limit 1;
  if v_svc is null then
    insert into public.services (provider_id, name, duration_minutes, price_cents, category) values (v_me, 'Silk press', 90, 8500, 'hair') returning id into v_svc;
    perform public.test_track(v_me, 'services', v_svc);
  end if;
  if not exists (select 1 from public.availability_rules where provider_id = v_me) then
    for i in 1..6 loop
      insert into public.availability_rules (provider_id, weekday, start_time, end_time) values (v_me, i, '09:00', '17:00') returning id into v_id;
      perform public.test_track(v_me, 'availability_rules', v_id);
    end loop;
  end if;
  i := 0;
  for c in select * from (values
    ('Jade Lewis (sample)', 'Prefers low heat. Tender scalp at the nape.', array['VIP', 'Curly'], 3),
    ('Marcus Reed (sample)', null, array['Barber'], 5),
    ('Tasha Green (sample)', 'Allergic to fragrance. Use the unscented line.', array['Color'], 9),
    ('Dre Coleman (sample)', null, array[]::text[], 6),
    ('Lena Park (sample)', 'Booked through the link.', array['New'], 2)
  ) as t(name, note, tags, weeks_ago)
  loop
    i := i + 1;
    insert into public.provider_clients (provider_id, display_name, source, private_note, tags, rebook_due_on)
      values (v_me, c.name, 'manual', c.note, c.tags, case when i in (1, 3) then current_date + i else null end)
      returning id into v_pc;
    perform public.test_track(v_me, 'provider_clients', v_pc);
    v_slot := (date_trunc('day', now() at time zone v_tz) - make_interval(days => c.weeks_ago * 7) + make_interval(hours => 9 + i)) at time zone v_tz;
    insert into public.appointments (provider_id, provider_client_id, client_name, service_id, service_name, starts_at, ends_at, blocked_until, status, created_by)
      select v_me, v_pc, c.name, s.id, s.name, v_slot, v_slot + make_interval(mins => s.duration_minutes), v_slot + make_interval(mins => s.duration_minutes), 'completed', v_me
      from public.services s where s.id = v_svc returning id into v_id;
    perform public.test_track(v_me, 'appointments', v_id);
    -- Two clients booked tomorrow, one waiting for approval in two days.
    if i <= 3 then
      v_slot := (date_trunc('day', now() at time zone v_tz) + make_interval(days => case when i = 3 then 2 else 1 end, hours => 8 + i * 3)) at time zone v_tz;
      begin
        insert into public.appointments (provider_id, provider_client_id, client_name, service_id, service_name, starts_at, ends_at, blocked_until, status, created_by)
          select v_me, v_pc, c.name, s.id, s.name, v_slot, v_slot + make_interval(mins => s.duration_minutes), v_slot + make_interval(mins => s.duration_minutes),
                 case when i = 3 then 'pending' else 'confirmed' end::public.appointment_status, case when i = 3 then null else v_me end
          from public.services s where s.id = v_svc returning id into v_id;
        perform public.test_track(v_me, 'appointments', v_id);
      exception when exclusion_violation then null; -- that time is already taken on the tester's calendar
      end;
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'upcoming_booking', v_slot is not null);
end $$;

revoke execute on function public.test_load_sample_data(), public.test_reset_sample_data(), public.test_sample_scan(text, uuid) from public, anon;
grant execute on function public.test_load_sample_data(), public.test_reset_sample_data(), public.test_sample_scan(text, uuid) to authenticated;

-- ---------- Feedback ("Report a problem"), for everyone ----------
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  screen text check (char_length(screen) <= 80),
  note text not null check (char_length(btrim(note)) between 1 and 1000),
  app_version text check (char_length(app_version) <= 60),
  platform text check (platform in ('ios', 'android', 'web')),
  status text not null default 'new' check (status in ('new', 'seen', 'fixed')),
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
create policy feedback_own on public.feedback for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.feedback from anon, authenticated;
grant select on public.feedback to authenticated;

create function public.submit_feedback(p_note text, p_screen text default null, p_app_version text default null, p_platform text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); v_id uuid;
begin
  if v_me is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if (select count(*) from public.feedback where user_id = v_me and created_at > now() - interval '1 day') >= 30 then
    raise exception 'rate_limited: that''s a lot of reports today. Try again tomorrow.' using errcode = '54000';
  end if;
  insert into public.feedback (user_id, screen, note, app_version, platform)
    values (v_me, left(p_screen, 80), btrim(p_note), left(p_app_version, 60), p_platform) returning id into v_id;
  return v_id;
end $$;

create function public.admin_list_feedback(p_status text default null)
returns table (id uuid, created_at timestamptz, display_name text, screen text, note text, app_version text, platform text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  return query select f.id, f.created_at, p.display_name, f.screen, f.note, f.app_version, f.platform, f.status
    from public.feedback f left join public.profiles p on p.id = f.user_id
    where p_status is null or f.status = p_status order by f.created_at desc limit 300;
end $$;

create function public.admin_set_feedback_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  if p_status not in ('new', 'seen', 'fixed') then raise exception 'unknown status' using errcode = '22023'; end if;
  update public.feedback set status = p_status where id = p_id;
end $$;

revoke execute on function public.submit_feedback(text, text, text, text), public.admin_list_feedback(text), public.admin_set_feedback_status(uuid, text) from public, anon;
grant execute on function public.submit_feedback(text, text, text, text), public.admin_list_feedback(text), public.admin_set_feedback_status(uuid, text) to authenticated;

-- The export covers feedback too (version 5 builds on version 4).
alter function public.export_my_data() rename to export_my_data_v4;
revoke execute on function public.export_my_data_v4() from public, anon, authenticated;
create function public.export_my_data()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v jsonb;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  v := public.export_my_data_v4();
  return v || jsonb_build_object('version', 5, 'feedback', coalesce((
    select jsonb_agg(jsonb_build_object('screen', f.screen, 'note', f.note, 'status', f.status, 'created_at', f.created_at) order by f.created_at)
    from public.feedback f where f.user_id = v_uid), '[]'::jsonb));
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
