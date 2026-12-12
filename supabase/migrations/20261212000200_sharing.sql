-- Phase 2, slice 2: sharing by QR code (SHARE-1 to SHARE-4) and the provider record view (PROV-2).
--
-- Flow: the client issues a short-lived, single-use code that carries a scope (sections,
-- photos, duration). A signed-in provider redeems it, which creates a share grant. The
-- provider then reads the record only through provider_read_record(), which checks the
-- grant on every call and writes an access log row, so every read is logged. Providers
-- have no direct SELECT on any record table. Revocation takes effect on the next call.
--
-- Codes: 10 characters from a 32-symbol alphabet (50 bits), so they can be typed when a
-- camera is not available. Only the SHA-256 hash is stored. They expire after
-- sharing.qr_token_ttl_seconds (default 300), are single use, and redeem attempts are
-- rate limited per provider, which makes guessing infeasible.

create type public.share_duration as enum ('visit', '30d', 'until_revoked');

create table public.share_codes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_profiles (user_id) on delete cascade,
  code_hash bytea not null unique,
  sections public.record_section_key[] not null check (cardinality(sections) between 1 and 9),
  include_photos boolean not null default false,
  duration public.share_duration not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references public.profiles (id) on delete set null,
  grant_id uuid,
  created_at timestamptz not null default now()
);
create index share_codes_client_created on public.share_codes (client_id, created_at desc);

create table public.share_grants (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.client_profiles (user_id) on delete cascade,
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  include_photos boolean not null default false,
  duration public.share_duration not null,
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at is null or expires_at > starts_at)
);
create index share_grants_provider_client_active on public.share_grants (provider_id, client_id) where revoked_at is null;
create index share_grants_expires on public.share_grants (expires_at);
create index share_grants_client on public.share_grants (client_id, created_at desc);
alter table public.share_codes add constraint share_codes_grant_fk foreign key (grant_id) references public.share_grants (id) on delete set null;

create table public.share_grant_sections (
  grant_id uuid not null references public.share_grants (id) on delete cascade,
  section_key public.record_section_key not null,
  primary key (grant_id, section_key)
);

create table public.access_logs (
  id bigint generated always as identity primary key,
  grant_id uuid references public.share_grants (id) on delete set null,
  client_id uuid not null references public.client_profiles (user_id) on delete cascade,
  provider_id uuid references public.profiles (id) on delete set null,
  action text not null check (action in ('redeem', 'view_record', 'revoke')),
  sections public.record_section_key[] not null default '{}',
  created_at timestamptz not null default now()
);
create index access_logs_client_created on public.access_logs (client_id, created_at desc);
create index access_logs_grant_created on public.access_logs (grant_id, created_at desc);

create table public.share_redeem_attempts (
  id bigint generated always as identity primary key,
  provider_id uuid not null references public.profiles (id) on delete cascade,
  succeeded boolean not null,
  created_at timestamptz not null default now()
);
create index share_redeem_attempts_provider on public.share_redeem_attempts (provider_id, created_at desc);

-- Access logs are evidence: append-only (account deletion cascades excepted).
create function public.block_access_log_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- Only the "set null" that runs when a grant or provider account is deleted.
    if (new.id, new.client_id, new.action, new.sections, new.created_at) is not distinct from (old.id, old.client_id, old.action, old.sections, old.created_at)
       and (new.grant_id is null or new.grant_id = old.grant_id)
       and (new.provider_id is null or new.provider_id = old.provider_id) then
      return new;
    end if;
    raise exception 'access logs are append-only' using errcode = '42501';
  end if;
  if exists (select 1 from public.client_profiles c where c.user_id = old.client_id) then
    raise exception 'access logs are append-only' using errcode = '42501';
  end if;
  return old;
end;
$$;
create trigger access_logs_append_only before update or delete on public.access_logs
  for each row execute function public.block_access_log_changes();

-- True when the calling provider holds an active grant from this client covering the section.
create function public.has_active_grant(p_client uuid, p_section public.record_section_key)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.share_grants g
    join public.share_grant_sections s on s.grant_id = g.id
    where g.client_id = p_client
      and g.provider_id = (select auth.uid())
      and s.section_key = p_section
      and g.revoked_at is null
      and g.starts_at <= now()
      and (g.expires_at is null or g.expires_at > now())
  );
$$;

