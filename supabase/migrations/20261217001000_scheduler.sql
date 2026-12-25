-- Phase 6 launch slice 2: the scheduler.
-- pg_cron runs the jobs below. The push job calls the notify Edge Function through pg_net with
-- a random secret that lives only in the database (private schema, not exposed by the API):
-- the function checks it with notify_secret_ok(), callable only by the service role.
-- Nothing is scheduled until configure_scheduler(<functions url>) runs: the deploy workflow
-- calls it with the project's own URL, so the same migration works for test and production.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.job_settings (
  name text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
revoke all on private.job_settings from public, anon, authenticated;
insert into private.job_settings (name, value)
  -- Two v4 UUIDs come from the server's strong random source (about 244 random bits).
  values ('notify_secret', encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex'))
  on conflict (name) do nothing;

-- The extensions, where the platform has them (Supabase does; a plain test database does not).
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
  end if;
end $$;

-- For the notify function: is this the scheduler's secret? (constant-time compare)
create function public.notify_secret_ok(p_secret text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v text := (select value from private.job_settings where name = 'notify_secret');
begin
  if v is null or p_secret is null or length(p_secret) <> length(v) then return false; end if;
  return sha256(convert_to(p_secret, 'UTF8')) = sha256(convert_to(v, 'UTF8'));
end $$;
revoke execute on function public.notify_secret_ok(text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.notify_secret_ok(text) to service_role;
  end if;
end $$;

-- Installs (or reinstalls) every job. Safe to run again. Service role or the database owner only.
create function public.configure_scheduler(p_functions_url text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_url text := rtrim(p_functions_url, '/');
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

  -- Push: every minute, send what is waiting in the outbox.
  perform cron.schedule('oft-notify', '* * * * *', $job$
    select net.http_post(
      url := (select value from private.job_settings where name = 'functions_url') || '/notify',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-notify-secret', (select value from private.job_settings where name = 'notify_secret')),
      body := '{}'::jsonb,
      timeout_milliseconds := 20000)
  $job$);
  -- Daily at 16:00 UTC (8 AM Pacific): rebook digests for providers, then the rebook campaigns.
  perform cron.schedule('oft-rebook-digest', '0 16 * * *', 'select public.queue_rebook_digests()');
  perform cron.schedule('oft-rebook-campaigns', '15 16 * * *', 'select public.run_rebook_campaigns()');
  -- Nightly clean-ups.
  perform cron.schedule('oft-purge-sharing', '10 9 * * *', 'select public.purge_expired_sharing_data()');
  perform cron.schedule('oft-purge-errors', '20 9 * * *', 'select public.purge_client_errors()');
  -- Keep pg_cron's own history small.
  perform cron.schedule('oft-purge-cron-history', '30 9 * * *', $job$delete from cron.job_run_details where end_time < now() - interval '7 days'$job$);
  return 'scheduled 6 jobs';
end $$;
revoke execute on function public.configure_scheduler(text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.configure_scheduler(text) to service_role;
  end if;
end $$;

-- Staff can see that the jobs run (admin > Launch checks uses this too).
create function public.admin_scheduler_status()
returns table (job_name text, schedule text, last_run timestamptz, last_status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_app_role('admin') and not public.has_app_role('support') then
    raise exception 'staff only' using errcode = '42501';
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  return query execute $q$
    select j.jobname::text, j.schedule::text, d.end_time, d.status::text
    from cron.job j
    left join lateral (select end_time, status from cron.job_run_details r where r.jobid = j.jobid order by r.start_time desc limit 1) d on true
    where j.jobname like 'oft-%' order by j.jobname
  $q$;
end $$;
revoke execute on function public.admin_scheduler_status() from public, anon;
grant execute on function public.admin_scheduler_status() to authenticated;
