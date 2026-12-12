-- Launch slice 7: our own crash and error reports (decision E3: no Sentry).
-- The app sends a short report when a screen crashes or an error goes
-- unhandled. Reports never carry record contents: the app sends only the error
-- message, stack, screen path, version and platform, and the server also masks
-- emails and long numbers. Kept 30 days.

create table public.client_errors (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('render', 'js', 'promise')),
  fatal boolean not null default false,
  message text not null check (char_length(message) <= 500),
  stack text check (char_length(stack) <= 4000),
  screen text check (char_length(screen) <= 200),
  app_version text check (char_length(app_version) <= 60),
  platform text check (platform in ('ios', 'android', 'web'))
);
create index client_errors_created_idx on public.client_errors (created_at desc);
create index client_errors_user_id_idx on public.client_errors (user_id);
alter table public.client_errors enable row level security;
revoke all on public.client_errors from public, anon, authenticated;

create or replace function public.mask_personal(p text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(
           regexp_replace(coalesce(p, ''), '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g'),
           '\d{6,}', '[number]', 'g');
$$;
revoke execute on function public.mask_personal(text) from public, anon, authenticated;

-- Signed-out callers can report too (a crash on the sign-in screen matters), with a tighter shared cap.
create or replace function public.report_client_error(
  p_kind text, p_message text, p_stack text default null, p_screen text default null,
  p_app_version text default null, p_platform text default null, p_fatal boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is not null then
    if (select count(*) from public.client_errors where user_id = v_uid and created_at > now() - interval '1 day') >= 50 then return; end if;
  elsif (select count(*) from public.client_errors where user_id is null and created_at > now() - interval '1 hour') >= 200 then
    return;
  end if;
  insert into public.client_errors (user_id, kind, fatal, message, stack, screen, app_version, platform)
  values (v_uid,
          case when p_kind in ('render', 'js', 'promise') then p_kind else 'js' end,
          coalesce(p_fatal, false),
          left(public.mask_personal(nullif(btrim(p_message), '')), 500),
          left(public.mask_personal(p_stack), 4000),
          left(regexp_replace(coalesce(p_screen, ''), '[?#].*$', ''), 200),
          left(p_app_version, 60),
          case when p_platform in ('ios', 'android', 'web') then p_platform end);
exception when not_null_violation then
  return; -- an empty message is not worth keeping
end $$;
revoke execute on function public.report_client_error(text, text, text, text, text, text, boolean) from public;
grant execute on function public.report_client_error(text, text, text, text, text, text, boolean) to anon, authenticated;

-- Staff: errors grouped by message, newest first. No user ids, only how many people.
create or replace function public.admin_list_client_errors(p_days int default 7)
returns table (message text, kind text, fatal boolean, reports int, people int, first_seen timestamptz, last_seen timestamptz,
               versions text[], platforms text[], screens text[], sample_stack text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  return query
    select e.message, max(e.kind), bool_or(e.fatal), count(*)::int, count(distinct e.user_id)::int, min(e.created_at), max(e.created_at),
           array_agg(distinct e.app_version) filter (where e.app_version is not null),
           array_agg(distinct e.platform) filter (where e.platform is not null),
           (array_agg(distinct e.screen) filter (where e.screen <> ''))[1:5],
           (array_agg(e.stack order by e.created_at desc))[1]
    from public.client_errors e
    where e.created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 30))
    group by e.message
    order by max(e.created_at) desc
    limit 200;
end $$;
revoke execute on function public.admin_list_client_errors(int) from public, anon;
grant execute on function public.admin_list_client_errors(int) to authenticated;

-- Retention: 30 days. Scheduled with the other jobs in slice 2.
create or replace function public.purge_client_errors()
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if (select auth.uid()) is not null and not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  delete from public.client_errors where created_at < now() - interval '30 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.purge_client_errors() from public, anon;
grant execute on function public.purge_client_errors() to authenticated;

-- The user's own reports are part of their data export.
alter function public.export_my_data() rename to export_my_data_v9;
revoke execute on function public.export_my_data_v9() from public, anon, authenticated;
create function public.export_my_data()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return public.export_my_data_v9() || jsonb_build_object(
    'version', 10,
    'error_reports', coalesce((select jsonb_agg(jsonb_build_object('created_at', e.created_at, 'kind', e.kind, 'message', e.message, 'screen', e.screen,
      'app_version', e.app_version, 'platform', e.platform) order by e.created_at) from public.client_errors e where e.user_id = v_uid), '[]'::jsonb));
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
