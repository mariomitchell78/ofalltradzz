-- Phase 6 slice B: license submission for the verified badge (prototype "Verify") and the
-- visit reminder details (prototype "Reminder": I'll be there, directions, before you go).
--
-- License photos sit in a private bucket that only the provider and staff can read. Admins
-- approve or reject a submission; approval sets the verified badge and is audited.
-- The studio address is shown only to clients with an upcoming booking, so home-based
-- providers don't publish where they live.

-- ---------- License submissions ----------
create table public.license_submissions (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  state text not null check (char_length(btrim(state)) between 2 and 40),
  license_type text not null check (char_length(btrim(license_type)) between 2 and 80),
  license_number text not null check (char_length(btrim(license_number)) between 2 and 40),
  photo_path text check (photo_path is null or photo_path like provider_id::text || '/%'),
  insured boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  staff_note text check (char_length(staff_note) <= 300),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index license_submissions_one_pending on public.license_submissions (provider_id) where status = 'pending';
alter table public.license_submissions enable row level security;
revoke all on public.license_submissions from anon, authenticated;
create policy license_own_read on public.license_submissions for select to authenticated
  using (provider_id = (select auth.uid()));
grant select on public.license_submissions to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('licenses', 'licenses', false, 10485760, '{image/jpeg}')
on conflict (id) do nothing;
create policy licenses_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'licenses' and (storage.foldername(name))[1] = (select auth.uid())::text and public.has_app_role('provider'));
create policy licenses_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'licenses' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_staff()));
create policy licenses_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'licenses' and (storage.foldername(name))[1] = (select auth.uid())::text);

create function public.submit_license(p_state text, p_type text, p_number text, p_photo_path text default null, p_insured boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.provider_profiles where user_id = v_uid) then raise exception 'providers only' using errcode = '42501'; end if;
  if exists (select 1 from public.license_submissions where provider_id = v_uid and status = 'pending') then
    raise exception 'license_pending: we are already checking your license' using errcode = 'P0001';
  end if;
  insert into public.license_submissions (provider_id, state, license_type, license_number, photo_path, insured)
    values (v_uid, btrim(p_state), btrim(p_type), upper(btrim(p_number)), nullif(p_photo_path, ''), coalesce(p_insured, false))
  returning id into v_id;
  return v_id;
end $$;

