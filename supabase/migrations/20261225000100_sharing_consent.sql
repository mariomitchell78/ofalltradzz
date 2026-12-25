-- Round 1 QA (2026-12-25): say exactly what a share belongs to and why it ended.
--
-- OFT-002: client_list_grants() now returns the booking a share was made for, so the app can
--   tell "shared for this visit" apart from access the provider already had.
-- OFT-003: access that ends because a visit was cancelled or declined gets its own action.
--   'revoke' now only means the client turned it off.
--
-- Nothing is rewritten: access_logs stays append-only. Rows logged as 'revoke' before this
-- migration are explained when they are read, by client_access_log().

alter table public.access_logs drop constraint access_logs_action_check;
alter table public.access_logs add constraint access_logs_action_check
  check (action in ('redeem', 'share_booking', 'view_record', 'view_photos', 'add_note', 'revoke', 'revoke_visit_cancelled', 'revoke_visit_declined'));

create or replace function public.sync_booking_share()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('cancelled', 'declined') and old.status is distinct from new.status then
    insert into public.access_logs (grant_id, client_id, provider_id, action, sections)
      select g.id, g.client_id, g.provider_id, 'revoke_visit_' || new.status::text, '{}' from public.share_grants g
      where g.appointment_id = new.id and g.revoked_at is null;
    update public.share_grants set revoked_at = now() where appointment_id = new.id and revoked_at is null;
  elsif new.ends_at is distinct from old.ends_at then
    update public.share_grants set expires_at = greatest(new.ends_at + interval '12 hours', starts_at + interval '1 minute')
      where appointment_id = new.id and revoked_at is null;
  end if;
  return new;
end $$;

-- Client: their access history. An older 'revoke' row is automatic when the visit's own
-- history shows it was cancelled or declined in the same transaction (now() is fixed for a
-- transaction, so the two timestamps are identical; a tap on "Turn off access" never matches).
create function public.client_access_log(p_limit int default 200)
returns table (id bigint, grant_id uuid, provider_id uuid, action text, sections public.record_section_key[], created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.grant_id, l.provider_id,
         case when l.action = 'revoke' then coalesce((
           select 'revoke_visit_' || h.status::text
           from public.share_grants g
           join public.appointment_status_history h on h.appointment_id = g.appointment_id
           where g.id = l.grant_id and h.status in ('cancelled', 'declined') and h.created_at = l.created_at
           limit 1), l.action) else l.action end,
         l.sections, l.created_at
  from public.access_logs l
  where l.client_id = (select auth.uid())
  order by l.created_at desc, l.id desc
  limit least(greatest(p_limit, 1), 500);
$$;
revoke execute on function public.client_access_log(int) from public, anon;
grant execute on function public.client_access_log(int) to authenticated;

drop function public.client_list_grants();
create function public.client_list_grants()
returns table (
  grant_id uuid, provider_id uuid, provider_name text, business_name text, sections public.record_section_key[],
  include_photos boolean, duration public.share_duration, starts_at timestamptz, expires_at timestamptz,
  revoked_at timestamptz, is_active boolean, last_viewed_at timestamptz, view_count bigint,
  appointment_id uuid, visit_service text, visit_starts_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.provider_id, p.display_name, pp.business_name,
         (select array_agg(s.section_key order by s.section_key) from public.share_grant_sections s where s.grant_id = g.id),
         g.include_photos, g.duration, g.starts_at, g.expires_at, g.revoked_at,
         g.revoked_at is null and (g.expires_at is null or g.expires_at > now()),
         (select max(l.created_at) from public.access_logs l where l.grant_id = g.id and l.action = 'view_record'),
         (select count(*) from public.access_logs l where l.grant_id = g.id and l.action = 'view_record'),
         g.appointment_id, a.service_name, a.starts_at
  from public.share_grants g
  join public.profiles p on p.id = g.provider_id
  left join public.provider_profiles pp on pp.user_id = g.provider_id
  left join public.appointments a on a.id = g.appointment_id
  where g.client_id = (select auth.uid())
  order by g.created_at desc;
$$;
revoke execute on function public.client_list_grants() from public, anon;
grant execute on function public.client_list_grants() to authenticated;
