-- Phase 1: configurable platform settings, feature flags and an append-only admin audit log.
-- Prices, fees and credits are data here, never constants in app code.

create table public.admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target_table text,
  target_id text,
  before jsonb,
  after jsonb,
  reason text,
  created_at timestamptz not null default now()
);
create index admin_audit_logs_created_at_idx on public.admin_audit_logs (created_at desc);
create index admin_audit_logs_actor_idx on public.admin_audit_logs (actor_id, created_at desc);

create table public.platform_settings (
  key text primary key check (key ~ '^[a-z][a-z0-9_.]{1,63}$'),
  value jsonb not null,
  description text not null,
  is_public boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

create table public.feature_flags (
  key text primary key check (key ~ '^[a-z][a-z0-9_.]{1,63}$'),
  enabled boolean not null default false,
  rollout_percent smallint not null default 0 check (rollout_percent between 0 and 100),
  description text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

-- The audit log cannot be changed or deleted, by anyone, including the service role.
create function public.forbid_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'admin_audit_logs is append-only' using errcode = '42501';
end;
$$;
create trigger admin_audit_logs_append_only before update or delete on public.admin_audit_logs
  for each row execute function public.forbid_audit_mutation();

-- Any change to settings or flags is written to the audit log with the actor.
create function public.audit_config_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if tg_op in ('INSERT', 'UPDATE') then
    new.updated_at := now();
    new.updated_by := v_actor;
  end if;
  insert into public.admin_audit_logs (actor_id, action, target_table, target_id, before, after)
  values (
    v_actor,
    lower(tg_op),
    tg_table_name,
    coalesce(new.key, old.key),
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;
create trigger platform_settings_audit before insert or update or delete on public.platform_settings
  for each row execute function public.audit_config_change();
create trigger feature_flags_audit before insert or update or delete on public.feature_flags
  for each row execute function public.audit_config_change();

-- Admin-only role grants, always audited with a reason.
create function public.admin_grant_role(p_user uuid, p_role public.app_role, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if not public.has_app_role('admin') then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'a reason is required' using errcode = '22023';
  end if;
  insert into public.user_roles (user_id, role, granted_by) values (p_user, p_role, v_actor)
  on conflict do nothing;
  insert into public.admin_audit_logs (actor_id, action, target_table, target_id, after, reason)
  values (v_actor, 'grant_role', 'user_roles', p_user::text, jsonb_build_object('role', p_role), p_reason);
end;
$$;

create function public.admin_revoke_role(p_user uuid, p_role public.app_role, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if not public.has_app_role('admin') then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'a reason is required' using errcode = '22023';
  end if;
  if p_user = v_actor and p_role = 'admin' then
    raise exception 'admins cannot revoke their own admin role' using errcode = '42501';
  end if;
  delete from public.user_roles where user_id = p_user and role = p_role;
  insert into public.admin_audit_logs (actor_id, action, target_table, target_id, before, reason)
  values (v_actor, 'revoke_role', 'user_roles', p_user::text, jsonb_build_object('role', p_role), p_reason);
end;
$$;

alter table public.admin_audit_logs enable row level security;
alter table public.platform_settings enable row level security;
alter table public.feature_flags enable row level security;

create policy audit_select_admin on public.admin_audit_logs
  for select to authenticated using (public.has_app_role('admin'));

create policy settings_select on public.platform_settings
  for select to anon, authenticated using (is_public or public.is_staff());
create policy settings_admin_write on public.platform_settings
  for all to authenticated using (public.has_app_role('admin')) with check (public.has_app_role('admin'));

create policy flags_select on public.feature_flags
  for select to authenticated using (true);
create policy flags_admin_write on public.feature_flags
  for all to authenticated using (public.has_app_role('admin')) with check (public.has_app_role('admin'));

revoke all on public.admin_audit_logs, public.platform_settings, public.feature_flags from anon, authenticated;
grant select on public.admin_audit_logs to authenticated;
grant select on public.platform_settings to anon;
grant select, insert, update, delete on public.platform_settings, public.feature_flags to authenticated;

revoke execute on function public.admin_grant_role(uuid, public.app_role, text) from public, anon;
revoke execute on function public.admin_revoke_role(uuid, public.app_role, text) from public, anon;
grant execute on function public.admin_grant_role(uuid, public.app_role, text) to authenticated;
grant execute on function public.admin_revoke_role(uuid, public.app_role, text) to authenticated;

-- Initial configuration (hypotheses from the Phase 0 baseline; change in admin, not code).
-- Inserted with no actor, so audit rows show actor_id null = migration.
insert into public.platform_settings (key, value, description, is_public) values
  ('pricing.provider_pro.monthly_usd', '29.99', 'Provider Pro monthly price (hypothesis, unvalidated)', true),
  ('pricing.studio_pro.monthly_usd', '79.99', 'Studio Pro monthly price (hypothesis, unvalidated)', true),
  ('fees.platform_take_rate', '0.015', 'Platform fee on processed GMV, free tier (hypothesis)', true),
  ('fees.pro_take_rate_discount', '0.5', 'Share of platform fee waived for Pro providers (hypothesis)', true),
  ('sharing.qr_token_ttl_seconds', '300', 'Lifetime of a check-in QR token', false);

insert into public.feature_flags (key, enabled, description) values
  ('payments', false, 'In-app deposits and checkout (Phase 3)'),
  ('discover', false, 'Provider discovery and matching (Phase 3)'),
  ('sms_reminders', false, 'SMS reminders, requires opt-in consent (P1)');
