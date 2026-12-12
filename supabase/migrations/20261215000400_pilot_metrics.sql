-- Phase 5, slice 5: first-party pilot metrics. No third-party analytics.
-- Events are a short allowlist with no personal data in them. People can opt out.
-- Staff only ever see totals, never one person's events.

alter table public.profiles add column analytics_opt_out boolean not null default false;
grant update (analytics_opt_out) on public.profiles to authenticated;

insert into public.platform_settings (key, value, description, is_public) values
  ('pilot.gate_live_providers', '10', 'Pilot gate: providers live (public page and at least one service)', false),
  ('pilot.gate_record_rate', '0.5', 'Pilot gate: share of completed visits where the provider opened the client''s record', false)
on conflict (key) do nothing;

create table public.analytics_events (
  id bigint generated always as identity primary key,
  -- Kept so weekly actives can be counted. Deleted with the account.
  user_id uuid references public.profiles (id) on delete cascade,
  name text not null check (name in (
    'app_open', 'screen_view', 'booking_started', 'booking_requested', 'record_shared',
    'rebook_sent', 'booking_link_shared', 'trial_started', 'referral_shared', 'survey_done', 'push_enabled')),
  props jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index analytics_events_created on public.analytics_events (created_at desc, name);
create index analytics_events_user on public.analytics_events (user_id, created_at desc);
alter table public.analytics_events enable row level security;
-- No policies: nobody reads rows directly. Totals come from admin_pilot_metrics().
revoke all on public.analytics_events from anon, authenticated;

-- Props are a few known keys with short slug values, so no names, emails or notes fit.
create function public.valid_event_props(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object'
     and (select count(*) from jsonb_object_keys(p)) <= 4
     and not exists (
       select 1 from jsonb_each(p) e
       where e.key not in ('screen', 'role', 'source', 'plan')
          or jsonb_typeof(e.value) <> 'string'
          or not (e.value #>> '{}') ~ '^[a-z0-9_/\[\]-]{1,40}$')
$$;
alter table public.analytics_events add constraint analytics_events_props_valid check (public.valid_event_props(props));

create function public.track_event(p_name text, p_props jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then return; end if;
  if (select analytics_opt_out from public.profiles where id = v_uid) then return; end if;
  if not public.valid_event_props(coalesce(p_props, '{}'::jsonb)) then
    raise exception 'event props must be a few short known values' using errcode = '22023';
  end if;
  -- A runaway client can't flood the table.
  if (select count(*) from public.analytics_events where user_id = v_uid and created_at > now() - interval '1 day') >= 500 then return; end if;
  insert into public.analytics_events (user_id, name, props) values (v_uid, p_name, coalesce(p_props, '{}'::jsonb));
end $$;
revoke execute on function public.track_event(text, jsonb) from public, anon;
grant execute on function public.track_event(text, jsonb) to authenticated;

-- Opting out also deletes what was already collected.
create function public.forget_analytics() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.analytics_opt_out and not old.analytics_opt_out then
    delete from public.analytics_events where user_id = new.id;
  end if;
  return new;
end $$;
create trigger profiles_forget_analytics after update of analytics_opt_out on public.profiles
  for each row execute function public.forget_analytics();

-- The pilot gate in numbers. Totals only.
create function public.admin_pilot_metrics(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_days int := least(greatest(coalesce(p_days, 30), 1), 365);
  v_since timestamptz := now() - make_interval(days => v_days);
  v_live int;
  v_visits int;
  v_with_record int;
  v_rebook_base int;
  v_rebooked int;
  v_wac int;
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;

  select count(*) into v_live from public.provider_profiles pp
   where pp.is_public and exists (select 1 from public.services s where s.provider_id = pp.user_id and s.active);

  -- Completed visits in the window, and how many had the record opened around the visit.
  select count(*), count(*) filter (where exists (
           select 1 from public.access_logs l
           where l.provider_id = a.provider_id and l.client_id = a.client_id
             and l.action in ('redeem', 'view_record')
             and l.created_at between a.starts_at - interval '7 days' and a.ends_at + interval '1 day'))
    into v_visits, v_with_record
    from public.appointments a
   where a.status = 'completed' and a.starts_at >= v_since and a.starts_at <= now();

  -- Rebook rate: completed visits at least two weeks old where the client booked again
  -- with the same provider within 90 days.
  select count(*), count(*) filter (where exists (
           select 1 from public.appointments b
           where b.provider_id = a.provider_id and b.status in ('pending', 'confirmed', 'completed')
             and b.starts_at > a.starts_at and b.created_at <= a.starts_at + interval '90 days'
             and ((a.client_id is not null and b.client_id = a.client_id)
               or (a.provider_client_id is not null and b.provider_client_id = a.provider_client_id))))
    into v_rebook_base, v_rebooked
    from public.appointments a
   where a.status = 'completed' and a.starts_at >= v_since - interval '90 days' and a.starts_at <= now() - interval '14 days';

  -- Weekly active clients: did something in the app in the last 7 days.
  select count(distinct u) into v_wac from (
    select e.user_id as u from public.analytics_events e where e.created_at > now() - interval '7 days'
    union select m.sender_id from public.messages m where m.created_at > now() - interval '7 days'
    union select a.created_by from public.appointments a where a.created_at > now() - interval '7 days'
    union select l.client_id from public.access_logs l where l.created_at > now() - interval '7 days' and l.action = 'redeem'
  ) x where exists (select 1 from public.user_roles r where r.user_id = x.u and r.role = 'client');

  return jsonb_build_object(
    'window_days', v_days,
    'live_providers', v_live,
    'gate_live_providers', coalesce((public.setting('pilot.gate_live_providers'))::int, 10),
    'completed_visits', v_visits,
    'visits_with_record', v_with_record,
    'record_rate', case when v_visits > 0 then round(v_with_record::numeric / v_visits, 3) end,
    'gate_record_rate', coalesce((public.setting('pilot.gate_record_rate'))::numeric, 0.5),
    'rebook_base', v_rebook_base,
    'rebooked', v_rebooked,
    'rebook_rate', case when v_rebook_base > 0 then round(v_rebooked::numeric / v_rebook_base, 3) end,
    'weekly_active_clients', v_wac,
    'providers', (select count(*) from public.user_roles where role = 'provider'),
    'clients', (select count(*) from public.user_roles where role = 'client'),
    'trials_active', (select count(distinct user_id) from public.plan_grants where source = 'trial' and ends_at > now()),
    'trials_started', (select count(*) from public.plan_grants where source = 'trial' and created_at >= v_since),
    'push_devices', (select count(distinct user_id) from public.push_tokens),
    'events', coalesce((select jsonb_object_agg(name, n) from (
        select e.name, count(*) as n from public.analytics_events e where e.created_at >= v_since group by e.name) t), '{}'::jsonb),
    'opted_out', (select count(*) from public.profiles where analytics_opt_out)
  );
end $$;
revoke execute on function public.admin_pilot_metrics(int) from public, anon;
grant execute on function public.admin_pilot_metrics(int) to authenticated;
