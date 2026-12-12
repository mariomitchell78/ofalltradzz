-- Phase 3, slice 6: one-to-one messaging between a client and a provider.
-- A thread opens only for a connected pair (a booking, a client-list link or a
-- share). Messages are written only through send_message, which checks
-- membership, blocks and a rate limit. Messages never carry record data.

create function public.are_connected(p_client uuid, p_provider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.appointments where client_id = p_client and provider_id = p_provider)
      or exists (select 1 from public.provider_clients where client_id = p_client and provider_id = p_provider)
      or exists (select 1 from public.share_grants where client_id = p_client and provider_id = p_provider)
$$;
revoke execute on function public.are_connected(uuid, uuid) from public, anon, authenticated;

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles (id) on delete cascade,
  provider_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  unique (client_id, provider_id),
  check (client_id <> provider_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  kind text not null default 'text' check (kind in ('text', 'appointment', 'photo')),
  body text check (char_length(body) <= 2000),
  appointment_id uuid references public.appointments (id) on delete set null,
  photo_path text,
  created_at timestamptz not null default now(),
  check (coalesce((kind = 'text' and char_length(btrim(body)) >= 1)
      or kind = 'appointment'
      or (kind = 'photo' and photo_path is not null), false))
);
create index messages_conversation_idx on public.messages (conversation_id, created_at desc);
create index messages_sender_recent_idx on public.messages (sender_id, created_at desc);

