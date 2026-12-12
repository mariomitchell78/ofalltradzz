-- Phase 3, slices 1 and 2: provider profile, services, weekly hours, time off,
-- and the open-times function that booking uses.

-- ---------- Profile ----------
alter table public.provider_profiles
  add column specialties public.record_section_key[] not null default '{}',
  add column cancellation_policy text check (char_length(cancellation_policy) <= 1000),
  add column timezone text not null default 'America/Los_Angeles',
  add column instant_book boolean not null default false,
  add column min_notice_minutes int not null default 120 check (min_notice_minutes between 0 and 10080),
  add column booking_window_days int not null default 60 check (booking_window_days between 1 and 365),
  add column verified_at timestamptz,
  add column verified_by uuid references public.profiles (id) on delete set null;

-- A time zone name must be one Postgres knows, or every slot would be wrong.
create function public.valid_timezone(p text) returns boolean
language sql immutable set search_path = '' as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = p)
$$;
alter table public.provider_profiles
  add constraint provider_profiles_timezone_valid check (public.valid_timezone(timezone));

-- Providers edit their own profile, but never their verification. Staff set it
-- through admin_set_verified (slice 8).
grant update (specialties, cancellation_policy, timezone, instant_book, min_notice_minutes, booking_window_days)
  on public.provider_profiles to authenticated;

-- ---------- Services ----------
create table public.services (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text check (char_length(description) <= 500),
  category public.record_section_key,
  duration_minutes int not null check (duration_minutes between 5 and 600),
  buffer_minutes int not null default 0 check (buffer_minutes between 0 and 120),
  price_cents int check (price_cents between 0 and 10000000),
  price_from boolean not null default false,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index services_provider_idx on public.services (provider_id, sort);
alter table public.services enable row level security;

create policy services_select on public.services
  for select to anon, authenticated
  using (
    provider_id = (select auth.uid())
    or public.is_staff()
    or (active and exists (select 1 from public.provider_profiles p where p.user_id = provider_id and p.is_public))
  );
create policy services_insert_own on public.services
  for insert to authenticated
  with check (provider_id = (select auth.uid()) and public.has_app_role('provider'));
create policy services_update_own on public.services
  for update to authenticated
  using (provider_id = (select auth.uid()))
  with check (provider_id = (select auth.uid()));
create policy services_delete_own on public.services
  for delete to authenticated
  using (provider_id = (select auth.uid()));

revoke all on public.services from anon, authenticated;
grant select on public.services to anon, authenticated;
grant insert (provider_id, name, description, category, duration_minutes, buffer_minutes, price_cents, price_from, active, sort),
  update (name, description, category, duration_minutes, buffer_minutes, price_cents, price_from, active, sort, updated_at),
  delete on public.services to authenticated;

-- ---------- Weekly hours and time off ----------
create table public.availability_rules (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  start_time time not null,
  end_time time not null,
  check (start_time < end_time)
);
create index availability_rules_provider_idx on public.availability_rules (provider_id, weekday);

create table public.time_off (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text check (char_length(note) <= 200),
  check (starts_at < ends_at)
);
create index time_off_provider_idx on public.time_off (provider_id, starts_at);

alter table public.availability_rules enable row level security;
alter table public.time_off enable row level security;
create policy availability_rules_own on public.availability_rules
  for all to authenticated
  using (provider_id = (select auth.uid()))
  with check (provider_id = (select auth.uid()) and public.has_app_role('provider'));
create policy time_off_own on public.time_off
  for all to authenticated
  using (provider_id = (select auth.uid()))
  with check (provider_id = (select auth.uid()) and public.has_app_role('provider'));
revoke all on public.availability_rules, public.time_off from anon, authenticated;
grant select, insert, update, delete on public.availability_rules, public.time_off to authenticated;

-- Replace all weekly hours at once, so the editor never leaves a half-saved week.
create function public.set_weekly_hours(p_rules jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.has_app_role('provider') then
    raise exception 'only providers can set hours' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rules) <> 'array' or jsonb_array_length(p_rules) > 50 then
    raise exception 'hours must be a list of at most 50 blocks' using errcode = '22023';
  end if;
  delete from public.availability_rules where provider_id = v_uid;
  insert into public.availability_rules (provider_id, weekday, start_time, end_time)
  select v_uid, (r ->> 'weekday')::smallint, (r ->> 'start')::time, (r ->> 'end')::time
  from jsonb_array_elements(p_rules) r;
end;
$$;
revoke execute on function public.set_weekly_hours(jsonb) from public, anon;
grant execute on function public.set_weekly_hours(jsonb) to authenticated;
