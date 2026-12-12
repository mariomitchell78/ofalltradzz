-- Launch slice 3 follow-up (design audit): provider_read_record now says which
-- entries the calling provider wrote, so their own visit notes show as "You"
-- with a Correct button. Other providers' ids are still never returned.
drop function public.provider_read_record(uuid);
create function public.provider_read_record(p_grant uuid)
returns table (
  entry_id uuid, section_key public.record_section_key, is_flagged boolean, kind public.record_entry_kind,
  author_role public.record_author_role, source public.record_entry_source, version int, data jsonb, note text, updated_at timestamptz,
  is_mine boolean
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_grant public.share_grants;
  v_sections public.record_section_key[];
begin
  select * into v_grant from public.share_grants g
    where g.id = p_grant and g.provider_id = v_uid and g.revoked_at is null
      and g.starts_at <= now() and (g.expires_at is null or g.expires_at > now());
  if v_grant.id is null then
    raise exception 'this record is no longer shared with you' using errcode = '42501';
  end if;
  select array_agg(s.section_key) into v_sections from public.share_grant_sections s where s.grant_id = v_grant.id;

  insert into public.access_logs (grant_id, client_id, provider_id, action, sections)
    values (v_grant.id, v_grant.client_id, v_uid, 'view_record', v_sections);

  return query
    select e.id, s.section_key, s.is_flagged, e.kind, e.author_role, e.source, e.current_version, v.data, v.note, v.created_at,
           e.author_id is not distinct from v_uid
    from public.record_entries e
    join public.record_sections s on s.id = e.section_id
    join public.record_entry_versions v on v.entry_id = e.id and v.version = e.current_version
    where e.client_id = v_grant.client_id and e.archived_at is null and s.section_key = any (v_sections)
    order by s.is_flagged desc, s.section_key, e.created_at;
end;
$$;
revoke execute on function public.provider_read_record(uuid) from public, anon;
grant execute on function public.provider_read_record(uuid) to authenticated;
