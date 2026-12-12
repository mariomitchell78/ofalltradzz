-- Phase 2, slice 4: hair journey (JRN-1): dated entries with self-measurements and
-- guided photos from four angles, a timeline and comparisons.
-- Photos live in the private "progress-photos" bucket under <client_id>/<entry_id>/<angle>.jpg.
-- Owners manage their own files. A provider can read them only while holding an active
-- grant with include_photos; provider_read_journey() checks that and logs the read.

create type public.photo_angle as enum ('front', 'back', 'left', 'right');

create table public.journey_entries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_profiles (user_id) on delete cascade,
  section_key public.record_section_key not null default 'hair',
  taken_on date not null default current_date,
  length_in numeric(4, 1) check (length_in between 0 and 80),
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index journey_entries_client_taken on public.journey_entries (client_id, taken_on desc, created_at desc);

create table public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.journey_entries (id) on delete cascade,
  client_id uuid not null references public.client_profiles (user_id) on delete cascade,
  angle public.photo_angle not null,
  storage_path text not null unique,
  created_at timestamptz not null default now(),
  unique (entry_id, angle),
  -- The path must sit in the owner's folder and the entry's folder.
  check (storage_path = client_id::text || '/' || entry_id::text || '/' || angle::text || '.jpg')
);

alter table public.journey_entries enable row level security;
alter table public.progress_photos enable row level security;

create policy journey_entries_own on public.journey_entries
  for all to authenticated
  using (client_id = (select auth.uid()))
  with check (client_id = (select auth.uid()) and exists (select 1 from public.client_profiles c where c.user_id = (select auth.uid())));
create policy progress_photos_own on public.progress_photos
  for all to authenticated
  using (client_id = (select auth.uid()))
  with check (client_id = (select auth.uid())
              and exists (select 1 from public.journey_entries e where e.id = entry_id and e.client_id = (select auth.uid())));

revoke all on public.journey_entries, public.progress_photos from anon, authenticated;
grant select, insert, delete on public.journey_entries, public.progress_photos to authenticated;
grant update (taken_on, length_in, note) on public.journey_entries to authenticated;

-- True when the caller holds an active grant from this client that includes photos.
create function public.has_photo_grant(p_client uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.share_grants g
    where g.client_id = p_client and g.provider_id = (select auth.uid()) and g.include_photos
      and g.revoked_at is null and g.starts_at <= now() and (g.expires_at is null or g.expires_at > now())
  );
$$;

-- Provider: journey entries and photo paths for a grant with photos. Logged.
create function public.provider_read_journey(p_grant uuid)
returns table (entry_id uuid, taken_on date, length_in numeric, note text, photos jsonb)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_grant public.share_grants;
begin
  select * into v_grant from public.share_grants g
    where g.id = p_grant and g.provider_id = v_uid and g.include_photos and g.revoked_at is null
      and g.starts_at <= now() and (g.expires_at is null or g.expires_at > now());
  if v_grant.id is null then
    raise exception 'photos are not shared with you' using errcode = '42501';
  end if;
  insert into public.access_logs (grant_id, client_id, provider_id, action, sections)
    values (v_grant.id, v_grant.client_id, v_uid, 'view_photos', '{}');
  return query
    select e.id, e.taken_on, e.length_in, e.note,
           coalesce((select jsonb_agg(jsonb_build_object('angle', p.angle, 'path', p.storage_path) order by p.angle) from public.progress_photos p where p.entry_id = e.id), '[]'::jsonb)
    from public.journey_entries e
    where e.client_id = v_grant.client_id
    order by e.taken_on desc, e.created_at desc;
end;
$$;

alter table public.access_logs drop constraint access_logs_action_check;
alter table public.access_logs add constraint access_logs_action_check check (action in ('redeem', 'view_record', 'view_photos', 'revoke'));

revoke execute on function public.has_photo_grant(uuid) from public, anon;
grant execute on function public.has_photo_grant(uuid) to authenticated;
revoke execute on function public.provider_read_journey(uuid) from public, anon;
grant execute on function public.provider_read_journey(uuid) to authenticated;

