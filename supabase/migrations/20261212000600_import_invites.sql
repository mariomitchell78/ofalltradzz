-- Phase 2, slice 6: client import and invites (GROW-1).
-- provider_clients: a provider's own client list (imported from CSV, added by hand, or
-- linked through an invite). Only that provider can see it. Linking a client never grants
-- record access: the client still chooses what to share, by code.
-- invites: single-use codes (hash only), valid 30 days.
--   'claim'   provider -> client: "claim your record", links the client to the provider's list.
--   'stylist' client -> provider: "bring your stylist", adds the client to the provider's list.

create type public.invite_kind as enum ('claim', 'stylist');

create table public.provider_clients (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 120),
  email text check (email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  phone text check (phone is null or char_length(phone) <= 32),
  source text not null check (source in ('import', 'manual', 'invite')),
  client_id uuid references public.client_profiles (user_id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index provider_clients_email on public.provider_clients (provider_id, lower(email)) where email is not null;
create unique index provider_clients_linked on public.provider_clients (provider_id, client_id) where client_id is not null;
create index provider_clients_provider on public.provider_clients (provider_id, display_name);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  kind public.invite_kind not null,
  inviter_id uuid not null references public.profiles (id) on delete cascade,
  provider_client_id uuid references public.provider_clients (id) on delete cascade,
  code_hash bytea not null unique,
  expires_at timestamptz not null default now() + interval '30 days',
  accepted_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create index invites_inviter on public.invites (inviter_id, created_at desc);

alter table public.provider_clients enable row level security;
alter table public.invites enable row level security;

create policy provider_clients_own on public.provider_clients
  for select to authenticated using (provider_id = (select auth.uid()));
create policy provider_clients_insert_own on public.provider_clients
  for insert to authenticated
  with check (provider_id = (select auth.uid()) and source = 'manual' and client_id is null);
create policy provider_clients_update_own on public.provider_clients
  for update to authenticated using (provider_id = (select auth.uid())) with check (provider_id = (select auth.uid()));
create policy provider_clients_delete_own on public.provider_clients
  for delete to authenticated using (provider_id = (select auth.uid()));
create policy invites_select_own on public.invites
  for select to authenticated using (inviter_id = (select auth.uid()));

revoke all on public.provider_clients, public.invites from anon, authenticated;
grant select, delete on public.provider_clients to authenticated;
grant insert (provider_id, display_name, email, phone, source) on public.provider_clients to authenticated;
grant update (display_name, email, phone) on public.provider_clients to authenticated;
grant select (id, kind, inviter_id, provider_client_id, expires_at, accepted_at, created_at) on public.invites to authenticated;

-- Shared code generator: 10 symbols, 50 bits, Crockford alphabet.
create function public.new_code10()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_bytes bytea := substring(uuid_send(gen_random_uuid()) from 1 for 6) || substring(uuid_send(gen_random_uuid()) from 10 for 4);
  v_code text := '';
  i int;
begin
  for i in 0..9 loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return v_code;
end;
$$;
revoke execute on function public.new_code10() from public, anon, authenticated;

-- Provider: bulk import (CSV parsed on the device). Skips rows whose email is already listed.
create function public.provider_import_clients(p_rows jsonb)
returns table (inserted int, skipped int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_total int;
  v_ins int;
begin
  if not exists (select 1 from public.provider_profiles where user_id = v_uid) then
    raise exception 'only providers can import clients' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'send up to 2000 rows' using errcode = '22023';
  end if;
  v_total := jsonb_array_length(p_rows);
  with src as (
    select distinct on (coalesce(lower(nullif(btrim(r ->> 'email'), '')), gen_random_uuid()::text))
      left(btrim(r ->> 'name'), 120) as display_name,
      lower(nullif(btrim(r ->> 'email'), '')) as email,
      left(nullif(btrim(r ->> 'phone'), ''), 32) as phone
    from jsonb_array_elements(p_rows) r
    where coalesce(btrim(r ->> 'name'), '') <> ''
      and (nullif(btrim(r ->> 'email'), '') is null or btrim(r ->> 'email') ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
  ), ins as (
    insert into public.provider_clients (provider_id, display_name, email, phone, source)
    select v_uid, display_name, email, phone, 'import' from src
    on conflict (provider_id, lower(email)) where email is not null do nothing
    returning 1
  )
  select count(*) into v_ins from ins;
  return query select v_ins, v_total - v_ins;
end;
$$;

-- Create an invite. Providers invite a listed client to claim their record; clients invite a stylist.
create function public.create_invite(p_kind public.invite_kind, p_provider_client uuid default null)
returns table (code text, expires_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := public.new_code10();
  v_exp timestamptz := now() + interval '30 days';
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_kind = 'claim' then
    if not exists (select 1 from public.provider_clients pc where pc.id = p_provider_client and pc.provider_id = v_uid) then
      raise exception 'client not found' using errcode = '42501';
    end if;
  elsif not exists (select 1 from public.client_profiles where user_id = v_uid) then
    raise exception 'only clients can invite a stylist' using errcode = '42501';
  end if;
  if (select count(*) from public.invites i where i.inviter_id = v_uid and i.created_at > now() - interval '1 hour') >= 100 then
    raise exception 'too many invites, try again later' using errcode = '54000';
  end if;
  insert into public.invites (kind, inviter_id, provider_client_id, code_hash, expires_at)
    values (p_kind, v_uid, case when p_kind = 'claim' then p_provider_client end, sha256(convert_to(v_code, 'UTF8')), v_exp);
  return query select v_code, v_exp;
end;
$$;

-- Accept an invite. Returns who invited you. Never shares record data.
create function public.accept_invite(p_code text)
returns table (kind public.invite_kind, inviter_id uuid, inviter_name text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_inv public.invites;
  v_name text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select * into v_inv from public.invites i
    where i.code_hash = sha256(convert_to(public.normalize_share_code(p_code), 'UTF8')) for update;
  if v_inv.id is null or v_inv.accepted_at is not null or v_inv.expires_at <= now() or v_inv.inviter_id = v_uid then
    return;
  end if;

  if v_inv.kind = 'claim' then
    if not exists (select 1 from public.client_profiles where user_id = v_uid) then
      raise exception 'sign in as a client to accept this invite' using errcode = '42501';
    end if;
    -- If this client is already linked under another row, keep that link and drop the duplicate.
    if exists (select 1 from public.provider_clients pc where pc.provider_id = v_inv.inviter_id and pc.client_id = v_uid) then
      null;
    else
      update public.provider_clients set client_id = v_uid where id = v_inv.provider_client_id;
    end if;
  else
    if not exists (select 1 from public.provider_profiles where user_id = v_uid) then
      raise exception 'sign in as a provider to accept this invite' using errcode = '42501';
    end if;
    insert into public.provider_clients (provider_id, display_name, source, client_id)
      select v_uid, coalesce(p.display_name, 'Client'), 'invite', v_inv.inviter_id from public.profiles p where p.id = v_inv.inviter_id
      on conflict (provider_id, client_id) where client_id is not null do nothing;
  end if;

  update public.invites set accepted_by = v_uid, accepted_at = now() where id = v_inv.id;
  select coalesce(pp.business_name, p.display_name) into v_name
    from public.profiles p left join public.provider_profiles pp on pp.user_id = p.id where p.id = v_inv.inviter_id;
  return query select v_inv.kind, v_inv.inviter_id, v_name;
end;
$$;

-- Clients: the providers who have them on their list (names only), so the client knows.
create function public.client_list_connections()
returns table (provider_id uuid, provider_name text, since timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select pc.provider_id, coalesce(pp.business_name, p.display_name), pc.created_at
  from public.provider_clients pc
  join public.profiles p on p.id = pc.provider_id
  left join public.provider_profiles pp on pp.user_id = pc.provider_id
  where pc.client_id = (select auth.uid())
  order by pc.created_at desc;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.provider_import_clients(jsonb)',
    'public.create_invite(public.invite_kind, uuid)',
    'public.accept_invite(text)',
    'public.client_list_connections()'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