create function public.admin_list_license_submissions(p_status text default 'pending')
returns table (id uuid, provider_id uuid, business_name text, display_name text, state text, license_type text, license_number text,
               photo_path text, insured boolean, status text, staff_note text, created_at timestamptz, verified boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  return query select s.id, s.provider_id, pp.business_name, p.display_name, s.state, s.license_type, s.license_number,
                      s.photo_path, s.insured, s.status, s.staff_note, s.created_at, pp.verified_at is not null
    from public.license_submissions s join public.provider_profiles pp on pp.user_id = s.provider_id
    left join public.profiles p on p.id = s.provider_id
    where p_status is null or s.status = p_status order by s.created_at limit 300;
end $$;

-- Admins only (same as admin_set_verified). Approval sets the badge; both outcomes are audited.
create function public.admin_review_license(p_id uuid, p_approve boolean, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); s public.license_submissions;
begin
  if not public.has_app_role('admin') then raise exception 'admins only' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'a note is required' using errcode = '22023'; end if;
  select * into s from public.license_submissions where id = p_id for update;
  if s.id is null or s.status <> 'pending' then raise exception 'not pending' using errcode = 'P0002'; end if;
  update public.license_submissions set status = case when p_approve then 'approved' else 'rejected' end,
    staff_note = btrim(p_note), reviewed_by = v_uid, reviewed_at = now() where id = p_id;
  if p_approve then
    perform public.admin_set_verified(s.provider_id, true, 'License checked: ' || btrim(p_note));
  else
    insert into public.admin_audit_logs (actor_id, action, target_table, target_id, reason)
      values (v_uid, 'license.reject', 'license_submissions', p_id::text, btrim(p_note));
  end if;
end $$;

revoke execute on function public.submit_license(text, text, text, text, boolean), public.admin_list_license_submissions(text),
  public.admin_review_license(uuid, boolean, text) from public, anon;
grant execute on function public.submit_license(text, text, text, text, boolean), public.admin_list_license_submissions(text),
  public.admin_review_license(uuid, boolean, text) to authenticated;

-- ---------- Reminder: address, prep notes and "I'll be there" ----------
alter table public.provider_profiles add column address_line text check (char_length(address_line) <= 200),
  add column arrival_note text check (char_length(arrival_note) <= 200);
grant update (address_line, arrival_note) on public.provider_profiles to authenticated;
-- The address is private on the profile row: column grants hide it from everyone, and the
-- function below gives it to booked clients and to the provider.
revoke select on public.provider_profiles from anon, authenticated;
grant select (user_id, business_name, bio, city, region, country, is_public, created_at, updated_at, specialties, cancellation_policy,
              timezone, instant_book, min_notice_minutes, booking_window_days, verified_at, verified_by, handle, started_year)
  on public.provider_profiles to anon, authenticated;

alter table public.services add column prep_note text check (char_length(prep_note) <= 300);
grant insert (prep_note), update (prep_note) on public.services to authenticated;

alter table public.appointments add column client_confirmed_at timestamptz;

create function public.appointment_details(p_appointment uuid)
returns table (address_line text, arrival_note text, prep_note text, client_confirmed_at timestamptz, record_shared boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); a public.appointments;
begin
  select * into a from public.appointments where id = p_appointment;
  if a.id is null or (a.client_id is distinct from v_uid and a.provider_id is distinct from v_uid) then
    raise exception 'not your appointment' using errcode = '42501';
  end if;
  return query select
    case when a.status in ('pending', 'confirmed') and a.ends_at > now() - interval '1 day' then pp.address_line end,
    pp.arrival_note, s.prep_note, a.client_confirmed_at,
    exists (select 1 from public.share_grants g where g.client_id = a.client_id and g.provider_id = a.provider_id
            and g.revoked_at is null and (g.expires_at is null or g.expires_at > now()))
  from public.provider_profiles pp left join public.services s on s.id = a.service_id
  where pp.user_id = a.provider_id;
end $$;

create function public.my_studio_details()
returns table (address_line text, arrival_note text)
language sql stable security definer set search_path = '' as $$
  select address_line, arrival_note from public.provider_profiles where user_id = (select auth.uid());
$$;

create function public.confirm_attendance(p_appointment uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.appointments set client_confirmed_at = now()
  where id = p_appointment and client_id = (select auth.uid()) and status = 'confirmed' and starts_at > now();
  if not found then raise exception 'not_confirmable: only an upcoming confirmed visit can be confirmed' using errcode = 'P0001'; end if;
end $$;

revoke execute on function public.appointment_details(uuid), public.my_studio_details(), public.confirm_attendance(uuid) from public, anon;
grant execute on function public.appointment_details(uuid), public.my_studio_details(), public.confirm_attendance(uuid) to authenticated;

-- Moving a visit clears the old "I'll be there".
create function public.clear_attendance_on_move()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.starts_at is distinct from old.starts_at then new.client_confirmed_at := null; end if;
  return new;
end $$;
revoke execute on function public.clear_attendance_on_move() from public, anon, authenticated;
create trigger appointments_clear_attendance before update of starts_at on public.appointments
  for each row execute function public.clear_attendance_on_move();

-- ---------- Export version 7: license submissions ----------
alter function public.export_my_data() rename to export_my_data_v6;
revoke execute on function public.export_my_data_v6() from public, anon, authenticated;
create function public.export_my_data()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return public.export_my_data_v6() || jsonb_build_object(
    'version', 7,
    'license_submissions', coalesce((select jsonb_agg(jsonb_build_object('state', s.state, 'license_type', s.license_type, 'license_number', s.license_number,
        'photo_path', s.photo_path, 'insured', s.insured, 'status', s.status, 'staff_note', s.staff_note, 'created_at', s.created_at) order by s.created_at)
      from public.license_submissions s where s.provider_id = v_uid), '[]'::jsonb),
    'studio_details', (select jsonb_build_object('address_line', pp.address_line, 'arrival_note', pp.arrival_note) from public.provider_profiles pp where pp.user_id = v_uid));
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- Test project only: give the sample providers an address and prep notes (no-op elsewhere,
-- because sample accounts exist only where the test seed ran). seed.sql repeats this.
update public.provider_profiles set address_line = '100 Sample Street, Las Vegas, NV (sample)', arrival_note = 'Sample data: parking in back'
  where user_id in (select user_id from public.test_sample_accounts);
update public.services set prep_note = 'Come with hair washed and fully dry.'
  where provider_id in (select user_id from public.test_sample_accounts) and name in ('Retwist', 'Interlocking maintenance', 'Silk press', 'Knotless braids');