-- Storage bucket and policies. JPEG only, 10 MB max, never public.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('progress-photos', 'progress-photos', false, 10485760, '{image/jpeg}')
on conflict (id) do nothing;

create policy progress_photos_owner_read on storage.objects
  for select to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy progress_photos_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
              and exists (select 1 from public.client_profiles c where c.user_id = (select auth.uid())));
create policy progress_photos_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy progress_photos_provider_read on storage.objects
  for select to authenticated
  using (bucket_id = 'progress-photos'
         and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
         and public.has_photo_grant(((storage.foldername(name))[1])::uuid));

-- Export now includes the journey (photo files are listed by path; the app downloads them).
create or replace function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  return jsonb_build_object(
    'format', 'ofalltradzz-export',
    'version', 1,
    'exported_at', now(),
    'profile', (select to_jsonb(p) - 'avatar_path' from public.profiles p where p.id = v_uid),
    'roles', coalesce((select jsonb_agg(r.role order by r.role) from public.user_roles r where r.user_id = v_uid), '[]'::jsonb),
    'client_profile', (select to_jsonb(c) from public.client_profiles c where c.user_id = v_uid),
    'provider_profile', (select to_jsonb(pp) from public.provider_profiles pp where pp.user_id = v_uid),
    'record', coalesce((
      select jsonb_agg(jsonb_build_object(
        'entry_id', e.id, 'section', s.section_key, 'kind', e.kind, 'author_role', e.author_role, 'source', e.source,
        'verified', e.verified, 'archived_at', e.archived_at, 'created_at', e.created_at,
        'versions', (select jsonb_agg(jsonb_build_object('version', v.version, 'data', v.data, 'note', v.note, 'author_role', v.author_role, 'created_at', v.created_at) order by v.version)
                     from public.record_entry_versions v where v.entry_id = e.id)
      ) order by s.section_key, e.created_at)
      from public.record_entries e join public.record_sections s on s.id = e.section_id
      where e.client_id = v_uid), '[]'::jsonb),
    'shares_given', coalesce((
      select jsonb_agg(jsonb_build_object(
        'grant_id', g.id, 'provider', (select display_name from public.profiles where id = g.provider_id),
        'sections', (select jsonb_agg(gs.section_key) from public.share_grant_sections gs where gs.grant_id = g.id),
        'include_photos', g.include_photos, 'duration', g.duration, 'starts_at', g.starts_at, 'expires_at', g.expires_at, 'revoked_at', g.revoked_at
      ) order by g.created_at) from public.share_grants g where g.client_id = v_uid), '[]'::jsonb),
    'access_log', coalesce((
      select jsonb_agg(jsonb_build_object(
        'at', l.created_at, 'action', l.action, 'sections', l.sections, 'grant_id', l.grant_id,
        'provider', (select display_name from public.profiles where id = l.provider_id)
      ) order by l.created_at) from public.access_logs l where l.client_id = v_uid), '[]'::jsonb),
    'journey', coalesce((
      select jsonb_agg(jsonb_build_object(
        'entry_id', e.id, 'section', e.section_key, 'taken_on', e.taken_on, 'length_in', e.length_in, 'note', e.note,
        'photos', (select jsonb_agg(jsonb_build_object('angle', p.angle, 'path', p.storage_path) order by p.angle) from public.progress_photos p where p.entry_id = e.id)
      ) order by e.taken_on, e.created_at) from public.journey_entries e where e.client_id = v_uid), '[]'::jsonb),
    'shares_received', coalesce((
      select jsonb_agg(jsonb_build_object('grant_id', g.id, 'starts_at', g.starts_at, 'expires_at', g.expires_at, 'revoked_at', g.revoked_at) order by g.created_at)
      from public.share_grants g where g.provider_id = v_uid), '[]'::jsonb)
  );
end;
$$;

