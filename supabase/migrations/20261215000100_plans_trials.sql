-- Phase 5, slices 1 and 2: plans, entitlements and free Pro trials. No billing:
-- nothing here charges anyone. Billing can later add grants with source 'billing'.

insert into public.platform_settings (key, value, description, is_public) values
  ('plans.pilot_all_free', 'true', 'During the pilot every feature is free for everyone. Turn off only when billing exists.', true),
  ('plans.features', jsonb_build_object(
      'free',   jsonb_build_array('booking', 'messaging', 'client_profiles', 'formulas', 'booking_link', 'earnings'),
      'pro',    jsonb_build_array('booking', 'messaging', 'client_profiles', 'formulas', 'booking_link', 'earnings', 'rebook_messages', 'earnings_history', 'priority_support'),
      'studio', jsonb_build_array('booking', 'messaging', 'client_profiles', 'formulas', 'booking_link', 'earnings', 'rebook_messages', 'earnings_history', 'priority_support', 'team')),
   'Which features each plan includes. Read by has_entitlement().', true),
  ('plans.trial_days', '30', 'Length of a free Pro or Studio trial, in days', true),
  ('referrals.reward_days', '30', 'Extra trial days for each side when a referred provider goes live', true),
  ('referrals.max_rewards_per_year', '12', 'Most referral rewards one provider can earn in 12 months', true)
on conflict (key) do nothing;

create function public.setting(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select value from public.platform_settings where key = p_key
$$;
revoke execute on function public.setting(text) from public, anon, authenticated;

-- One row per period of access to a paid plan. Never charged in this phase.
create table public.plan_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  plan text not null check (plan in ('pro', 'studio')),
  source text not null check (source in ('trial', 'admin', 'referral')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  granted_by uuid references public.profiles (id) on delete set null,
  reason text check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  check (starts_at < ends_at)
);
create index plan_grants_user_idx on public.plan_grants (user_id, ends_at desc);
-- A free trial is once per person.
create unique index plan_grants_one_trial on public.plan_grants (user_id) where source = 'trial';
alter table public.plan_grants enable row level security;
create policy plan_grants_select on public.plan_grants
  for select to authenticated using (user_id = (select auth.uid()) or public.is_staff());
revoke all on public.plan_grants from anon, authenticated;
grant select on public.plan_grants to authenticated;

-- The plan a person has right now: the highest active grant, else free.
-- plan_of is internal (not callable by clients); current_plan is always the caller's own.
create function public.plan_of(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select g.plan from public.plan_grants g
      where g.user_id = p_user and g.starts_at <= now() and g.ends_at > now()
      order by case g.plan when 'studio' then 2 else 1 end desc limit 1),
    'free')
$$;
revoke execute on function public.plan_of(uuid) from public, anon, authenticated;
create function public.current_plan() returns text
language sql stable security definer set search_path = '' as $$
  select public.plan_of((select auth.uid()))
$$;

-- Every gated feature asks this one question. While the pilot is free, the answer is yes.
create function public.has_entitlement(p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((public.setting('plans.pilot_all_free'))::boolean, false)
      or coalesce(public.setting('plans.features') -> public.current_plan() ? p_feature, false)
$$;

create function public.my_plan()
returns table (plan text, trial_used boolean, ends_at timestamptz, source text, pilot_all_free boolean)
language sql stable security definer set search_path = '' as $$
  select public.current_plan(),
    exists (select 1 from public.plan_grants g where g.user_id = (select auth.uid()) and g.source = 'trial'),
    (select max(g.ends_at) from public.plan_grants g where g.user_id = (select auth.uid()) and g.ends_at > now()),
    (select g.source from public.plan_grants g where g.user_id = (select auth.uid()) and g.starts_at <= now() and g.ends_at > now() order by g.ends_at desc limit 1),
    coalesce((public.setting('plans.pilot_all_free'))::boolean, false)
$$;

-- Providers start one free trial. No card, no charge; it simply ends.
create function public.start_trial(p_plan text)
returns public.plan_grants
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v public.plan_grants;
begin
  if v_uid is null or not public.has_app_role('provider') then
    raise exception 'only providers can start a trial' using errcode = '42501';
  end if;
  if p_plan not in ('pro', 'studio') then
    raise exception 'unknown plan' using errcode = '22023';
  end if;
  if exists (select 1 from public.plan_grants g where g.user_id = v_uid and g.source = 'trial') then
    raise exception 'trial_used: you have already had a free trial' using errcode = '23505';
  end if;
  insert into public.plan_grants (user_id, plan, source, ends_at, reason)
    values (v_uid, p_plan, 'trial', now() + make_interval(days => coalesce((public.setting('plans.trial_days'))::int, 30)), 'Free trial')
    returning * into v;
  return v;
end $$;

-- Admins give or extend access, always with a reason, always audited.
create function public.admin_grant_plan(p_user uuid, p_plan text, p_days int, p_reason text)
returns public.plan_grants
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v public.plan_grants;
begin
  if not public.has_app_role('admin') then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'a reason is required' using errcode = '22023';
  end if;
  if p_plan not in ('pro', 'studio') or p_days not between 1 and 366 then
    raise exception 'pick pro or studio and 1 to 366 days' using errcode = '22023';
  end if;
  insert into public.plan_grants (user_id, plan, source, ends_at, granted_by, reason)
    values (p_user, p_plan, 'admin', now() + make_interval(days => p_days), v_actor, btrim(p_reason))
    returning * into v;
  insert into public.admin_audit_logs (actor_id, action, target_table, target_id, after, reason)
    values (v_actor, 'plan.grant', 'plan_grants', p_user::text, jsonb_build_object('plan', p_plan, 'days', p_days), btrim(p_reason));
  return v;
end $$;

revoke execute on function public.current_plan(), public.has_entitlement(text), public.my_plan(), public.start_trial(text), public.admin_grant_plan(uuid, text, int, text) from public, anon;
grant execute on function public.current_plan(), public.has_entitlement(text), public.my_plan(), public.start_trial(text), public.admin_grant_plan(uuid, text, int, text) to authenticated;
