-- Phase 1: identity, roles and profiles.
-- Every table has RLS enabled and defaults to deny. Roles are rows in user_roles,
-- which is the single source of truth; JWT claims are a cache for UX only.

create type public.app_role as enum ('client', 'provider', 'studio_owner', 'studio_staff', 'admin', 'support');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 80),
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references public.profiles (id),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.client_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  service_interests text[] not null default '{}',
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.provider_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  business_name text check (char_length(business_name) between 1 and 120),
  bio text check (char_length(bio) <= 2000),
  city text,
  region text,
  country text not null default 'US',
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Role helper. security definer so policies can call it without recursive RLS;
-- empty search_path guards against object shadowing.
create function public.has_app_role(p_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid()) and ur.role = p_role
  );
$$;

create function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_app_role('admin') or public.has_app_role('support');
$$;

-- Keep updated_at honest.
create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger client_profiles_touch before update on public.client_profiles
  for each row execute function public.touch_updated_at();
create trigger provider_profiles_touch before update on public.provider_profiles
  for each row execute function public.touch_updated_at();

-- New auth user -> profile row. Display name comes from sign-up metadata if present.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 80), ''));
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Self-service role selection: a signed-in user may give themselves client and/or
-- provider. Every other role is granted only by an admin (see admin_grant_role).
create function public.select_role(p_role public.app_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_role not in ('client', 'provider') then
    raise exception 'role % cannot be self-selected', p_role using errcode = '42501';
  end if;

  insert into public.user_roles (user_id, role, granted_by)
  values (v_uid, p_role, v_uid)
  on conflict do nothing;

  if p_role = 'client' then
    insert into public.client_profiles (user_id) values (v_uid) on conflict do nothing;
  else
    insert into public.provider_profiles (user_id) values (v_uid) on conflict do nothing;
  end if;
end;
$$;

-- RLS
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.client_profiles enable row level security;
alter table public.provider_profiles enable row level security;

create policy profiles_select_own_or_staff on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.is_staff());
-- Public provider names are readable so booking pages can show who you book with.
create policy profiles_select_public_providers on public.profiles
  for select to anon, authenticated
  using (exists (select 1 from public.provider_profiles pp where pp.user_id = profiles.id and pp.is_public));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy user_roles_select_own_or_staff on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_staff());
-- No insert/update/delete policies: changes go through select_role / admin_grant_role.

create policy client_profiles_select_own_or_staff on public.client_profiles
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_staff());
create policy client_profiles_update_own on public.client_profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy provider_profiles_select on public.provider_profiles
  for select to anon, authenticated
  using (is_public or user_id = (select auth.uid()) or public.is_staff());
create policy provider_profiles_update_own on public.provider_profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Table privileges: least privilege on top of RLS.
revoke all on public.profiles, public.user_roles, public.client_profiles, public.provider_profiles from anon, authenticated;
grant select on public.profiles, public.provider_profiles to anon;
grant select, update (display_name, avatar_path) on public.profiles to authenticated;
grant select on public.user_roles to authenticated;
grant select, update (service_interests, onboarding_completed_at) on public.client_profiles to authenticated;
grant select, update (business_name, bio, city, region, country, is_public) on public.provider_profiles to authenticated;

revoke execute on function public.select_role(public.app_role) from public, anon;
grant execute on function public.select_role(public.app_role) to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
