-- Phase 2, slice 3: privacy center (PRIV-1) and export (REC-4).
-- export_my_data() returns everything the platform holds about the caller as one JSON
-- document. Account deletion is done by the delete-account Edge Function (it needs the
-- Auth admin API); every table cascades from auth.users, so nothing is left behind.

create function public.export_my_data()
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
    'shares_received', coalesce((
      select jsonb_agg(jsonb_build_object('grant_id', g.id, 'starts_at', g.starts_at, 'expires_at', g.expires_at, 'revoked_at', g.revoked_at) order by g.created_at)
      from public.share_grants g where g.provider_id = v_uid), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
