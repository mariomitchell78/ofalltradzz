-- Phase 3, slice 8: staff tools for reports and verification, a fuller export,
-- and cleanup of old message rate data.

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
    'version', 2,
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
      from public.share_grants g where g.provider_id = v_uid), '[]'::jsonb),
    'services', coalesce((
      select jsonb_agg(to_jsonb(s) - 'provider_id' order by s.sort, s.created_at) from public.services s where s.provider_id = v_uid), '[]'::jsonb),
    'weekly_hours', coalesce((
      select jsonb_agg(jsonb_build_object('weekday', r.weekday, 'start', r.start_time, 'end', r.end_time) order by r.weekday, r.start_time)
      from public.availability_rules r where r.provider_id = v_uid), '[]'::jsonb),
    'appointments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'my_side', case when a.client_id = v_uid then 'client' else 'provider' end,
        'provider', (select coalesce(pp.business_name, pr.display_name) from public.provider_profiles pp join public.profiles pr on pr.id = pp.user_id where pp.user_id = a.provider_id),
        'client', a.client_name, 'service', a.service_name, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'status', a.status,
        'note', a.client_note, 'cancel_reason', a.cancel_reason, 'created_at', a.created_at
      ) order by a.starts_at) from public.appointments a where a.client_id = v_uid or a.provider_id = v_uid), '[]'::jsonb),
    'messages_sent', coalesce((
      select jsonb_agg(jsonb_build_object('conversation_id', m.conversation_id, 'kind', m.kind, 'body', m.body, 'photo_path', m.photo_path, 'created_at', m.created_at) order by m.created_at)
      from public.messages m where m.sender_id = v_uid), '[]'::jsonb),
    'blocked', coalesce((select jsonb_agg(jsonb_build_object('blocked_at', b.created_at)) from public.user_blocks b where b.blocker_id = v_uid), '[]'::jsonb),
    'reports_filed', coalesce((
      select jsonb_agg(jsonb_build_object('reason', r.reason, 'details', r.details, 'status', r.status, 'created_at', r.created_at) order by r.created_at)
      from public.reports r where r.reporter_id = v_uid), '[]'::jsonb)
  );
end;
$$;

-- ---------- Staff: provider verification ----------
create function public.admin_list_providers()
returns table (user_id uuid, business_name text, display_name text, city text, region text, is_public boolean,
               verified_at timestamptz, service_count int, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  return query
  select pp.user_id, pp.business_name, pr.display_name, pp.city, pp.region, pp.is_public, pp.verified_at,
         (select count(*)::int from public.services s where s.provider_id = pp.user_id and s.active), pp.created_at
  from public.provider_profiles pp join public.profiles pr on pr.id = pp.user_id
  order by (pp.verified_at is null) desc, pp.is_public desc, pp.created_at
  limit 500;
end;
$$;

create function public.admin_set_verified(p_provider uuid, p_verified boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_before timestamptz;
begin
  if not public.has_app_role('admin') then raise exception 'admins only' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'a reason is required' using errcode = '22023'; end if;
  select verified_at into v_before from public.provider_profiles where user_id = p_provider for update;
  if not found then raise exception 'no such provider' using errcode = 'P0002'; end if;
  update public.provider_profiles
     set verified_at = case when p_verified then now() end, verified_by = case when p_verified then v_uid end
   where user_id = p_provider;
  insert into public.admin_audit_logs (actor_id, action, target_table, target_id, before, after, reason)
  values (v_uid, case when p_verified then 'provider.verify' else 'provider.unverify' end, 'provider_profiles', p_provider::text,
          jsonb_build_object('verified_at', v_before), jsonb_build_object('verified', p_verified), btrim(p_reason));
end;
$$;

-- ---------- Staff: reports ----------
-- Staff see the report and the one reported message, never the rest of the thread
-- and never the reporter's beauty record.
create function public.admin_list_reports(p_status text default 'open')
returns table (id uuid, created_at timestamptz, reason text, details text, status text, reporter_name text, reported_id uuid,
               reported_name text, message_body text, message_kind text, reports_against int, resolution_note text, handled_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  return query
  select r.id, r.created_at, r.reason, r.details, r.status,
         (select display_name from public.profiles where profiles.id = r.reporter_id),
         r.reported_id,
         (select coalesce(pp.business_name, pr.display_name) from public.profiles pr left join public.provider_profiles pp on pp.user_id = pr.id where pr.id = r.reported_id),
         m.body, m.kind,
         (select count(*)::int from public.reports x where x.reported_id = r.reported_id),
         r.resolution_note, r.handled_at
  from public.reports r
  left join public.messages m on m.id = r.message_id
  where p_status = 'all' or r.status = p_status
  order by r.created_at
  limit 500;
end;
$$;

create function public.admin_resolve_report(p_report uuid, p_status text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_before text;
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  if p_status not in ('actioned', 'dismissed') then raise exception 'resolve as actioned or dismissed' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'a note is required' using errcode = '22023'; end if;
  select status into v_before from public.reports where id = p_report for update;
  if not found then raise exception 'no such report' using errcode = 'P0002'; end if;
  update public.reports set status = p_status, resolution_note = btrim(p_note), handled_by = v_uid, handled_at = now() where id = p_report;
  insert into public.admin_audit_logs (actor_id, action, target_table, target_id, before, after, reason)
  values (v_uid, 'report.' || p_status, 'reports', p_report::text, jsonb_build_object('status', v_before), jsonb_build_object('status', p_status), btrim(p_note));
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['admin_list_providers()', 'admin_set_verified(uuid, boolean, text)', 'admin_list_reports(text)', 'admin_resolve_report(uuid, text, text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
