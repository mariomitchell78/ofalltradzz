-- Rio's decisions (2026-12-13):
-- 1. "The record goes with you": when a client books, they can share their record
--    with that provider in the same step (on by default in the app, their choice).
--    The share is tied to the booking: it lasts until 12 hours after the visit,
--    follows the visit if it moves, and ends if the visit is cancelled or declined.
--    The client can stop it any time, as with any share.
-- 2. The studio address shows only once a booking is confirmed (not while pending).

alter table public.access_logs drop constraint access_logs_action_check;
alter table public.access_logs add constraint access_logs_action_check
  check (action in ('redeem', 'share_booking', 'view_record', 'view_photos', 'add_note', 'revoke'));

alter table public.share_grants add column appointment_id uuid references public.appointments (id) on delete set null;
create index share_grants_appointment_id_idx on public.share_grants (appointment_id);

create or replace function public.share_record_for_booking(p_appointment uuid, p_sections public.record_section_key[], p_include_photos boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  a public.appointments;
  v_grant uuid;
  v_sections public.record_section_key[] := (select array_agg(distinct s) from unnest(p_sections) s);
begin
  select * into a from public.appointments where id = p_appointment;
  if a.id is null or a.client_id is distinct from v_uid then
    raise exception 'not your appointment' using errcode = '42501';
  end if;
  if a.status not in ('pending', 'confirmed') or a.ends_at <= now() then
    raise exception 'only an upcoming booking can carry your record' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(v_sections), 0) = 0 then
    raise exception 'pick at least one section to share' using errcode = '22023';
  end if;

  select g.id into v_grant from public.share_grants g
    where g.appointment_id = a.id and g.client_id = v_uid and g.revoked_at is null;
  if v_grant is null then
    insert into public.share_grants (client_id, provider_id, include_photos, duration, expires_at, appointment_id)
      values (v_uid, a.provider_id, coalesce(p_include_photos, false), 'visit', a.ends_at + interval '12 hours', a.id)
      returning id into v_grant;
  else
    update public.share_grants set include_photos = coalesce(p_include_photos, false), expires_at = a.ends_at + interval '12 hours' where id = v_grant;
    delete from public.share_grant_sections where grant_id = v_grant;
  end if;
  insert into public.share_grant_sections (grant_id, section_key) select v_grant, unnest(v_sections);
  insert into public.access_logs (grant_id, client_id, provider_id, action, sections)
    values (v_grant, v_uid, a.provider_id, 'share_booking', v_sections);
  return v_grant;
end $$;
revoke execute on function public.share_record_for_booking(uuid, public.record_section_key[], boolean) from public, anon;
grant execute on function public.share_record_for_booking(uuid, public.record_section_key[], boolean) to authenticated;

-- The booking's share follows the visit.
create or replace function public.sync_booking_share()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('cancelled', 'declined') and old.status is distinct from new.status then
    insert into public.access_logs (grant_id, client_id, provider_id, action, sections)
      select g.id, g.client_id, g.provider_id, 'revoke', '{}' from public.share_grants g
      where g.appointment_id = new.id and g.revoked_at is null;
    update public.share_grants set revoked_at = now() where appointment_id = new.id and revoked_at is null;
  elsif new.ends_at is distinct from old.ends_at then
    update public.share_grants set expires_at = greatest(new.ends_at + interval '12 hours', starts_at + interval '1 minute')
      where appointment_id = new.id and revoked_at is null;
  end if;
  return new;
end $$;
revoke execute on function public.sync_booking_share() from public, anon, authenticated;
create trigger appointments_sync_booking_share after update of status, ends_at on public.appointments
  for each row execute function public.sync_booking_share();

-- Address only for a confirmed, upcoming (or just finished) visit.
create or replace function public.appointment_details(p_appointment uuid)
returns table (address_line text, arrival_note text, prep_note text, client_confirmed_at timestamptz, record_shared boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); a public.appointments;
begin
  select * into a from public.appointments where id = p_appointment;
  if a.id is null or (a.client_id is distinct from v_uid and a.provider_id is distinct from v_uid) then
    raise exception 'not your appointment' using errcode = '42501';
  end if;
  return query select
    case when a.status = 'confirmed' and a.ends_at > now() - interval '1 day' then pp.address_line end,
    pp.arrival_note, s.prep_note, a.client_confirmed_at,
    exists (select 1 from public.share_grants g where g.client_id = a.client_id and g.provider_id = a.provider_id
            and g.revoked_at is null and (g.expires_at is null or g.expires_at > now()))
  from public.provider_profiles pp left join public.services s on s.id = a.service_id
  where pp.user_id = a.provider_id;
end $$;
