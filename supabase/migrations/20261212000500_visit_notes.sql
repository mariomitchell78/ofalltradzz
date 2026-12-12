-- Phase 2, slice 5: provider visit notes (PROV-2).
-- A provider with an active grant covering a section can add a structured visit note to
-- that section of the client's record. It is stored as a record entry of kind 'note',
-- authored by the provider (author_role 'provider', source 'provider'), with the usual
-- append-only versions. The client sees it labelled as provider-entered, can hide it
-- (archive) but cannot rewrite it. The provider can correct their own note while the
-- grant is active; each correction is a new version.
-- Products and formulas live inside the note's data for the pilot; a products catalogue
-- (products, entry_products) comes with provider tools in Phase 4.

alter table public.access_logs drop constraint access_logs_action_check;
alter table public.access_logs add constraint access_logs_action_check
  check (action in ('redeem', 'view_record', 'view_photos', 'add_note', 'revoke'));

create function public.provider_save_visit_note(
  p_grant uuid,
  p_section public.record_section_key,
  p_data jsonb,
  p_entry_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_grant public.share_grants;
  v_section uuid;
  v_record uuid;
  v_entry public.record_entries;
  v_version int;
begin
  select * into v_grant from public.share_grants g
    where g.id = p_grant and g.provider_id = v_uid and g.revoked_at is null
      and g.starts_at <= now() and (g.expires_at is null or g.expires_at > now());
  if v_grant.id is null or not exists (select 1 from public.share_grant_sections s where s.grant_id = v_grant.id and s.section_key = p_section) then
    raise exception 'this section is not shared with you' using errcode = '42501';
  end if;
  if p_section = 'sensitivities' then
    raise exception 'visit notes go in a service section' using errcode = '22023';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or coalesce(btrim(p_data ->> 'summary'), '') = '' then
    raise exception 'a visit note needs a summary' using errcode = '22023';
  end if;

  insert into public.beauty_records (client_id) values (v_grant.client_id)
    on conflict (client_id) do update set updated_at = now() returning id into v_record;
  insert into public.record_sections (record_id, section_key) values (v_record, p_section)
    on conflict (record_id, section_key) do nothing;
  select id into v_section from public.record_sections where record_id = v_record and section_key = p_section;

  if p_entry_id is null then
    insert into public.record_entries (section_id, client_id, kind, author_id, author_role, source)
      values (v_section, v_grant.client_id, 'note', v_uid, 'provider', 'provider')
      returning * into v_entry;
    v_version := 1;
  else
    select * into v_entry from public.record_entries e
      where e.id = p_entry_id and e.client_id = v_grant.client_id and e.author_id = v_uid
        and e.kind = 'note' and e.archived_at is null
      for update;
    if v_entry.id is null then
      raise exception 'note not found' using errcode = '42501';
    end if;
    v_version := v_entry.current_version + 1;
    update public.record_entries set current_version = v_version where id = v_entry.id;
  end if;

  insert into public.record_entry_versions (entry_id, client_id, version, data, author_id, author_role)
    values (v_entry.id, v_grant.client_id, v_version, p_data, v_uid, 'provider');
  insert into public.access_logs (grant_id, client_id, provider_id, action, sections)
    values (v_grant.id, v_grant.client_id, v_uid, 'add_note', array[p_section]);
  return v_entry.id;
end;
$$;

-- Clients see who wrote a provider note without reading the provider's profile directly.
create function public.record_note_authors()
returns table (author_id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct e.author_id, coalesce(pp.business_name, p.display_name)
  from public.record_entries e
  join public.profiles p on p.id = e.author_id
  left join public.provider_profiles pp on pp.user_id = e.author_id
  where e.client_id = (select auth.uid()) and e.author_role = 'provider';
$$;

revoke execute on function public.provider_save_visit_note(uuid, public.record_section_key, jsonb, uuid) from public, anon;
grant execute on function public.provider_save_visit_note(uuid, public.record_section_key, jsonb, uuid) to authenticated;
revoke execute on function public.record_note_authors() from public, anon;
grant execute on function public.record_note_authors() to authenticated;
