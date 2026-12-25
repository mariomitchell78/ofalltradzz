-- Round 2, Phase 1: privacy fixes that belong in the database.
--
-- 1. A share made at the same moment a visit is cancelled could outlive the visit, and two
--    taps could make two shares for one visit. The booking is now locked while it is shared,
--    and one visit can hold only one open share.
-- 2. Arrival notes ("gate code 4412") follow the same rule as the address: confirmed visits only.
-- 3. Before-and-after pairs are never copied to the public bucket. They stay in the private
--    one and can be opened only while the pair is on the portfolio.
-- 4. appointment_people() also returns the business time zone, so visits show in it.

-- ---------- 1. Shares and their visit ----------
alter table public.access_logs drop constraint access_logs_action_check;
alter table public.access_logs add constraint access_logs_action_check
  check (action in ('redeem', 'share_booking', 'view_record', 'view_photos', 'add_note', 'revoke', 'revoke_visit_cancelled', 'revoke_visit_declined', 'revoke_replaced'));

-- Close shares the old race left open, and say why in the client's log.
with ended as (
  update public.share_grants g set revoked_at = now()
    from public.appointments a
   where a.id = g.appointment_id and a.status in ('cancelled', 'declined') and g.revoked_at is null
  returning g.id, g.client_id, g.provider_id, a.status
)
insert into public.access_logs (grant_id, client_id, provider_id, action, sections)
  select id, client_id, provider_id, 'revoke_visit_' || status::text, '{}' from ended;

-- Where one visit has several open shares, the newest is the client's last choice.
with ranked as (
  select id, row_number() over (partition by appointment_id order by created_at desc, id desc) as n
    from public.share_grants where appointment_id is not null and revoked_at is null
), ended as (
  update public.share_grants g set revoked_at = now() from ranked r where r.id = g.id and r.n > 1
  returning g.id, g.client_id, g.provider_id
)
insert into public.access_logs (grant_id, client_id, provider_id, action, sections)
  select id, client_id, provider_id, 'revoke_replaced', '{}' from ended;

create unique index share_grants_one_per_visit on public.share_grants (appointment_id) where revoked_at is null;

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
  -- The lock makes a cancel, decline, move or second share wait for this one, or this one for it.
  -- Whoever comes second sees what the first did: a cancelled visit refuses the share, and a
  -- cancel that waited finds the new share and ends it (sync_booking_share).
  select * into a from public.appointments where id = p_appointment and client_id = v_uid for update;
  if a.id is null then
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

-- ---------- 2. Address and arrival note ----------
create or replace function public.appointment_details(p_appointment uuid)
returns table (address_line text, arrival_note text, prep_note text, client_confirmed_at timestamptz, record_shared boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); a public.appointments; v_open boolean;
begin
  select * into a from public.appointments where id = p_appointment;
  if a.id is null or (a.client_id is distinct from v_uid and a.provider_id is distinct from v_uid) then
    raise exception 'not your appointment' using errcode = '42501';
  end if;
  -- Where to go, and how to get in: only for a confirmed visit that is ahead or just ended.
  v_open := a.status = 'confirmed' and a.ends_at > now() - interval '1 day';
  return query select
    case when v_open then pp.address_line end,
    case when v_open then pp.arrival_note end,
    s.prep_note, a.client_confirmed_at,
    exists (select 1 from public.share_grants g where g.client_id = a.client_id and g.provider_id = a.provider_id
            and g.revoked_at is null and (g.expires_at is null or g.expires_at > now()))
  from public.provider_profiles pp left join public.services s on s.id = a.service_id
  where pp.user_id = a.provider_id;
end $$;

-- ---------- 3. Before and after pairs ----------
alter table public.portfolio_items drop constraint portfolio_items_check;
alter table public.portfolio_items drop constraint portfolio_before_path_check;
-- Pairs already published now point at the private files the client approved.
update public.portfolio_items i set storage_path = r.after_path, before_path = r.before_path
  from public.before_after_requests r where r.id = i.request_id;
alter table public.portfolio_items add constraint portfolio_items_path_check
  check (request_id is not null or storage_path = provider_id::text || '/' || id::text || '.jpg');
create index portfolio_items_before_path_idx on public.portfolio_items (before_path) where before_path is not null;

