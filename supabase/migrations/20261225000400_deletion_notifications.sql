-- Round 2, Phase 2: account deletion that finishes, and notifications that arrive once.
--
-- 1. Account deletion: nothing blocks it, the other side of an upcoming visit is told, the
--    person's name and words leave the visits that stay in the other person's calendar, and every
--    file is listed from storage itself, so a file with no row is found too.
-- 2. Photos nobody may use any more are listed for an hourly clean-up.
-- 3. Notifications: one run owns an alert at a time, failures wait longer each time, delivery
--    receipts are checked, and an alert that is no longer true is not sent. Service names stay
--    off the lock screen.
-- 4. Visit reminders come from the server, so they follow moves and cancellations.
-- 5. When the provider moves a visit, the client is asked whether the new time works.

-- ---------- 1. Account deletion ----------
-- A person who granted a role or changed a setting could not be deleted.
alter table public.user_roles drop constraint user_roles_granted_by_fkey,
  add constraint user_roles_granted_by_fkey foreign key (granted_by) references public.profiles (id) on delete set null;
alter table public.platform_settings drop constraint platform_settings_updated_by_fkey,
  add constraint platform_settings_updated_by_fkey foreign key (updated_by) references public.profiles (id) on delete set null;
alter table public.feature_flags drop constraint feature_flags_updated_by_fkey,
  add constraint feature_flags_updated_by_fkey foreign key (updated_by) references public.profiles (id) on delete set null;
-- The audit log never changes, so it keeps the id of a deleted staff account. The id alone names no one.
alter table public.admin_audit_logs drop constraint admin_audit_logs_actor_id_fkey;

-- What was deleted, without saying who. user_id is held only until the deletion finishes.
create table public.account_deletions (
  id bigint generated always as identity primary key,
  user_id uuid unique,
  was_provider boolean not null,
  visits_cancelled int not null default 0,
  files_removed int,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  check ((user_id is null) = (finished_at is not null))
);
alter table public.account_deletions enable row level security;
revoke all on public.account_deletions from anon, authenticated;

-- Visit history is append-only, except that account deletion clears the person's own words.
create or replace function public.block_history_changes() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.appointments where id = old.appointment_id) then
    return old; -- cascade from a deleted appointment
  end if;
  if tg_op = 'UPDATE' and (new.id, new.appointment_id, new.status, new.starts_at, new.created_at)
       is not distinct from (old.id, old.appointment_id, old.status, old.starts_at, old.created_at)
     and (new.changed_by is null or new.changed_by = old.changed_by)
     and (new.note is null or new.note = old.note)
     and (new.note is not distinct from old.note or current_setting('app.erasing_account', true) = 'on') then
    return new; -- account deletion clears the author, and the reason they gave
  end if;
  raise exception 'appointment history is append-only' using errcode = '42501';
end $$;

-- Step 1 of delete-account (service role only). Safe to run again if a later step fails.
create function public.prepare_account_deletion(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_provider boolean; v_cancelled int;
begin
  perform 1 from public.profiles where id = p_user for update;
  if not found then raise exception 'no such account' using errcode = 'P0002'; end if;
  if exists (select 1 from public.user_roles where user_id = p_user and role in ('admin', 'support')) then
    raise exception 'staff_account: remove the staff role first' using errcode = 'P0001';
  end if;
  v_provider := exists (select 1 from public.provider_profiles where user_id = p_user);

  -- Free the time, end the visit's share and tell the other person (the usual triggers do both).
  update public.appointments set status = 'cancelled', cancelled_by = p_user, cancel_reason = null
   where (client_id = p_user or provider_id = p_user) and status in ('pending', 'confirmed') and starts_at > now();
  get diagnostics v_cancelled = row_count;

  -- Alerts already sent to other people that name this person.
  delete from public.notification_outbox o
   where o.user_id <> p_user and (o.sent_at is not null or o.skipped is not null)
     and (exists (select 1 from public.appointments a where a.id::text = o.data ->> 'id' and p_user in (a.client_id, a.provider_id))
       or exists (select 1 from public.conversations c where c.id::text = o.data ->> 'id' and p_user in (c.client_id, c.provider_id)));

  -- Visits stay in the provider's calendar and totals, without the person's name or words.
  perform set_config('app.erasing_account', 'on', true);
  update public.appointment_status_history h set note = null
   where h.note is not null and (h.changed_by = p_user
     or exists (select 1 from public.appointments a where a.id = h.appointment_id and a.client_id = p_user));
  perform set_config('app.erasing_account', 'off', true);
  update public.appointments set client_name = 'Deleted client', client_note = null, cancel_reason = null where client_id = p_user;

  -- The provider's client list. An entry the app made from this account loses its details. One the
  -- provider typed or imported is the provider's own record: it is only unlinked (see
  -- docs/phase-6/data-retention.md, which needs legal approval).
  update public.provider_clients
     set display_name = 'Deleted client', email = null, phone = null, private_note = null, tags = '{}', rebook_due_on = null
   where client_id = p_user and source in ('booking', 'invite');
  update public.provider_clients set rebook_due_on = null where client_id = p_user;

  delete from public.feedback where user_id = p_user;

  insert into public.account_deletions (user_id, was_provider, visits_cancelled) values (p_user, v_provider, v_cancelled)
    on conflict (user_id) do update set visits_cancelled = public.account_deletions.visits_cancelled + excluded.visits_cancelled;
