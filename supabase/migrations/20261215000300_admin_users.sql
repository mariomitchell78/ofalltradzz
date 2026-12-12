-- Phase 5, slice 4: admin users, suspension, and audited settings and flags.
-- Staff can find accounts and act on them. They still cannot read beauty records:
-- nothing here touches record tables or share grants.

-- ---------- Audited config changes carry a reason ----------
create or replace function public.audit_config_change()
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
  insert into public.admin_audit_logs (actor_id, action, target_table, target_id, before, after, reason)
  values (
    v_actor,
    lower(tg_op),
    tg_table_name,
    coalesce(new.key, old.key),
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end,
    nullif(current_setting('app.audit_reason', true), '')
  );
  return coalesce(new, old);
end;
$$;

create function public.admin_set_setting(p_key text, p_value jsonb, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_old jsonb;
begin
  if not public.has_app_role('admin') then raise exception 'admins only' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'a reason is required' using errcode = '22023'; end if;
  select value into v_old from public.platform_settings where key = p_key for update;
  if not found then raise exception 'no such setting' using errcode = 'P0002'; end if;
  if p_value is null or jsonb_typeof(p_value) <> jsonb_typeof(v_old) then
    raise exception 'the new value must be the same kind (%) as the old one', jsonb_typeof(v_old) using errcode = '22023';
  end if;
  perform set_config('app.audit_reason', btrim(p_reason), true);
  update public.platform_settings set value = p_value where key = p_key;
  perform set_config('app.audit_reason', '', true);
end $$;

create function public.admin_set_flag(p_key text, p_enabled boolean, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_app_role('admin') then raise exception 'admins only' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'a reason is required' using errcode = '22023'; end if;
  perform set_config('app.audit_reason', btrim(p_reason), true);
  update public.feature_flags set enabled = p_enabled where key = p_key;
  if not found then raise exception 'no such flag' using errcode = 'P0002'; end if;
  perform set_config('app.audit_reason', '', true);
end $$;

-- ---------- Suspension ----------
create table public.account_suspensions (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 300),
  suspended_by uuid references public.profiles (id) on delete set null,
  suspended_at timestamptz not null default now()
);
alter table public.account_suspensions enable row level security;
create policy account_suspensions_select on public.account_suspensions
  for select to authenticated using (user_id = (select auth.uid()) or public.is_staff());
revoke all on public.account_suspensions from anon, authenticated;
grant select on public.account_suspensions to authenticated;

create function public.is_suspended(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_suspensions s where s.user_id = p_user)
$$;
revoke execute on function public.is_suspended(uuid) from public, anon, authenticated;

-- A suspended person keeps their own record and can export or delete their data,
-- but cannot reach other people: no bookings, messages, invites or waitlists, and
-- their provider page stays hidden.
create function public.refuse_if_suspended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_suspended((select auth.uid())) then
    raise exception 'suspended: this account is suspended. Contact support.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger appointments_suspended before insert on public.appointments for each row execute function public.refuse_if_suspended();
create trigger messages_suspended before insert on public.messages for each row execute function public.refuse_if_suspended();
create trigger conversations_suspended before insert on public.conversations for each row execute function public.refuse_if_suspended();
create trigger waitlist_suspended before insert on public.waitlist for each row execute function public.refuse_if_suspended();
create trigger invites_suspended before insert on public.invites for each row execute function public.refuse_if_suspended();
create trigger services_suspended before insert on public.services for each row execute function public.refuse_if_suspended();

create function public.keep_suspended_hidden() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_public and public.is_suspended(new.user_id) then
    raise exception 'suspended: this account is suspended. Contact support.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger provider_profiles_suspended before insert or update of is_public on public.provider_profiles
  for each row execute function public.keep_suspended_hidden();

create function public.admin_suspend_user(p_user uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := (select auth.uid());
begin
  if not public.has_app_role('admin') then raise exception 'admins only' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'a reason is required' using errcode = '22023'; end if;
  if p_user = v_actor then raise exception 'you cannot suspend yourself' using errcode = '22023'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'no such user' using errcode = 'P0002'; end if;
  insert into public.account_suspensions (user_id, reason, suspended_by) values (p_user, btrim(p_reason), v_actor)
    on conflict (user_id) do update set reason = excluded.reason, suspended_by = excluded.suspended_by, suspended_at = now();
  update public.provider_profiles set is_public = false where user_id = p_user and is_public;
  -- Future requests made by or to this person are cancelled so nobody shows up for nothing.
  update public.appointments set status = 'cancelled', cancelled_by = v_actor, cancel_reason = 'Cancelled by OFALLTRADZZ support'
   where (provider_id = p_user or client_id = p_user) and status in ('pending', 'confirmed') and starts_at > now();
  insert into public.admin_audit_logs (actor_id, action, target_table, target_id, reason)
    values (v_actor, 'user.suspend', 'profiles', p_user::text, btrim(p_reason));
end $$;

create function public.admin_restore_user(p_user uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := (select auth.uid());
begin
  if not public.has_app_role('admin') then raise exception 'admins only' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'a reason is required' using errcode = '22023'; end if;
  delete from public.account_suspensions where user_id = p_user;
  if not found then raise exception 'this account is not suspended' using errcode = 'P0002'; end if;
  -- The provider page stays hidden; the provider turns it back on themselves.
  insert into public.admin_audit_logs (actor_id, action, target_table, target_id, reason)
    values (v_actor, 'user.restore', 'profiles', p_user::text, btrim(p_reason));
end $$;

-- ---------- Users list for staff ----------
-- Account facts only: no record, no messages, no client lists.
create function public.admin_list_users(p_query text default null)
returns table (user_id uuid, email text, display_name text, roles text[], created_at timestamptz,
               plan text, plan_ends_at timestamptz, is_public boolean, suspended_at timestamptz, suspended_reason text)
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := nullif(btrim(coalesce(p_query, '')), '');
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  return query
  select p.id, u.email::text, p.display_name,
    coalesce((select array_agg(r.role::text order by r.role) from public.user_roles r where r.user_id = p.id), '{}'),
    p.created_at, public.plan_of(p.id),
    (select max(g.ends_at) from public.plan_grants g where g.user_id = p.id and g.ends_at > now()),
    (select pp.is_public from public.provider_profiles pp where pp.user_id = p.id),
    s.suspended_at, s.reason
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.account_suspensions s on s.user_id = p.id
  where v_q is null
     or u.email ilike '%' || v_q || '%'
     or p.display_name ilike '%' || v_q || '%'
     or exists (select 1 from public.provider_profiles pp where pp.user_id = p.id and (pp.business_name ilike '%' || v_q || '%' or pp.handle = lower(v_q)))
     or p.id::text = v_q
  order by p.created_at desc
  limit 200;
end $$;

-- Everyone can ask whether they themselves are suspended (the app shows a banner).
create function public.my_suspension()
returns table (reason text, suspended_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.reason, s.suspended_at from public.account_suspensions s where s.user_id = (select auth.uid())
$$;

revoke execute on function public.admin_set_setting(text, jsonb, text), public.admin_set_flag(text, boolean, text),
  public.admin_suspend_user(uuid, text), public.admin_restore_user(uuid, text), public.admin_list_users(text), public.my_suspension() from public, anon;
grant execute on function public.admin_set_setting(text, jsonb, text), public.admin_set_flag(text, boolean, text),
  public.admin_suspend_user(uuid, text), public.admin_restore_user(uuid, text), public.admin_list_users(text), public.my_suspension() to authenticated;
