-- Phase 5: the data export adds plans, push devices, notification settings,
-- referrals, survey answers and suspension status. Version 3 stays as the base.

alter function public.export_my_data() rename to export_my_data_v3;
revoke execute on function public.export_my_data_v3() from public, anon, authenticated;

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
  return public.export_my_data_v3() || jsonb_build_object(
    'version', 4,
    'plan_grants', coalesce((
      select jsonb_agg(jsonb_build_object('plan', g.plan, 'source', g.source, 'starts_at', g.starts_at, 'ends_at', g.ends_at, 'reason', g.reason) order by g.created_at)
      from public.plan_grants g where g.user_id = v_uid), '[]'::jsonb),
    'push_devices', coalesce((
      select jsonb_agg(jsonb_build_object('platform', t.platform, 'added_at', t.created_at, 'last_seen_at', t.last_seen_at) order by t.created_at)
      from public.push_tokens t where t.user_id = v_uid), '[]'::jsonb),
    'notification_prefs', (select to_jsonb(n) - 'user_id' from public.notification_prefs n where n.user_id = v_uid),
    'notifications', coalesce((
      select jsonb_agg(jsonb_build_object('kind', o.kind, 'title', o.title, 'body', o.body, 'created_at', o.created_at, 'sent_at', o.sent_at) order by o.created_at)
      from public.notification_outbox o where o.user_id = v_uid), '[]'::jsonb),
    'referral_code', (select c.code from public.referral_codes c where c.user_id = v_uid),
    'referrals_made', coalesce((
      select jsonb_agg(jsonb_build_object('status', r.status, 'created_at', r.created_at, 'rewarded_at', r.rewarded_at) order by r.created_at)
      from public.referrals r where r.referrer_id = v_uid), '[]'::jsonb),
    'referred_by_code', (select r.code from public.referrals r where r.referred_id = v_uid),
    'survey_responses', coalesce((
      select jsonb_agg(jsonb_build_object('survey', s.survey, 'answers', s.answers, 'created_at', s.created_at) order by s.created_at)
      from public.survey_responses s where s.user_id = v_uid), '[]'::jsonb),
    'analytics_events', coalesce((
      select jsonb_agg(jsonb_build_object('name', e.name, 'props', e.props, 'at', e.created_at) order by e.created_at)
      from public.analytics_events e where e.user_id = v_uid), '[]'::jsonb),
    'suspension', (select jsonb_build_object('reason', s.reason, 'suspended_at', s.suspended_at) from public.account_suspensions s where s.user_id = v_uid)
  );
end;
$$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
