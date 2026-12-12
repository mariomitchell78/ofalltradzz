-- Phase 5, slice 3: push notifications.
-- Database triggers write to an outbox; the `notify` Edge Function sends the outbox
-- through Expo's push service. Notifications never carry beauty record data or
-- message text: only who and when, so a locked screen shows nothing private.

create table public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

create table public.notification_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  booking boolean not null default true,
  messages boolean not null default true,
  waitlist boolean not null default true,
  rebook boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.notification_outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('booking', 'messages', 'waitlist', 'rebook')),
  title text not null check (char_length(title) <= 80),
  body text not null check (char_length(body) <= 180),
  data jsonb not null default '{}'::jsonb,
  dedupe_key text unique,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  attempts int not null default 0,
  last_error text
);
create index notification_outbox_pending on public.notification_outbox (created_at) where sent_at is null;

alter table public.push_tokens enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.notification_outbox enable row level security;
create policy push_tokens_own on public.push_tokens
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notification_prefs_own on public.notification_prefs
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- The outbox is server-only: no client policy.
revoke all on public.push_tokens, public.notification_prefs, public.notification_outbox from anon, authenticated;
grant select, delete on public.push_tokens to authenticated;
grant select, insert (user_id, booking, messages, waitlist, rebook), update (booking, messages, waitlist, rebook, updated_at) on public.notification_prefs to authenticated;