-- A pair is exactly what the client approved. The lock makes a withdrawal at the same moment
-- wait, and then remove the item, or go first, and then this refuses.
create or replace function public.portfolio_pair_approved()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.before_after_requests;
begin
  if new.request_id is null then return new; end if;
  select * into r from public.before_after_requests where id = new.request_id and provider_id = new.provider_id for share;
  if r.id is null or r.status <> 'approved' then
    raise exception 'not_approved: the client has not approved this before and after' using errcode = 'P0001';
  end if;
  if new.storage_path is distinct from r.after_path or new.before_path is distinct from r.before_path then
    raise exception 'not_approved: only the photos the client approved can be shown' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Anyone who can see the portfolio item can open its two files, through a short-lived link.
-- When the item goes (the client withdraws, or the provider removes it or hides the profile),
-- so does the right to make a link.
create policy before_after_published_select on storage.objects for select to anon, authenticated
  using (bucket_id = 'before-after' and exists (
    select 1 from public.portfolio_items i where i.request_id is not null and (i.storage_path = name or i.before_path = name)));

-- A photo the client has been asked about cannot be swapped for another under the same name.
drop policy before_after_owner_insert on storage.objects;
create policy before_after_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'before-after' and (storage.foldername(name))[1] = (select auth.uid())::text and public.has_app_role('provider')
    and not exists (select 1 from public.before_after_requests r where r.provider_id = (select auth.uid()) and name in (r.before_path, r.after_path)));

-- And it cannot be put to someone else for their OK.
create or replace function public.request_before_after(p_client uuid, p_before text, p_after text, p_caption text default null, p_appointment uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not public.has_app_role('provider') then raise exception 'providers only' using errcode = '42501'; end if;
  -- Only someone the provider has actually seen: a visit with them.
  if not exists (select 1 from public.appointments a where a.provider_id = v_uid and a.client_id = p_client and a.status in ('confirmed', 'completed')) then
    raise exception 'not_your_client: you can ask clients you have seen' using errcode = 'P0001';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('before_after:' || v_uid::text, 0));
  if (select count(*) from public.before_after_requests where provider_id = v_uid and client_id = p_client and status = 'pending') >= 3 then
    raise exception 'too_many_pending: wait for the client to answer' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.before_after_requests r where r.provider_id = v_uid
             and (r.before_path in (p_before, p_after) or r.after_path in (p_before, p_after))) then
    raise exception 'photo_already_used: take new photos for a new request' using errcode = 'P0001';
  end if;
  insert into public.before_after_requests (provider_id, client_id, appointment_id, before_path, after_path, caption)
    values (v_uid, p_client, p_appointment, p_before, p_after, nullif(btrim(coalesce(p_caption, '')), ''))
  returning id into v_id;
  return v_id;
end $$;

-- Public copies the old version left behind: every '<id>-before.jpg' and the '<id>.jpg' next to
-- it. Without its storage.objects row a file can no longer be opened at any address.
do $$
declare v_count int;
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects o
   where o.bucket_id = 'portfolio'
     and exists (select 1 from storage.objects b where b.bucket_id = 'portfolio'
                 and b.name like '%-before.jpg' and o.name in (b.name, regexp_replace(b.name, '-before\.jpg$', '.jpg')))
     and not exists (select 1 from public.portfolio_items i where i.request_id is null and i.storage_path = o.name);
  get diagnostics v_count = row_count;
  raise notice 'public before-and-after copies removed: %', v_count;
end $$;

-- ---------- 4. Business time zone on visits ----------
drop function public.appointment_people(uuid[]);
create function public.appointment_people(p_ids uuid[])
returns table (appointment_id uuid, provider_name text, client_name text, provider_timezone text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, coalesce(pp.business_name, pr.display_name, 'Provider'), a.client_name, pp.timezone
  from public.appointments a
  join public.provider_profiles pp on pp.user_id = a.provider_id
  join public.profiles pr on pr.id = a.provider_id
  where a.id = any (p_ids)
    and (a.client_id = (select auth.uid()) or a.provider_id = (select auth.uid()) or public.is_staff())
$$;
revoke execute on function public.appointment_people(uuid[]) from public, anon;
grant execute on function public.appointment_people(uuid[]) to authenticated;
