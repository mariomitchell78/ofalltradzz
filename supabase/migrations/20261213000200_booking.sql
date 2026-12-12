-- Phase 3, slice 3: booking with no payment.
-- Double booking is impossible: an exclusion constraint rejects any two live
-- appointments for one provider whose blocked ranges (time plus buffer) overlap.

create extension if not exists btree_gist with schema extensions;

-- Blocking is used by booking and messaging: a blocked person cannot book or message the blocker.
create table public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.user_blocks enable row level security;
create policy user_blocks_own on public.user_blocks
  for all to authenticated
  using (blocker_id = (select auth.uid()))
  with check (blocker_id = (select auth.uid()));
revoke all on public.user_blocks from anon, authenticated;
grant select, insert (blocker_id, blocked_id), delete on public.user_blocks to authenticated;

create function public.is_blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_blocks
                 where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a))
$$;
revoke execute on function public.is_blocked_between(uuid, uuid) from public, anon;
grant execute on function public.is_blocked_between(uuid, uuid) to authenticated;

create type public.appointment_status as enum ('pending', 'confirmed', 'declined', 'cancelled', 'completed', 'no_show');

alter table public.provider_clients drop constraint if exists provider_clients_source_check;
alter table public.provider_clients add constraint provider_clients_source_check check (source in ('import', 'manual', 'invite', 'booking'));

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  client_id uuid references public.profiles (id) on delete set null,
  provider_client_id uuid references public.provider_clients (id) on delete set null,
  client_name text not null check (char_length(client_name) between 1 and 120),
  service_id uuid references public.services (id) on delete set null,
  service_name text not null check (char_length(service_name) between 1 and 80),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  blocked_until timestamptz not null,
  status public.appointment_status not null,
  client_note text check (char_length(client_note) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  cancelled_by uuid references public.profiles (id) on delete set null,
  cancel_reason text check (char_length(cancel_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_at < ends_at and ends_at <= blocked_until),
  constraint appointments_no_overlap exclude using gist (
    provider_id with =,
    tstzrange(starts_at, blocked_until) with &&
  ) where (status in ('pending', 'confirmed'))
);
create index appointments_provider_idx on public.appointments (provider_id, starts_at);
create index appointments_client_idx on public.appointments (client_id, starts_at);

create table public.appointment_status_history (
  id bigint generated always as identity primary key,
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  status public.appointment_status not null,
  starts_at timestamptz not null,
  changed_by uuid references public.profiles (id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index appointment_status_history_idx on public.appointment_status_history (appointment_id, id);

create function public.log_appointment_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status or new.starts_at is distinct from old.starts_at then
    insert into public.appointment_status_history (appointment_id, status, starts_at, changed_by, note)
    values (new.id, new.status, new.starts_at, (select auth.uid()), new.cancel_reason);
  end if;
  return new;
end $$;
-- AFTER for the history row (needs the appointment to exist); updated_at is set by a BEFORE trigger.
create function public.touch_appointment() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger appointments_touch before update on public.appointments for each row execute function public.touch_appointment();
create trigger appointments_history after insert or update on public.appointments for each row execute function public.log_appointment_change();

create function public.block_history_changes() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.appointments where id = old.appointment_id) then
    return old; -- cascade from a deleted appointment
  end if;
  if tg_op = 'UPDATE' and new.changed_by is null and old.changed_by is not null
     and (new.id, new.appointment_id, new.status, new.starts_at, new.note) is not distinct from (old.id, old.appointment_id, old.status, old.starts_at, old.note) then
    return new; -- account deletion nulls the author
  end if;
  raise exception 'appointment history is append-only' using errcode = '42501';
end $$;
create trigger appointment_status_history_append_only before update or delete on public.appointment_status_history
  for each row execute function public.block_history_changes();

alter table public.appointments enable row level security;
alter table public.appointment_status_history enable row level security;
create policy appointments_select on public.appointments
  for select to authenticated
  using (client_id = (select auth.uid()) or provider_id = (select auth.uid()) or public.is_staff());
create policy appointment_history_select on public.appointment_status_history
  for select to authenticated
  using (exists (select 1 from public.appointments a where a.id = appointment_id
                 and (a.client_id = (select auth.uid()) or a.provider_id = (select auth.uid()) or public.is_staff())));
revoke all on public.appointments, public.appointment_status_history from anon, authenticated;
grant select on public.appointments, public.appointment_status_history to authenticated;
-- No write grants: every change goes through the functions below.

-- ---------- Open times ----------
-- Times are generated every 15 minutes inside the provider's weekly hours, in
-- their time zone, skipping time off, live appointments (with buffers), the
-- minimum notice and anything past the booking window.
create function public.bookable_slots(p_service uuid, p_from date, p_days int default 14, p_ignore uuid default null)
returns table (starts_at timestamptz, ends_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.services;
  p public.provider_profiles;
begin
  select * into s from public.services where id = p_service and active;
  if not found then return; end if;
  select * into p from public.provider_profiles where user_id = s.provider_id;
  if not (p.is_public or p.user_id = (select auth.uid())) then return; end if;

  return query
  with days as (
    select (p_from + g)::date as d
    from generate_series(0, least(greatest(p_days, 1), 31) - 1) g
  ),
  windows as (
    select (dd.d + r.start_time) at time zone p.timezone as w_start,
           (dd.d + r.end_time) at time zone p.timezone as w_end
    from days dd
    join public.availability_rules r on r.provider_id = p.user_id and r.weekday = extract(dow from dd.d)
  ),
  candidates as (
    select t as c_start, t + make_interval(mins => s.duration_minutes) as c_end,
           t + make_interval(mins => s.duration_minutes + s.buffer_minutes) as c_block
    from windows w,
         generate_series(w.w_start, w.w_end - make_interval(mins => s.duration_minutes), interval '15 minutes') t
  )
  select c.c_start, c.c_end
  from candidates c
  where c.c_start >= now() + make_interval(mins => p.min_notice_minutes)
    and c.c_start <= now() + make_interval(days => p.booking_window_days)
    and not exists (
      select 1 from public.appointments a
      where a.provider_id = p.user_id and a.status in ('pending', 'confirmed')
        and a.id is distinct from p_ignore
        and tstzrange(a.starts_at, a.blocked_until) && tstzrange(c.c_start, c.c_block))
    and not exists (
      select 1 from public.time_off o
      where o.provider_id = p.user_id and tstzrange(o.starts_at, o.ends_at) && tstzrange(c.c_start, c.c_end))
  order by c.c_start;
end;
$$;
revoke execute on function public.bookable_slots(uuid, date, int, uuid) from public;
grant execute on function public.bookable_slots(uuid, date, int, uuid) to anon, authenticated;

-- ---------- Booking functions ----------
create function public.booking_slot_ok(p_service uuid, p_starts timestamptz, p_ignore uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bookable_slots(p_service, ((p_starts at time zone 'UTC')::date - 1), 3, p_ignore) b
    where b.starts_at = p_starts)
$$;
revoke execute on function public.booking_slot_ok(uuid, timestamptz, uuid) from public, anon, authenticated;

create function public.request_booking(p_service uuid, p_starts_at timestamptz, p_note text default null)
returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  s public.services;
  p public.provider_profiles;
  v_name text;
  v_pc uuid;
  a public.appointments;
begin
  if v_uid is null or not public.has_app_role('client') then
    raise exception 'sign in as a client to book' using errcode = '42501';
  end if;
  select * into s from public.services where id = p_service and active;
  if not found then raise exception 'that service is not available' using errcode = 'P0002'; end if;
  if s.provider_id = v_uid then raise exception 'you cannot book yourself' using errcode = '42501'; end if;
  select * into p from public.provider_profiles where user_id = s.provider_id and is_public;
  if not found then raise exception 'that provider is not taking bookings' using errcode = 'P0002'; end if;
  if exists (select 1 from public.user_blocks b where (b.blocker_id = s.provider_id and b.blocked_id = v_uid)) then
    raise exception 'that provider is not taking bookings' using errcode = 'P0002';
  end if;
  if not public.booking_slot_ok(p_service, p_starts_at) then
    raise exception 'slot_taken: that time is no longer open' using errcode = 'P0001';
  end if;

  select coalesce(display_name, 'Client') into v_name from public.profiles where id = v_uid;
  select id into v_pc from public.provider_clients where provider_id = s.provider_id and client_id = v_uid limit 1;
  if v_pc is null then
    insert into public.provider_clients (provider_id, display_name, source, client_id)
    values (s.provider_id, v_name, 'booking', v_uid) returning id into v_pc;
  end if;

  begin
    insert into public.appointments (provider_id, client_id, provider_client_id, client_name, service_id, service_name,
      starts_at, ends_at, blocked_until, status, client_note, created_by)
    values (s.provider_id, v_uid, v_pc, v_name, s.id, s.name, p_starts_at,
      p_starts_at + make_interval(mins => s.duration_minutes),
      p_starts_at + make_interval(mins => s.duration_minutes + s.buffer_minutes),
      (case when p.instant_book then 'confirmed' else 'pending' end)::public.appointment_status, nullif(btrim(p_note), ''), v_uid)
    returning * into a;
  exception when exclusion_violation then
    raise exception 'slot_taken: that time is no longer open' using errcode = 'P0001';
  end;
  return a;
end;
$$;

-- Providers book clients from their own list, at any free time (hours not enforced).
create function public.provider_book(p_provider_client uuid, p_service uuid, p_starts_at timestamptz, p_note text default null)
returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  s public.services;
  pc public.provider_clients;
  a public.appointments;
begin
  if v_uid is null or not public.has_app_role('provider') then
    raise exception 'only providers can do this' using errcode = '42501';
  end if;
  select * into s from public.services where id = p_service and provider_id = v_uid;
  if not found then raise exception 'that service is not yours' using errcode = 'P0002'; end if;
  select * into pc from public.provider_clients where id = p_provider_client and provider_id = v_uid;
  if not found then raise exception 'that client is not on your list' using errcode = 'P0002'; end if;
  begin
    insert into public.appointments (provider_id, client_id, provider_client_id, client_name, service_id, service_name,
      starts_at, ends_at, blocked_until, status, client_note, created_by)
    values (v_uid, pc.client_id, pc.id, pc.display_name, s.id, s.name, p_starts_at,
      p_starts_at + make_interval(mins => s.duration_minutes),
      p_starts_at + make_interval(mins => s.duration_minutes + s.buffer_minutes),
      'confirmed', nullif(btrim(p_note), ''), v_uid)
    returning * into a;
  exception when exclusion_violation then
    raise exception 'slot_taken: that time overlaps another appointment' using errcode = 'P0001';
  end;
  return a;
end;
$$;

create function public.respond_booking(p_id uuid, p_accept boolean)
returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.appointments;
begin
  update public.appointments
     set status = case when p_accept then 'confirmed'::public.appointment_status else 'declined'::public.appointment_status end
   where id = p_id and provider_id = (select auth.uid()) and status = 'pending'
  returning * into a;
  if not found then raise exception 'that request is not waiting on you' using errcode = 'P0002'; end if;
  return a;
end;
$$;

create function public.cancel_booking(p_id uuid, p_reason text default null)
returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  a public.appointments;
begin
  update public.appointments
     set status = 'cancelled', cancelled_by = v_uid, cancel_reason = nullif(btrim(p_reason), '')
   where id = p_id and (client_id = v_uid or provider_id = v_uid)
     and status in ('pending', 'confirmed') and starts_at > now()
  returning * into a;
  if not found then raise exception 'that appointment cannot be cancelled' using errcode = 'P0002'; end if;
  return a;
end;
$$;

-- Clients move to another open time (back to pending unless instant booking).
-- Providers move to any free time and the appointment stays confirmed.
create function public.reschedule_booking(p_id uuid, p_starts_at timestamptz)
returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  a public.appointments;
  s public.services;
  v_instant boolean;
  v_dur int;
  v_buf int;
begin
  select * into a from public.appointments
   where id = p_id and (client_id = v_uid or provider_id = v_uid) and status in ('pending', 'confirmed') and starts_at > now();
  if not found then raise exception 'that appointment cannot be moved' using errcode = 'P0002'; end if;
  select * into s from public.services where id = a.service_id;
  v_dur := extract(epoch from (a.ends_at - a.starts_at)) / 60;
  v_buf := extract(epoch from (a.blocked_until - a.ends_at)) / 60;
  if a.client_id = v_uid and a.provider_id <> v_uid then
    if s.id is null or not public.booking_slot_ok(s.id, p_starts_at, a.id) then
      raise exception 'slot_taken: that time is no longer open' using errcode = 'P0001';
    end if;
    select instant_book into v_instant from public.provider_profiles where user_id = a.provider_id;
  else
    v_instant := true;
  end if;
  begin
    update public.appointments
       set starts_at = p_starts_at,
           ends_at = p_starts_at + make_interval(mins => v_dur),
           blocked_until = p_starts_at + make_interval(mins => v_dur + v_buf),
           status = case when v_instant then 'confirmed'::public.appointment_status else 'pending'::public.appointment_status end
     where id = p_id
    returning * into a;
  exception when exclusion_violation then
    raise exception 'slot_taken: that time overlaps another appointment' using errcode = 'P0001';
  end;
  return a;
end;
$$;

-- Providers close out an appointment once its day has come.
create function public.finish_booking(p_id uuid, p_status public.appointment_status)
returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.appointments;
begin
  if p_status not in ('completed', 'no_show') then
    raise exception 'finish as completed or no_show' using errcode = '22023';
  end if;
  update public.appointments set status = p_status
   where id = p_id and provider_id = (select auth.uid()) and status = 'confirmed'
     and starts_at < now() + interval '24 hours'
  returning * into a;
  if not found then raise exception 'that appointment cannot be finished yet' using errcode = 'P0002'; end if;
  return a;
end;
$$;

-- Names for the people on an appointment, without opening profiles to everyone.
create function public.appointment_people(p_ids uuid[])
returns table (appointment_id uuid, provider_name text, client_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, coalesce(pp.business_name, pr.display_name, 'Provider'), a.client_name
  from public.appointments a
  join public.provider_profiles pp on pp.user_id = a.provider_id
  join public.profiles pr on pr.id = a.provider_id
  where a.id = any (p_ids)
    and (a.client_id = (select auth.uid()) or a.provider_id = (select auth.uid()) or public.is_staff())
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'request_booking(uuid, timestamptz, text)', 'provider_book(uuid, uuid, timestamptz, text)',
    'respond_booking(uuid, boolean)', 'cancel_booking(uuid, text)', 'reschedule_booking(uuid, timestamptz)',
    'finish_booking(uuid, public.appointment_status)', 'appointment_people(uuid[])'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
