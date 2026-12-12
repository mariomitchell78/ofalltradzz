-- Phase 4: the data export also covers client notes, products, formulas, waitlists,
-- revenue entries and Pro interest.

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
    'version', 3,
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
      from public.reports r where r.reporter_id = v_uid), '[]'::jsonb),
    'client_notes', coalesce((
      select jsonb_agg(jsonb_build_object('client', pc.display_name, 'private_note', pc.private_note, 'tags', pc.tags, 'rebook_due_on', pc.rebook_due_on) order by pc.display_name)
      from public.provider_clients pc where pc.provider_id = v_uid and (pc.private_note is not null or cardinality(pc.tags) > 0 or pc.rebook_due_on is not null)), '[]'::jsonb),
    'products_added', coalesce((
      select jsonb_agg(jsonb_build_object('brand', p.brand, 'name', p.name, 'category', p.category, 'contains', p.contains, 'created_at', p.created_at) order by p.created_at)
      from public.products p where p.created_by = v_uid), '[]'::jsonb),
    'formulas', coalesce((
      select jsonb_agg(jsonb_build_object('client', pc.display_name, 'items', f.items, 'processing_minutes', f.processing_minutes, 'notes', f.notes, 'created_at', f.created_at) order by f.created_at)
      from public.formulas f join public.provider_clients pc on pc.id = f.provider_client_id where f.provider_id = v_uid), '[]'::jsonb),
    'waitlists', coalesce((
      select jsonb_agg(jsonb_build_object('service', s.name, 'from', w.from_date, 'to', w.to_date, 'note', w.note, 'created_at', w.created_at) order by w.created_at)
      from public.waitlist w join public.services s on s.id = w.service_id where w.client_id = v_uid), '[]'::jsonb),
    'revenue_entries', coalesce((
      select jsonb_agg(jsonb_build_object('kind', r.kind, 'amount_cents', r.amount_cents, 'occurred_on', r.occurred_on, 'note', r.note) order by r.occurred_on)
      from public.revenue_entries r where r.provider_id = v_uid), '[]'::jsonb),
    'pro_interest', (select jsonb_build_object('plan', p.plan, 'created_at', p.created_at) from public.pro_interest p where p.user_id = v_uid)
  );
end;
$$;