end $$;

-- Step 2: every file that belongs to the person, from storage itself. Call until it returns nothing.
create function public.account_files(p_user uuid, p_limit int default 500)
returns table (bucket text, name text)
language sql stable security definer set search_path = '' as $$
  select o.bucket_id, o.name from storage.objects o
   where (o.bucket_id in ('progress-photos', 'licenses', 'portfolio', 'before-after') and split_part(o.name, '/', 1) = p_user::text)
      or (o.bucket_id = 'message-photos' and exists (
            select 1 from public.conversations c where c.id::text = split_part(o.name, '/', 1) and p_user in (c.client_id, c.provider_id)))
      or (o.bucket_id = 'before-after' and exists (
            select 1 from public.before_after_requests r where r.client_id = p_user and o.name in (r.before_path, r.after_path)))
   limit least(greatest(p_limit, 1), 1000)
$$;

-- Step 4, after the sign-in account is gone.
create function public.finish_account_deletion(p_user uuid, p_files int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where id = p_user) then
    raise exception 'the account still exists' using errcode = 'P0001';
  end if;
  update public.account_deletions set user_id = null, finished_at = now(), files_removed = p_files where user_id = p_user;
end $$;

-- ---------- 2. Files nobody may use any more ----------
-- The cleanup function removes these every hour, through the storage API, and asks again.
create function public.files_to_erase(p_limit int default 500)
returns table (bucket text, name text, reason text)
language sql stable security definer set search_path = '' as $$
  select x.bucket_id, x.name, x.reason from (
    select o.bucket_id, o.name, case
      when o.bucket_id in ('progress-photos', 'licenses', 'portfolio', 'before-after')
        and not exists (select 1 from public.profiles p where p.id::text = split_part(o.name, '/', 1)) then 'account deleted'
      when o.bucket_id = 'message-photos'
        and not exists (select 1 from public.conversations c where c.id::text = split_part(o.name, '/', 1)) then 'conversation deleted'
      when o.bucket_id = 'before-after' and exists (select 1 from public.before_after_requests r
        where o.name in (r.before_path, r.after_path) and r.status in ('declined', 'withdrawn')) then 'client said no'
      -- A day's grace, so a photo still being sent is left alone.
      when o.bucket_id = 'before-after' and o.created_at < now() - interval '1 day'
        and not exists (select 1 from public.before_after_requests r where o.name in (r.before_path, r.after_path)) then 'never sent'
      when o.bucket_id = 'portfolio' and o.created_at < now() - interval '1 day'
        and not exists (select 1 from public.portfolio_items i where i.storage_path = o.name) then 'not on a portfolio'
    end as reason
    from storage.objects o
    where o.bucket_id in ('progress-photos', 'licenses', 'portfolio', 'before-after', 'message-photos')
  ) x where x.reason is not null
  limit least(greatest(p_limit, 1), 1000)
$$;
create index before_after_before_path_idx on public.before_after_requests (before_path);
create index before_after_after_path_idx on public.before_after_requests (after_path);

-- ---------- 3. Notifications ----------
alter table public.notification_outbox
  add column next_attempt_at timestamptz not null default now(),
  add column expires_at timestamptz not null default now() + interval '1 day',
  add column skipped text,              -- why it was not sent: no device, replaced by a newer one, no longer true
  add column remind_for timestamptz;    -- a reminder is true only while the visit is still at this time
drop index public.notification_outbox_pending;
create index notification_outbox_pending on public.notification_outbox (next_attempt_at) where sent_at is null and skipped is null;