create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  reported_id uuid references public.profiles (id) on delete set null,
  conversation_id uuid references public.conversations (id) on delete set null,
  message_id uuid references public.messages (id) on delete set null,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'safety', 'other')),
  details text check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  resolution_note text check (char_length(resolution_note) <= 1000),
  handled_by uuid references public.profiles (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index reports_status_idx on public.reports (status, created_at);

create function public.is_conversation_member(p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.conversations c
                 where c.id = p_conversation and (select auth.uid()) in (c.client_id, c.provider_id))
$$;
revoke execute on function public.is_conversation_member(uuid) from public, anon;
grant execute on function public.is_conversation_member(uuid) to authenticated;

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.conversation_reads enable row level security;
alter table public.reports enable row level security;

create policy conversations_members on public.conversations
  for select to authenticated
  using ((select auth.uid()) in (client_id, provider_id));
create policy messages_members on public.messages
  for select to authenticated
  using (public.is_conversation_member(conversation_id));
create policy conversation_reads_own on public.conversation_reads
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy reports_own_or_staff on public.reports
  for select to authenticated
  using (reporter_id = (select auth.uid()) or public.is_staff());

revoke all on public.conversations, public.messages, public.conversation_reads, public.reports from anon, authenticated;
grant select on public.conversations, public.messages, public.conversation_reads, public.reports to authenticated;

-- ---------- Functions ----------
create function public.open_conversation(p_other uuid, p_as text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_client uuid;
  v_provider uuid;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_as = 'client' then
    if not public.has_app_role('client') then raise exception 'sign in as a client' using errcode = '42501'; end if;
    v_client := v_uid; v_provider := p_other;
  elsif p_as = 'provider' then
    if not public.has_app_role('provider') then raise exception 'sign in as a provider' using errcode = '42501'; end if;
    v_client := p_other; v_provider := v_uid;
  else
    raise exception 'p_as must be client or provider' using errcode = '22023';
  end if;
  if not public.are_connected(v_client, v_provider) then
    raise exception 'not_connected: you can message people you have booked or connected with' using errcode = '42501';
  end if;
  if public.is_blocked_between(v_client, v_provider) then
    raise exception 'blocked: messaging is turned off between you' using errcode = '42501';
  end if;
  insert into public.conversations (client_id, provider_id) values (v_client, v_provider)
  on conflict (client_id, provider_id) do nothing;
  select id into v_id from public.conversations where client_id = v_client and provider_id = v_provider;
  return v_id;
end;
$$;

create function public.send_message(p_conversation uuid, p_body text default null, p_kind text default 'text',
                                    p_appointment uuid default null, p_photo_path text default null)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  c public.conversations;
  m public.messages;
begin
  select * into c from public.conversations where id = p_conversation and v_uid in (client_id, provider_id);
  if not found then raise exception 'not a member of this conversation' using errcode = '42501'; end if;
  if public.is_blocked_between(c.client_id, c.provider_id) then
    raise exception 'blocked: messaging is turned off between you' using errcode = '42501';
  end if;
  if (select count(*) from public.messages where sender_id = v_uid and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'rate_limited: slow down a little' using errcode = 'P0001';
  end if;
  if p_kind = 'appointment' and not exists (
       select 1 from public.appointments a where a.id = p_appointment and a.client_id = c.client_id and a.provider_id = c.provider_id) then
    raise exception 'that appointment is not between you' using errcode = '42501';
  end if;
  if p_kind = 'photo' and (p_photo_path is null or p_photo_path !~ ('^' || c.id::text || '/[0-9a-f-]{36}\.jpg$')) then
    raise exception 'bad photo path' using errcode = '22023';
  end if;
  insert into public.messages (conversation_id, sender_id, kind, body, appointment_id, photo_path)
  values (c.id, v_uid, p_kind, nullif(btrim(p_body), ''), case when p_kind = 'appointment' then p_appointment end,
          case when p_kind = 'photo' then p_photo_path end)
  returning * into m;
  update public.conversations set last_message_at = m.created_at where id = c.id;
  insert into public.conversation_reads (conversation_id, user_id, last_read_at) values (c.id, v_uid, m.created_at)
  on conflict (conversation_id, user_id) do update set last_read_at = excluded.last_read_at;
  return m;
end;
$$;

create function public.mark_conversation_read(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_conversation_member(p_conversation) then
    raise exception 'not a member of this conversation' using errcode = '42501';
  end if;
  insert into public.conversation_reads (conversation_id, user_id) values (p_conversation, (select auth.uid()))
  on conflict (conversation_id, user_id) do update set last_read_at = now();
end;
$$;

create function public.list_conversations()
returns table (conversation_id uuid, other_id uuid, other_name text, my_side text, last_body text, last_kind text,
               last_at timestamptz, unread int, blocked boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id,
         o.other_id,
         case when o.side = 'client' then coalesce(pp.business_name, op.display_name, 'Provider')
              else coalesce(pc.display_name, op.display_name, 'Client') end,
         o.side,
         lm.body, lm.kind, lm.created_at,
         (select count(*)::int from public.messages m
           where m.conversation_id = c.id and m.sender_id is distinct from (select auth.uid())
             and m.created_at > coalesce(r.last_read_at, '-infinity')),
         public.is_blocked_between(c.client_id, c.provider_id)
  from public.conversations c
  cross join lateral (select case when c.client_id = (select auth.uid()) then 'client' else 'provider' end as side,
                             case when c.client_id = (select auth.uid()) then c.provider_id else c.client_id end as other_id) o
  left join public.profiles op on op.id = o.other_id
  left join public.provider_profiles pp on pp.user_id = c.provider_id
  left join lateral (select display_name from public.provider_clients x
                     where x.provider_id = c.provider_id and x.client_id = c.client_id limit 1) pc on true
  left join public.conversation_reads r on r.conversation_id = c.id and r.user_id = (select auth.uid())
  left join lateral (select body, kind, created_at from public.messages m
                     where m.conversation_id = c.id order by created_at desc limit 1) lm on true
  where (select auth.uid()) in (c.client_id, c.provider_id)
  order by coalesce(lm.created_at, c.created_at) desc
$$;

create function public.report_user(p_reported uuid, p_reason text, p_details text default null,
                                   p_conversation uuid default null, p_message uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_reported = v_uid then raise exception 'you cannot report yourself' using errcode = '22023'; end if;
  if p_conversation is not null and not exists (
       select 1 from public.conversations c where c.id = p_conversation
         and v_uid in (c.client_id, c.provider_id) and p_reported in (c.client_id, c.provider_id)) then
    raise exception 'not a member of this conversation' using errcode = '42501';
  end if;
  if p_message is not null and not exists (
       select 1 from public.messages m where m.id = p_message and m.conversation_id = p_conversation and m.sender_id = p_reported) then
    raise exception 'that message is not from this person' using errcode = '22023';
  end if;
  if (select count(*) from public.reports where reporter_id = v_uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'rate_limited: too many reports today' using errcode = 'P0001';
  end if;
  insert into public.reports (reporter_id, reported_id, conversation_id, message_id, reason, details)
  values (v_uid, p_reported, p_conversation, p_message, p_reason, nullif(btrim(p_details), ''))
  returning id into v_id;
  return v_id;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'open_conversation(uuid, text)', 'send_message(uuid, text, text, uuid, text)', 'mark_conversation_read(uuid)',
    'list_conversations()', 'report_user(uuid, text, text, uuid, uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- Photos ----------
-- Private bucket, <conversation_id>/<uuid>.jpg. Members read; members upload into their thread.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-photos', 'message-photos', false, 10485760, '{image/jpeg}')
on conflict (id) do nothing;

create policy message_photos_member_read on storage.objects
  for select to authenticated
  using (bucket_id = 'message-photos'
         and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
         and public.is_conversation_member(((storage.foldername(name))[1])::uuid));
create policy message_photos_member_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'message-photos'
              and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
              and public.is_conversation_member(((storage.foldername(name))[1])::uuid)
              and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$');

-- ---------- Realtime ----------
-- Live updates for new messages (RLS still applies to what each person receives).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;