-- Tokens move between accounts when someone signs out and another signs in on the
-- same phone, so registering takes the token over.
create function public.register_push_token(p_token text, p_platform text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if (select count(*) from public.push_tokens t where t.user_id = v_uid) >= 10 then
    delete from public.push_tokens where token = (select t.token from public.push_tokens t where t.user_id = v_uid order by t.last_seen_at limit 1);
  end if;
  insert into public.push_tokens (token, user_id, platform) values (p_token, v_uid, p_platform)
    on conflict (token) do update set user_id = v_uid, platform = excluded.platform, last_seen_at = now();
end $$;
revoke execute on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

-- Queue one notification if the person allows that kind.
create function public.enqueue_notification(p_user uuid, p_kind text, p_title text, p_body text, p_data jsonb default '{}'::jsonb, p_dedupe text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return; end if;
  if exists (select 1 from public.notification_prefs n where n.user_id = p_user and not (to_jsonb(n) ->> p_kind)::boolean) then return; end if;
  insert into public.notification_outbox (user_id, kind, title, body, data, dedupe_key)
    values (p_user, p_kind, left(p_title, 80), left(p_body, 180), coalesce(p_data, '{}'::jsonb), p_dedupe)
    on conflict (dedupe_key) do nothing;
end $$;
revoke execute on function public.enqueue_notification(uuid, text, text, text, jsonb, text) from public, anon, authenticated;

create function public.display_name_of(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select nullif(btrim(pp.business_name), '') from public.provider_profiles pp where pp.user_id = p_user),
    (select nullif(btrim(p.display_name), '') from public.profiles p where p.id = p_user),
    'Someone')
$$;
revoke execute on function public.display_name_of(uuid) from public, anon, authenticated;

-- "Tue Dec 15 at 2:30 PM" in the provider's time zone.
create function public.appt_when(p_at timestamptz, p_provider uuid) returns text
language sql stable security definer set search_path = '' as $$
  select to_char(p_at at time zone coalesce((select timezone from public.provider_profiles where user_id = p_provider), 'UTC'), 'Dy Mon FMDD "at" FMHH12:MI AM')
$$;
revoke execute on function public.appt_when(timestamptz, uuid) from public, anon, authenticated;

create function public.notify_appointment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_when text := public.appt_when(new.starts_at, new.provider_id);
  v_pro text := public.display_name_of(new.provider_id);
  v_data jsonb := jsonb_build_object('type', 'appointment', 'id', new.id);
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      perform public.enqueue_notification(new.provider_id, 'booking', 'New booking request', new.client_name || ' asked for ' || new.service_name || ', ' || v_when, v_data || '{"as":"provider"}');
    elsif new.created_by = new.client_id then
      perform public.enqueue_notification(new.provider_id, 'booking', 'New booking', new.client_name || ' booked ' || new.service_name || ', ' || v_when, v_data || '{"as":"provider"}');
    else
      perform public.enqueue_notification(new.client_id, 'booking', 'You''re booked', new.service_name || ' with ' || v_pro || ', ' || v_when, v_data || '{"as":"client"}');
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    if old.status = 'pending' and new.status = 'confirmed' and v_actor = new.provider_id then
      perform public.enqueue_notification(new.client_id, 'booking', 'Booking confirmed', new.service_name || ' with ' || v_pro || ', ' || v_when, v_data || '{"as":"client"}');
    elsif new.status = 'declined' then
      perform public.enqueue_notification(new.client_id, 'booking', 'Request declined', v_pro || ' can''t take ' || v_when || '. Try another time.', v_data || '{"as":"client"}');
    elsif new.status = 'cancelled' then
      if new.cancelled_by = new.provider_id then
        perform public.enqueue_notification(new.client_id, 'booking', 'Appointment cancelled', v_pro || ' cancelled ' || new.service_name || ', ' || v_when, v_data || '{"as":"client"}');
      elsif new.cancelled_by = new.client_id then
        perform public.enqueue_notification(new.provider_id, 'booking', 'Appointment cancelled', new.client_name || ' cancelled ' || new.service_name || ', ' || v_when, v_data || '{"as":"provider"}');
      else
        -- Cancelled by support: tell both sides, without saying why.
        perform public.enqueue_notification(new.client_id, 'booking', 'Appointment cancelled', new.service_name || ' with ' || v_pro || ', ' || v_when || ' was cancelled.', v_data || '{"as":"client"}');
        perform public.enqueue_notification(new.provider_id, 'booking', 'Appointment cancelled', new.service_name || ' with ' || new.client_name || ', ' || v_when || ' was cancelled.', v_data || '{"as":"provider"}');
      end if;
    end if;
  end if;
  if new.starts_at <> old.starts_at and new.status in ('pending', 'confirmed') then
    if v_actor = new.provider_id then
      perform public.enqueue_notification(new.client_id, 'booking', 'Appointment moved', new.service_name || ' with ' || v_pro || ' is now ' || v_when, v_data || '{"as":"client"}');
    else
      perform public.enqueue_notification(new.provider_id, 'booking', 'Appointment moved', new.client_name || ' moved ' || new.service_name || ' to ' || v_when, v_data || '{"as":"provider"}');
    end if;
  end if;
  return new;
end $$;
create trigger appointments_notify after insert or update of status, starts_at on public.appointments
  for each row execute function public.notify_appointment();

-- Messages: who wrote, never what they wrote.
create function public.notify_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c public.conversations;
  v_to uuid;
begin
  select * into c from public.conversations where id = new.conversation_id;
  v_to := case when new.sender_id = c.client_id then c.provider_id else c.client_id end;
  -- One alert per conversation every 10 minutes, so a burst is one buzz.
  perform public.enqueue_notification(v_to, 'messages', 'New message from ' || public.display_name_of(new.sender_id), 'Open OFALLTRADZZ to read it.',
    jsonb_build_object('type', 'thread', 'id', new.conversation_id),
    'msg:' || new.conversation_id || ':' || v_to || ':' || (extract(epoch from date_trunc('minute', now()))::bigint / 600));
  return new;
end $$;
create trigger messages_notify after insert on public.messages
  for each row execute function public.notify_message();

create function public.notify_waitlist() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.opened_at is not null and old.opened_at is null then
    perform public.enqueue_notification(new.client_id, 'waitlist', 'A time opened up', public.display_name_of(new.provider_id) || ' has an opening in your waitlist dates. Book it before it''s gone.',
      jsonb_build_object('type', 'book', 'service', new.service_id, 'provider', new.provider_id));
  end if;
  return new;
end $$;
create trigger waitlist_notify after update of opened_at on public.waitlist
  for each row execute function public.notify_waitlist();

-- A morning digest for providers: how many clients are due to rebook. Run daily by
-- the notify function or a scheduler. Safe to run more than once a day.
create function public.queue_rebook_digests() returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  n int := 0;
begin
  if (select auth.uid()) is not null and not public.is_staff() then
    raise exception 'staff or server only' using errcode = '42501';
  end if;
  for r in
    select pc.provider_id, count(*) as due
    from public.provider_clients pc
    where pc.rebook_due_on is not null and pc.rebook_due_on <= current_date + 3
      and not exists (select 1 from public.appointments a where a.provider_id = pc.provider_id and a.status in ('pending', 'confirmed') and a.starts_at > now()
                      and (a.provider_client_id = pc.id or (pc.client_id is not null and a.client_id = pc.client_id)))
    group by pc.provider_id
  loop
    perform public.enqueue_notification(r.provider_id, 'rebook', 'Clients due to rebook',
      r.due || case when r.due = 1 then ' client is' else ' clients are' end || ' due back this week. Send them open times from Today.',
      '{"type":"today"}'::jsonb, 'rebook:' || r.provider_id || ':' || current_date);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.queue_rebook_digests() from public, anon;
grant execute on function public.queue_rebook_digests() to authenticated;

-- For the notify function (service role only): take a batch to send, and record results.
create function public.claim_notifications(p_limit int default 100)
returns table (id bigint, user_id uuid, title text, body text, data jsonb, tokens text[])
language sql security definer set search_path = '' as $$
  with picked as (
    select o.id from public.notification_outbox o
    where o.sent_at is null and o.attempts < 5 and o.created_at > now() - interval '1 day'
    order by o.created_at limit least(greatest(p_limit, 1), 500)
    for update skip locked
  ), bumped as (
    update public.notification_outbox o set attempts = o.attempts + 1 from picked where o.id = picked.id
    returning o.id, o.user_id, o.title, o.body, o.data
  )
  select b.id, b.user_id, b.title, b.body, b.data,
    coalesce((select array_agg(t.token) from public.push_tokens t where t.user_id = b.user_id), '{}')
  from bumped b
$$;
create function public.finish_notification(p_id bigint, p_error text default null, p_dead_tokens text[] default '{}')
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.notification_outbox set sent_at = case when p_error is null then now() else sent_at end, last_error = left(p_error, 300) where id = p_id;
  delete from public.push_tokens where token = any (coalesce(p_dead_tokens, '{}'));
end $$;
revoke execute on function public.claim_notifications(int), public.finish_notification(bigint, text, text[]) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.claim_notifications(int), public.finish_notification(bigint, text, text[]) to service_role;
    grant execute on function public.queue_rebook_digests() to service_role;
  end if;
end $$;
