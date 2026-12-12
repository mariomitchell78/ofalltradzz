-- Phase 2, slice 8: hardening.
-- 1. Export now includes a provider's own client list and invites sent (data portability for providers too).
-- 2. Expired share codes and old failed redeem attempts are purged by purge_expired_sharing_data(),
--    callable by staff or a scheduled job, so hashes do not pile up.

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
    'client_list', coalesce((
      select jsonb_agg(jsonb_build_object('name', pc.display_name, 'email', pc.email, 'phone', pc.phone, 'source', pc.source, 'on_app', pc.client_id is not null, 'added_at', pc.created_at) order by pc.display_name)
      from public.provider_clients pc where pc.provider_id = v_uid), '[]'::jsonb),
    'invites_sent', coalesce((
      select jsonb_agg(jsonb_build_object('kind', i.kind, 'created_at', i.created_at, 'expires_at', i.expires_at, 'accepted_at', i.accepted_at) order by i.created_at)
      from public.invites i where i.inviter_id = v_uid), '[]'::jsonb),
    'shares_received', coalesce((
      select jsonb_agg(jsonb_build_object('grant_id', g.id, 'starts_at', g.starts_at, 'expires_at', g.expires_at, 'revoked_at', g.revoked_at) order by g.created_at)
      from public.share_grants g where g.provider_id = v_uid), '[]'::jsonb)
  );
end;
$$;


create function public.purge_expired_sharing_data()
returns table (codes_deleted int, attempts_deleted int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_codes int;
  v_attempts int;
begin
  if (select auth.uid()) is not null and not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  delete from public.share_codes where expires_at < now() - interval '1 day' and used_at is null;
  get diagnostics v_codes = row_count;
  delete from public.share_redeem_attempts where created_at < now() - interval '1 day';
  get diagnostics v_attempts = row_count;
  return query select v_codes, v_attempts;
end;
$$;
revoke execute on function public.purge_expired_sharing_data() from public, anon;
grant execute on function public.purge_expired_sharing_data() to authenticated;