-- Expo answers twice: a ticket when it takes the alert, and a receipt when Apple or Google does.
create table public.push_receipts (
  ticket_id text primary key check (char_length(ticket_id) <= 100),
  outbox_id bigint not null references public.notification_outbox (id) on delete cascade,
  token text not null,
  sent_at timestamptz not null default now(),
  check_after timestamptz not null default now() + interval '15 minutes'
);
create index push_receipts_outbox_id_idx on public.push_receipts (outbox_id);
create index push_receipts_due on public.push_receipts (check_after);
alter table public.push_receipts enable row level security;
revoke all on public.push_receipts from anon, authenticated;

drop function public.enqueue_notification(uuid, text, text, text, jsonb, text);
create function public.enqueue_notification(p_user uuid, p_kind text, p_title text, p_body text, p_data jsonb default '{}'::jsonb,
  p_dedupe text default null, p_expires timestamptz default null, p_remind_for timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return; end if;
  if exists (select 1 from public.notification_prefs n where n.user_id = p_user and not (to_jsonb(n) ->> p_kind)::boolean) then return; end if;
  -- Several changes to one visit before the next run: only the last one matters.
  if p_data ->> 'type' = 'appointment' and p_remind_for is null then
    update public.notification_outbox set skipped = 'replaced'
     where user_id = p_user and data ->> 'type' = 'appointment' and data ->> 'id' = p_data ->> 'id' and remind_for is null
       and sent_at is null and skipped is null and attempts = 0;
  end if;
  insert into public.notification_outbox (user_id, kind, title, body, data, dedupe_key, expires_at, remind_for)
    values (p_user, p_kind, left(p_title, 80), left(p_body, 180), coalesce(p_data, '{}'::jsonb), p_dedupe, coalesce(p_expires, now() + interval '1 day'), p_remind_for)
    on conflict (dedupe_key) do nothing;
end $$;

-- "Tue Dec 15 at 2:30 PM PST", on the business clock. The zone matters to a client somewhere else.
create or replace function public.appt_when(p_at timestamptz, p_provider uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_was text := current_setting('TimeZone'); v text;
begin
  perform set_config('TimeZone', coalesce((select timezone from public.provider_profiles where user_id = p_provider), 'UTC'), true);
  v := to_char(p_at, 'Dy Mon FMDD "at" FMHH12:MI AM TZ');
  perform set_config('TimeZone', v_was, true);
  return v;
end $$;

-- Who and when. Never the service, which can say something private about a person.
create or replace function public.notify_appointment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_when text := public.appt_when(new.starts_at, new.provider_id);
  v_pro text := public.display_name_of(new.provider_id);
  v_data jsonb := jsonb_build_object('type', 'appointment', 'id', new.id);
  v_client jsonb := v_data || '{"as":"client"}';
  v_provider jsonb := v_data || '{"as":"provider"}';
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      perform public.enqueue_notification(new.provider_id, 'booking', 'New booking request', new.client_name || ', ' || v_when, v_provider);
    elsif new.created_by = new.client_id then
      perform public.enqueue_notification(new.provider_id, 'booking', 'New booking', new.client_name || ', ' || v_when, v_provider);
    else
      perform public.enqueue_notification(new.client_id, 'booking', 'You''re booked', 'With ' || v_pro || ', ' || v_when, v_client);
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    if old.status = 'pending' and new.status = 'confirmed' and v_actor = new.provider_id then
      perform public.enqueue_notification(new.client_id, 'booking', 'Booking confirmed', 'With ' || v_pro || ', ' || v_when, v_client);
    elsif new.status = 'declined' then
      perform public.enqueue_notification(new.client_id, 'booking', 'Request declined', v_pro || ' can''t take ' || v_when || '. Try another time.', v_client);
    elsif new.status = 'cancelled' then
      if new.cancelled_by = new.provider_id then
        perform public.enqueue_notification(new.client_id, 'booking', 'Appointment cancelled', v_pro || ' cancelled your visit, ' || v_when, v_client);
      elsif new.cancelled_by = new.client_id then
        perform public.enqueue_notification(new.provider_id, 'booking', 'Appointment cancelled', new.client_name || ' cancelled, ' || v_when, v_provider);
      else
        -- Cancelled by support: tell both sides, without saying why.
        perform public.enqueue_notification(new.client_id, 'booking', 'Appointment cancelled', 'Your visit with ' || v_pro || ', ' || v_when || ' was cancelled.', v_client);
        perform public.enqueue_notification(new.provider_id, 'booking', 'Appointment cancelled', 'Your visit with ' || new.client_name || ', ' || v_when || ' was cancelled.', v_provider);
      end if;
    end if;
  end if;
  if new.starts_at <> old.starts_at and new.status in ('pending', 'confirmed') then
    if v_actor = new.provider_id then
      perform public.enqueue_notification(new.client_id, 'booking', 'New time for your visit', v_pro || ' moved it to ' || v_when || '. Open to say if it works.', v_client);
    else
      perform public.enqueue_notification(new.provider_id, 'booking', 'Appointment moved', new.client_name || ' moved to ' || v_when, v_provider);
    end if;
  end if;
  return new;
end $$;

-- Take a batch to send. A claimed alert belongs to this run for 10 minutes, longer than the
-- function can live, so the next run a minute later cannot send it again.
drop function public.claim_notifications(int);
create function public.claim_notifications(p_limit int default 100)
returns table (id bigint, user_id uuid, title text, body text, data jsonb, tokens text[])
language plpgsql security definer set search_path = '' as $$
begin
  -- A reminder for a visit that was moved or cancelled.
  update public.notification_outbox o set skipped = 'visit changed'
   where o.remind_for is not null and o.sent_at is null and o.skipped is null and not exists (
     select 1 from public.appointments a where a.id::text = o.data ->> 'id' and a.status = 'confirmed' and a.starts_at = o.remind_for);
  return query
  with picked as (
    select o.id from public.notification_outbox o
    where o.sent_at is null and o.skipped is null and o.attempts < 5 and o.next_attempt_at <= now() and o.expires_at > now()
    order by o.created_at limit least(greatest(p_limit, 1), 500)
    for update skip locked
  ), bumped as (
    update public.notification_outbox o set attempts = o.attempts + 1, next_attempt_at = now() + interval '10 minutes'
      from picked where o.id = picked.id
    returning o.id, o.user_id, o.title, o.body, o.data
  )
  select b.id, b.user_id, b.title, b.body, b.data,
    coalesce((select array_agg(t.token) from public.push_tokens t where t.user_id = b.user_id), '{}')
  from bumped b;
end $$;

-- p_tickets: [{"id": "<expo ticket>", "token": "<device>"}]
drop function public.finish_notification(bigint, text, text[]);
create function public.finish_notification(p_id bigint, p_error text default null, p_dead_tokens text[] default '{}',
  p_tickets jsonb default '[]'::jsonb, p_skipped text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.notification_outbox set
    sent_at = case when p_error is null and p_skipped is null then now() end,
    skipped = p_skipped,
    last_error = left(p_error, 300),
    -- After a failure: 2, 4, 8, then 16 minutes.
    next_attempt_at = case when p_error is null then next_attempt_at else now() + make_interval(mins => (2 ^ attempts)::int) end
   where id = p_id and sent_at is null;
  delete from public.push_tokens where token = any (coalesce(p_dead_tokens, '{}'));
  insert into public.push_receipts (ticket_id, outbox_id, token)
    select t ->> 'id', p_id, t ->> 'token' from jsonb_array_elements(coalesce(p_tickets, '[]'::jsonb)) t
     where t ->> 'id' is not null and exists (select 1 from public.notification_outbox o where o.id = p_id)
    on conflict do nothing;
end $$;

create function public.claim_receipts(p_limit int default 300)
returns table (ticket_id text)
language sql security definer set search_path = '' as $$
  with picked as (
    select r.ticket_id from public.push_receipts r where r.check_after <= now()
    order by r.check_after limit least(greatest(p_limit, 1), 1000) for update skip locked
  )
  update public.push_receipts r set check_after = now() + interval '30 minutes' from picked where r.ticket_id = picked.ticket_id
  returning r.ticket_id
$$;

-- p_results: [{"id": "<ticket>", "error": null | "<Expo error>"}]. A ticket Expo has no receipt for yet is left out.
create function public.finish_receipts(p_results jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.notification_outbox o set last_error = left('not delivered: ' || (x ->> 'error'), 300)
    from jsonb_array_elements(p_results) x join public.push_receipts r on r.ticket_id = x ->> 'id'
   where o.id = r.outbox_id and x ->> 'error' is not null;
  -- The app was removed from that phone. A phone that registered again since is kept.
  delete from public.push_tokens t using jsonb_array_elements(p_results) x, public.push_receipts r
   where r.ticket_id = x ->> 'id' and x ->> 'error' = 'DeviceNotRegistered' and t.token = r.token and t.last_seen_at <= r.sent_at;
  delete from public.push_receipts r using jsonb_array_elements(p_results) x where r.ticket_id = x ->> 'id';
end $$;

-- Alerts name people, so they are kept for 30 days only.
create function public.purge_notifications() returns void
language sql security definer set search_path = '' as $$
  delete from public.push_receipts where sent_at < now() - interval '1 day';
  delete from public.notification_outbox where created_at < now() - interval '30 days';
$$;

-- ---------- 4. Visit reminders ----------
-- 6 PM the evening before, on the business clock, and 2 hours before. Runs every 5 minutes. The key
-- holds the visit's time, so a reminder goes once, and a moved visit gets new ones.
create function public.queue_visit_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; v_evening timestamptz; v_soon timestamptz; v_time text; n int := 0;
begin
  for r in
    select a.id, a.client_id, a.provider_id, a.starts_at, pp.timezone as tz,
      -- When the visit got its present time. Someone who books late does not need the earlier reminder.
      (select min(h.created_at) from public.appointment_status_history h where h.appointment_id = a.id and h.starts_at = a.starts_at) as since
    from public.appointments a join public.provider_profiles pp on pp.user_id = a.provider_id
    where a.status = 'confirmed' and a.client_id is not null and a.starts_at > now() + interval '15 minutes' and a.starts_at < now() + interval '32 hours'
  loop
    v_evening := ((r.starts_at at time zone r.tz)::date - 1 + time '18:00') at time zone r.tz;
    v_soon := r.starts_at - interval '2 hours';
    v_time := regexp_replace(public.appt_when(r.starts_at, r.provider_id), '^.* at ', '');
    if now() >= v_evening and now() < v_evening + interval '2 hours' and r.since < v_evening then
      perform public.enqueue_notification(r.client_id, 'booking', 'Your visit is tomorrow', 'With ' || public.display_name_of(r.provider_id) || ' at ' || v_time,
        jsonb_build_object('type', 'appointment', 'id', r.id, 'as', 'client'),
        'remind:evening:' || r.id || ':' || extract(epoch from r.starts_at)::bigint, v_evening + interval '3 hours', r.starts_at);
      n := n + 1;
    elsif now() >= v_soon and r.since < v_soon then
      perform public.enqueue_notification(r.client_id, 'booking', 'Your visit is soon', 'With ' || public.display_name_of(r.provider_id) || ' at ' || v_time,
        jsonb_build_object('type', 'appointment', 'id', r.id, 'as', 'client'),
        'remind:soon:' || r.id || ':' || extract(epoch from r.starts_at)::bigint, r.starts_at, r.starts_at);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ---------- 5. A provider moves a visit ----------
-- Set while the client has not answered: the time the client last agreed to. The visit stays
-- booked meanwhile, so the client does not lose their place.
alter table public.appointments add column moved_from timestamptz;

create or replace function public.clear_attendance_on_move()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.starts_at is distinct from old.starts_at then
    new.client_confirmed_at := null;
    new.moved_from := case when new.client_id is not null and new.client_id <> new.provider_id and (select auth.uid()) = new.provider_id
      then nullif(coalesce(old.moved_from, old.starts_at), new.starts_at) end;
  end if;
  return new;
end $$;

create or replace function public.confirm_attendance(p_appointment uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.appointments set client_confirmed_at = now(), moved_from = null
  where id = p_appointment and client_id = (select auth.uid()) and status = 'confirmed' and starts_at > now();
  if not found then raise exception 'not_confirmable: only an upcoming confirmed visit can be confirmed' using errcode = 'P0001'; end if;
end $$;

-- The client names the time they saw, so they cannot agree to one that changed a moment ago.
create function public.accept_new_time(p_appointment uuid, p_starts_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  update public.appointments set moved_from = null
   where id = p_appointment and client_id = (select auth.uid()) and status = 'confirmed' and starts_at = p_starts_at and starts_at > now() and moved_from is not null
  returning * into a;
  if a.id is null then raise exception 'time_changed: this visit changed again' using errcode = 'P0001'; end if;
  perform public.enqueue_notification(a.provider_id, 'booking', 'New time accepted', a.client_name || ' can make ' || public.appt_when(a.starts_at, a.provider_id),
    jsonb_build_object('type', 'appointment', 'id', a.id, 'as', 'provider'));
end $$;

-- ---------- Schedule ----------
create or replace function public.configure_scheduler(p_functions_url text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_url text := rtrim(p_functions_url, '/');
  v_call text := $job$
    select net.http_post(
      url := (select value from private.job_settings where name = 'functions_url') || '/%s',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-notify-secret', (select value from private.job_settings where name = 'notify_secret')),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000)
  $job$;
begin
  if v_url !~ '^https://[a-z0-9-]+\.supabase\.co/functions/v1$' and v_url !~ '^http://(127\.0\.0\.1|localhost|kong|host\.docker\.internal)(:[0-9]+)?/functions/v1$' then
    raise exception 'expected https://<project>.supabase.co/functions/v1' using errcode = '22023';
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    return 'pg_cron or pg_net is not installed here; nothing scheduled';
  end if;
  insert into private.job_settings (name, value, updated_at) values ('functions_url', v_url, now())
    on conflict (name) do update set value = excluded.value, updated_at = now();

  -- Every minute: send what is waiting. Every 5 minutes: queue the visit reminders that are due.
  perform cron.schedule('oft-notify', '* * * * *', format(v_call, 'notify'));
  perform cron.schedule('oft-visit-reminders', '*/5 * * * *', 'select public.queue_visit_reminders()');
  -- Hourly: remove files nobody may use any more.
  perform cron.schedule('oft-cleanup-files', '40 * * * *', format(v_call, 'cleanup-files'));
  -- Daily at 16:00 UTC (8 AM Pacific): rebook digests for providers, then the rebook campaigns.
  perform cron.schedule('oft-rebook-digest', '0 16 * * *', 'select public.queue_rebook_digests()');
  perform cron.schedule('oft-rebook-campaigns', '15 16 * * *', 'select public.run_rebook_campaigns()');
  -- Nightly clean-ups.
  perform cron.schedule('oft-purge-sharing', '10 9 * * *', 'select public.purge_expired_sharing_data()');
  perform cron.schedule('oft-purge-errors', '20 9 * * *', 'select public.purge_client_errors()');
  perform cron.schedule('oft-purge-notifications', '25 9 * * *', 'select public.purge_notifications()');
  perform cron.schedule('oft-purge-cron-history', '30 9 * * *', $job$delete from cron.job_run_details where end_time < now() - interval '7 days'$job$);
  return 'scheduled 9 jobs';
end $$;

-- ---------- Launch checks ----------
alter function public.launch_preflight() rename to launch_preflight_v1;
revoke execute on function public.launch_preflight_v1() from public, anon, authenticated;
create function public.launch_preflight()
returns table (check_name text, ok boolean, detail text)
language plpgsql stable security definer set search_path = '' as $$
begin
  return query select * from public.launch_preflight_v1();
  return query select 'notifications moving', not exists (
      select 1 from public.notification_outbox o where o.sent_at is null and o.skipped is null and o.attempts = 0 and o.expires_at > now() and o.created_at < now() - interval '10 minutes'),
    'an alert waiting more than 10 minutes means the notify job is not running';
  return query select 'notifications arriving', (select count(*) filter (where o.last_error is not null) * 10 <= count(*) from public.notification_outbox o
      where o.created_at > now() - interval '1 day' and (o.sent_at is not null or o.last_error is not null)),
    'at most 1 in 10 of the last day''s alerts had an error';
  return query select 'removed photos erased', not exists (select 1 from public.files_to_erase(1)),
    'photos of deleted accounts, and pairs a client declined or withdrew, are removed within the hour';
  return query select 'account deletions finished', not exists (select 1 from public.account_deletions d where d.finished_at is null and d.created_at < now() - interval '1 hour'),
    'a deletion that started must finish; the person can try again from the app';
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'prepare_account_deletion(uuid)', 'account_files(uuid, int)', 'finish_account_deletion(uuid, int)', 'files_to_erase(int)',
    'claim_notifications(int)', 'finish_notification(bigint, text, text[], jsonb, text)', 'claim_receipts(int)', 'finish_receipts(jsonb)',
    'purge_notifications()', 'queue_visit_reminders()',
    'enqueue_notification(uuid, text, text, text, jsonb, text, timestamptz, timestamptz)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    if f not like 'enqueue%' then execute format('grant execute on function public.%s to service_role', f); end if;
  end loop;
end $$;
revoke execute on function public.accept_new_time(uuid, timestamptz), public.launch_preflight() from public, anon;
grant execute on function public.accept_new_time(uuid, timestamptz), public.launch_preflight() to authenticated;
