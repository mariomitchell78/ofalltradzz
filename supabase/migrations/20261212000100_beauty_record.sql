-- Phase 2, slice 1: the beauty record (REC-1, REC-2, REC-3).
-- A client owns one record. It has sections (8 service categories plus a flagged
-- sensitivities section). Each section holds entries; every change to an entry is a
-- new row in record_entry_versions, which is insert-only, so history is never lost.
-- Writes go through save_record_entry / archive_record_entry, never direct DML.
-- Providers get no access here; slice 2 adds grant-based read access.

create type public.record_section_key as enum (
  'hair', 'locs_braids', 'barbering', 'skin', 'nails', 'lashes_brows', 'makeup', 'color', 'sensitivities'
);
create type public.record_author_role as enum ('client', 'provider');
create type public.record_entry_source as enum ('client', 'provider', 'import');
create type public.record_entry_kind as enum ('profile', 'note');

create table public.beauty_records (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique references public.client_profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.record_sections (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references public.beauty_records (id) on delete cascade,
  section_key public.record_section_key not null,
  is_flagged boolean generated always as (section_key = 'sensitivities') stored,
  created_at timestamptz not null default now(),
  unique (record_id, section_key)
);

create table public.record_entries (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.record_sections (id) on delete cascade,
  -- Denormalized owner so RLS checks need no joins.
  client_id uuid not null references public.client_profiles (user_id) on delete cascade,
  kind public.record_entry_kind not null default 'profile',
  author_id uuid references public.profiles (id) on delete set null,
  author_role public.record_author_role not null,
  source public.record_entry_source not null,
  verified boolean not null default false,
  current_version int not null default 1 check (current_version >= 1),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- At most one live "profile" entry per section; notes can be many.
create unique index record_entries_one_profile on public.record_entries (section_id)
  where kind = 'profile' and archived_at is null;
create index record_entries_section_created on public.record_entries (section_id, created_at desc);
create index record_entries_client on public.record_entries (client_id);

create table public.record_entry_versions (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.record_entries (id) on delete cascade,
  client_id uuid not null references public.client_profiles (user_id) on delete cascade,
  version int not null check (version >= 1),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 16384),
  note text check (char_length(note) <= 2000),
  author_id uuid references public.profiles (id) on delete set null,
  author_role public.record_author_role not null,
  created_at timestamptz not null default now(),
  unique (entry_id, version)
);
create index record_entry_versions_entry on public.record_entry_versions (entry_id, version desc);

create trigger beauty_records_touch before update on public.beauty_records
  for each row execute function public.touch_updated_at();
create trigger record_entries_touch before update on public.record_entries
  for each row execute function public.touch_updated_at();

-- Versions are history: no updates and no deletes, except what account deletion
-- needs (cascade when the client is deleted; author cleared when an author is deleted).
create function public.block_version_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- The only allowed change: author_id cleared when the author's account is deleted
    -- (on delete set null). The entry itself, and its author_role, stay.
    if new.author_id is null and old.author_id is not null
       and (new.id, new.entry_id, new.client_id, new.version, new.data, new.note, new.author_role, new.created_at)
         is not distinct from (old.id, old.entry_id, old.client_id, old.version, old.data, old.note, old.author_role, old.created_at) then
      return new;
    end if;
    raise exception 'record history is append-only' using errcode = '42501';
  end if;
  -- DELETE: allow only as a cascade, when the parent entry or the client is gone.
  if exists (select 1 from public.record_entries e where e.id = old.entry_id)
     and exists (select 1 from public.client_profiles c where c.user_id = old.client_id) then
    raise exception 'record history is append-only' using errcode = '42501';
  end if;
  return old;
end;
$$;
create trigger record_entry_versions_append_only before update or delete on public.record_entry_versions
  for each row execute function public.block_version_changes();

-- Create or edit the caller's own entry. Returns the entry id.
-- p_entry_id null + kind 'profile' => edits the section's live profile entry if one exists.
create function public.save_record_entry(
  p_section public.record_section_key,
  p_data jsonb,
  p_note text default null,
  p_entry_id uuid default null,
  p_kind public.record_entry_kind default 'profile'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_record uuid;
  v_section uuid;
  v_entry public.record_entries;
  v_version int;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.client_profiles where user_id = v_uid) then
    raise exception 'only clients have a beauty record' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'data must be an object' using errcode = '22023';
  end if;

  insert into public.beauty_records (client_id) values (v_uid)
    on conflict (client_id) do update set updated_at = now()
    returning id into v_record;
  insert into public.record_sections (record_id, section_key) values (v_record, p_section)
    on conflict (record_id, section_key) do nothing;
  select id into v_section from public.record_sections where record_id = v_record and section_key = p_section;

  if p_entry_id is not null then
    select * into v_entry from public.record_entries where id = p_entry_id for update;
    -- Clients may edit only their own entries in their own record. Provider-entered
    -- entries stay as written; the client can archive them but not rewrite them.
    if v_entry.id is null or v_entry.client_id <> v_uid or v_entry.section_id <> v_section
       or v_entry.author_role <> 'client' or v_entry.archived_at is not null then
      raise exception 'entry not found' using errcode = '42501';
    end if;
  elsif p_kind = 'profile' then
    select * into v_entry from public.record_entries
      where section_id = v_section and kind = 'profile' and archived_at is null and author_role = 'client'
      for update;
  end if;

  if v_entry.id is null then
    insert into public.record_entries (section_id, client_id, kind, author_id, author_role, source)
      values (v_section, v_uid, p_kind, v_uid, 'client', 'client')
      returning * into v_entry;
    v_version := 1;
  else
    v_version := v_entry.current_version + 1;
    update public.record_entries set current_version = v_version where id = v_entry.id;
  end if;

  insert into public.record_entry_versions (entry_id, client_id, version, data, note, author_id, author_role)
    values (v_entry.id, v_uid, v_version, p_data, nullif(btrim(p_note), ''), v_uid, 'client');
  return v_entry.id;
end;
$$;

-- Archive (hide) an entry from the client's own record. History stays.
create function public.archive_record_entry(p_entry_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  update public.record_entries set archived_at = now()
    where id = p_entry_id and client_id = v_uid and archived_at is null;
  if not found then
    raise exception 'entry not found' using errcode = '42501';
  end if;
end;
$$;

-- Convenience read: current state of each live entry.
create view public.record_entries_current
with (security_invoker = true) as
  select e.id, e.client_id, s.section_key, s.is_flagged, e.kind, e.author_id, e.author_role, e.source,
         e.verified, e.current_version, v.data, v.note, e.created_at, v.created_at as updated_at
  from public.record_entries e
  join public.record_sections s on s.id = e.section_id
  join public.record_entry_versions v on v.entry_id = e.id and v.version = e.current_version
  where e.archived_at is null;

-- RLS: clients read their own record. No one else, staff included, reads it here.
alter table public.beauty_records enable row level security;
alter table public.record_sections enable row level security;
alter table public.record_entries enable row level security;
alter table public.record_entry_versions enable row level security;

create policy beauty_records_select_own on public.beauty_records
  for select to authenticated using (client_id = (select auth.uid()));
create policy record_sections_select_own on public.record_sections
  for select to authenticated
  using (exists (select 1 from public.beauty_records r where r.id = record_id and r.client_id = (select auth.uid())));
create policy record_entries_select_own on public.record_entries
  for select to authenticated using (client_id = (select auth.uid()));
create policy record_entry_versions_select_own on public.record_entry_versions
  for select to authenticated using (client_id = (select auth.uid()));

revoke all on public.beauty_records, public.record_sections, public.record_entries, public.record_entry_versions,
  public.record_entries_current from anon, authenticated;
grant select on public.beauty_records, public.record_sections, public.record_entries, public.record_entry_versions,
  public.record_entries_current to authenticated;

revoke execute on function public.save_record_entry(public.record_section_key, jsonb, text, uuid, public.record_entry_kind) from public, anon;
grant execute on function public.save_record_entry(public.record_section_key, jsonb, text, uuid, public.record_entry_kind) to authenticated;
revoke execute on function public.archive_record_entry(uuid) from public, anon;
grant execute on function public.archive_record_entry(uuid) to authenticated;
revoke execute on function public.block_version_changes() from public, anon, authenticated;