create function public.share_code_ttl()
returns interval
language sql
stable
security definer
set search_path = ''
as $$
  select make_interval(secs => coalesce((select (value #>> '{}')::int from public.platform_settings where key = 'sharing.qr_token_ttl_seconds'), 300));
$$;

-- Normalizes what a person types: upper case, no spaces or dashes, Crockford look-alikes fixed.
create function public.normalize_share_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g')), 'OIL', '011');
$$;

-- Client: create a share code. Returns the code once; only its hash is stored.
create function public.issue_share_code(
  p_sections public.record_section_key[],
  p_include_photos boolean,
  p_duration public.share_duration
)
returns table (code text, expires_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_bytes bytea;
  v_code text := '';
  v_expires timestamptz := now() + public.share_code_ttl();
  i int;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.client_profiles where user_id = v_uid) then
    raise exception 'only clients can share a record' using errcode = '42501';
  end if;
  if p_sections is null or cardinality(p_sections) = 0 then
    raise exception 'choose at least one section' using errcode = '22023';
  end if;
  if (select count(*) from public.share_codes s where s.client_id = v_uid and s.created_at > now() - interval '1 minute') >= 10 then
    raise exception 'too many codes, try again in a minute' using errcode = '54000';
  end if;

  -- 10 symbols of 5 bits from fully random UUID v4 bytes (bytes 6 and 8 hold version bits).
  v_bytes := substring(uuid_send(gen_random_uuid()) from 1 for 6) || substring(uuid_send(gen_random_uuid()) from 10 for 4);
  for i in 0..9 loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;

  insert into public.share_codes (client_id, code_hash, sections, include_photos, duration, expires_at)
  values (v_uid, sha256(convert_to(v_code, 'UTF8')), (select array_agg(distinct s) from unnest(p_sections) s), coalesce(p_include_photos, false), p_duration, v_expires);

  return query select v_code, v_expires;
end;
$$;

-- Provider: redeem a code. Creates the grant and logs it.
create function public.redeem_share_code(p_code text)
returns table (grant_id uuid, client_id uuid, client_name text, sections public.record_section_key[], expires_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code public.share_codes;
  v_grant uuid;
  v_expires timestamptz;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.provider_profiles where user_id = v_uid) then
    raise exception 'only providers can open a shared record' using errcode = '42501';
  end if;
  if (select count(*) from public.share_redeem_attempts a
      where a.provider_id = v_uid and not a.succeeded and a.created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'too many attempts, try again in a few minutes' using errcode = '54000';
  end if;

  select * into v_code from public.share_codes c
    where c.code_hash = sha256(convert_to(public.normalize_share_code(p_code), 'UTF8'))
    for update;

  if v_code.id is null or v_code.used_at is not null or v_code.expires_at <= now() then
    insert into public.share_redeem_attempts (provider_id, succeeded) values (v_uid, false);
    -- Commit the failed attempt even though we report an error: return no row instead of raising.
    return;
  end if;

  v_expires := case v_code.duration
    when 'visit' then now() + interval '12 hours'
    when '30d' then now() + interval '30 days'
    else null end;

  insert into public.share_grants (client_id, provider_id, include_photos, duration, expires_at)
    values (v_code.client_id, v_uid, v_code.include_photos, v_code.duration, v_expires)
    returning id into v_grant;
  insert into public.share_grant_sections (grant_id, section_key)
    select v_grant, unnest(v_code.sections);
  update public.share_codes set used_at = now(), used_by = v_uid, grant_id = v_grant where id = v_code.id;
  insert into public.share_redeem_attempts (provider_id, succeeded) values (v_uid, true);
  insert into public.access_logs (grant_id, client_id, provider_id, action, sections)
    values (v_grant, v_code.client_id, v_uid, 'redeem', v_code.sections);

  return query
    select v_grant, v_code.client_id, p.display_name, v_code.sections, v_expires
    from public.profiles p where p.id = v_code.client_id;
end;
$$;

-- Client: revoke a grant. Effective on the provider's next request.
create function public.revoke_share_grant(p_grant uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_grant public.share_grants;
begin
  update public.share_grants g set revoked_at = now()
    where g.id = p_grant and g.client_id = v_uid and g.revoked_at is null
    returning * into v_grant;
  if v_grant.id is null then
    raise exception 'grant not found' using errcode = '42501';
  end if;
  insert into public.access_logs (grant_id, client_id, provider_id, action)
    values (v_grant.id, v_uid, v_grant.provider_id, 'revoke');
end;
$$;

-- Provider: read the shared sections of a client's record. Checks the grant and logs the read.
create function public.provider_read_record(p_grant uuid)
returns table (
  entry_id uuid, section_key public.record_section_key, is_flagged boolean, kind public.record_entry_kind,
  author_role public.record_author_role, source public.record_entry_source, version int, data jsonb, note text, updated_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_grant public.share_grants;
  v_sections public.record_section_key[];
begin
  select * into v_grant from public.share_grants g
    where g.id = p_grant and g.provider_id = v_uid and g.revoked_at is null
      and g.starts_at <= now() and (g.expires_at is null or g.expires_at > now());
  if v_grant.id is null then
    raise exception 'this record is no longer shared with you' using errcode = '42501';
  end if;
  select array_agg(s.section_key) into v_sections from public.share_grant_sections s where s.grant_id = v_grant.id;

  insert into public.access_logs (grant_id, client_id, provider_id, action, sections)
    values (v_grant.id, v_grant.client_id, v_uid, 'view_record', v_sections);

  return query
    select e.id, s.section_key, s.is_flagged, e.kind, e.author_role, e.source, e.current_version, v.data, v.note, v.created_at
    from public.record_entries e
    join public.record_sections s on s.id = e.section_id
    join public.record_entry_versions v on v.entry_id = e.id and v.version = e.current_version
    where e.client_id = v_grant.client_id and e.archived_at is null and s.section_key = any (v_sections)
    order by s.is_flagged desc, s.section_key, e.created_at;
end;
$$;

-- Provider: the grants they hold, with the client's display name.
create function public.provider_list_grants()
returns table (
  grant_id uuid, client_id uuid, client_name text, sections public.record_section_key[], include_photos boolean,
  duration public.share_duration, starts_at timestamptz, expires_at timestamptz, revoked_at timestamptz, is_active boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.client_id, p.display_name,
         (select array_agg(s.section_key order by s.section_key) from public.share_grant_sections s where s.grant_id = g.id),
         g.include_photos, g.duration, g.starts_at, g.expires_at, g.revoked_at,
         g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
  from public.share_grants g
  join public.profiles p on p.id = g.client_id
  where g.provider_id = (select auth.uid())
  order by g.created_at desc;
$$;

-- Client: the grants they gave, with the provider's name.
create function public.client_list_grants()
returns table (
  grant_id uuid, provider_id uuid, provider_name text, business_name text, sections public.record_section_key[],
  include_photos boolean, duration public.share_duration, starts_at timestamptz, expires_at timestamptz,
  revoked_at timestamptz, is_active boolean, last_viewed_at timestamptz, view_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.provider_id, p.display_name, pp.business_name,
         (select array_agg(s.section_key order by s.section_key) from public.share_grant_sections s where s.grant_id = g.id),
         g.include_photos, g.duration, g.starts_at, g.expires_at, g.revoked_at,
         g.revoked_at is null and (g.expires_at is null or g.expires_at > now()),
         (select max(l.created_at) from public.access_logs l where l.grant_id = g.id and l.action = 'view_record'),
         (select count(*) from public.access_logs l where l.grant_id = g.id and l.action = 'view_record')
  from public.share_grants g
  join public.profiles p on p.id = g.provider_id
  left join public.provider_profiles pp on pp.user_id = g.provider_id
  where g.client_id = (select auth.uid())
  order by g.created_at desc;
$$;

-- RLS. Clients see their own codes, grants and access log. Providers see their own grants
-- (row only; names come from provider_list_grants). Nobody writes directly.
alter table public.share_codes enable row level security;
alter table public.share_grants enable row level security;
alter table public.share_grant_sections enable row level security;
alter table public.access_logs enable row level security;
alter table public.share_redeem_attempts enable row level security;

create policy share_codes_select_own on public.share_codes
  for select to authenticated using (client_id = (select auth.uid()));
create policy share_grants_select_party on public.share_grants
  for select to authenticated using (client_id = (select auth.uid()) or provider_id = (select auth.uid()));
create policy share_grant_sections_select_party on public.share_grant_sections
  for select to authenticated
  using (exists (select 1 from public.share_grants g where g.id = grant_id and (g.client_id = (select auth.uid()) or g.provider_id = (select auth.uid()))));
create policy access_logs_select_own on public.access_logs
  for select to authenticated using (client_id = (select auth.uid()));
-- share_redeem_attempts: no policies; only the redeem function touches it.

revoke all on public.share_codes, public.share_grants, public.share_grant_sections, public.access_logs, public.share_redeem_attempts from anon, authenticated;
grant select (id, client_id, sections, include_photos, duration, expires_at, used_at, grant_id, created_at) on public.share_codes to authenticated;
grant select on public.share_grants, public.share_grant_sections, public.access_logs to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'public.issue_share_code(public.record_section_key[], boolean, public.share_duration)',
    'public.redeem_share_code(text)',
    'public.revoke_share_grant(uuid)',
    'public.provider_read_record(uuid)',
    'public.provider_list_grants()',
    'public.client_list_grants()',
    'public.has_active_grant(uuid, public.record_section_key)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  execute 'revoke execute on function public.share_code_ttl() from public, anon, authenticated';
  execute 'revoke execute on function public.block_access_log_changes() from public, anon, authenticated';
end $$;
