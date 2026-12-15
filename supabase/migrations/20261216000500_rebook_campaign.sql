-- Phase 6 slice B: automatic rebook campaign (prototype "Studio": "Sent automatically 6 weeks
-- after each retwist. 11 clients booked from it this month.").
--
-- A provider turns it on with a wait in weeks, an optional service and a message. When a
-- client's last completed visit is that old and they have nothing booked, the client gets
-- the message in the app from the provider, once per visit. Clients who never messaged or
-- booked with the provider can't be reached (same rules as messaging), and blocked pairs are
-- skipped by send_message.
--
-- Sending runs through run_rebook_campaigns(). Until a scheduler is set up (launch slice 2),
-- the app runs the provider's own campaign when they open Studio; staff can run all.

create table public.rebook_campaigns (
  provider_id uuid primary key references public.provider_profiles (user_id) on delete cascade,
  enabled boolean not null default false,
  weeks int not null default 6 check (weeks between 1 and 26),
  service_id uuid references public.services (id) on delete set null,
  message text not null default 'Hi {name}, it''s been a while since your {service}. Want to book your next one?'
    check (char_length(btrim(message)) between 5 and 500),
  updated_at timestamptz not null default now()
);
alter table public.rebook_campaigns enable row level security;
revoke all on public.rebook_campaigns from anon, authenticated;
create policy rebook_campaigns_own on public.rebook_campaigns for all to authenticated
  using (provider_id = (select auth.uid())) with check (provider_id = (select auth.uid()) and public.has_app_role('provider'));
grant select, insert (provider_id, enabled, weeks, service_id, message), update (enabled, weeks, service_id, message, updated_at)
  on public.rebook_campaigns to authenticated;

create table public.rebook_campaign_sends (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  appointment_id uuid not null unique references public.appointments (id) on delete cascade,
  sent_at timestamptz not null default now()
);
create index rebook_sends_provider_idx on public.rebook_campaign_sends (provider_id, sent_at desc);
alter table public.rebook_campaign_sends enable row level security;
revoke all on public.rebook_campaign_sends from anon, authenticated;
create policy rebook_sends_own on public.rebook_campaign_sends for select to authenticated using (provider_id = (select auth.uid()));
grant select on public.rebook_campaign_sends to authenticated;

-- Sends what is due for one provider, as that provider. Internal.
create function public.run_rebook_campaign_for(p_provider uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare c public.rebook_campaigns; a record; v_conv uuid; v_n int := 0; v_body text; v_name text;
begin
  select * into c from public.rebook_campaigns where provider_id = p_provider and enabled;
  if c.provider_id is null then return 0; end if;
  if exists (select 1 from public.account_suspensions s where s.user_id = p_provider) then return 0; end if;
  for a in
    select ap.id, ap.client_id, ap.service_name, coalesce(nullif(split_part(btrim(coalesce(pr.display_name, '')), ' ', 1), ''), 'there') as first_name
    from public.appointments ap
    left join public.profiles pr on pr.id = ap.client_id
    where ap.provider_id = p_provider and ap.client_id is not null and ap.status = 'completed'
      and (c.service_id is null or ap.service_id = c.service_id)
      and ap.ends_at <= now() - make_interval(weeks => c.weeks)
      and ap.ends_at > now() - make_interval(weeks => c.weeks + 4)
      and not exists (select 1 from public.rebook_campaign_sends s where s.appointment_id = ap.id)
      -- Only the latest visit, and only if nothing is booked.
      and not exists (select 1 from public.appointments later where later.provider_id = p_provider and later.client_id = ap.client_id
                      and later.id <> ap.id and later.starts_at > ap.starts_at and later.status in ('pending', 'confirmed', 'completed'))
    order by ap.ends_at
    limit 50
  loop
    v_body := replace(replace(c.message, '{name}', a.first_name), '{service}', lower(a.service_name));
    begin
      v_conv := public.open_conversation(a.client_id, 'provider');
      perform public.send_message(v_conv, left(v_body, 2000));
      insert into public.rebook_campaign_sends (provider_id, client_id, appointment_id) values (p_provider, a.client_id, a.id);
      v_n := v_n + 1;
    exception when others then
      -- Blocked, suspended or not allowed to message: skip this client, keep going.
      null;
    end;
  end loop;
  return v_n;
end $$;
revoke execute on function public.run_rebook_campaign_for(uuid) from public, anon, authenticated;

-- The provider's own campaign (called when they open Studio).
create function public.run_my_rebook_campaign()
returns int language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return public.run_rebook_campaign_for((select auth.uid()));
end $$;

-- All providers (for a scheduler or staff). Runs each as that provider so messages come from them.
create function public.run_rebook_campaigns()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; v_n int := 0; v_claims text := current_setting('request.jwt.claims', true); v_sub text := current_setting('request.jwt.claim.sub', true);
begin
  if (select auth.uid()) is not null and not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  for r in select provider_id from public.rebook_campaigns where enabled loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.provider_id, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', r.provider_id::text, true);
    v_n := v_n + public.run_rebook_campaign_for(r.provider_id);
  end loop;
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return v_n;
end $$;

create function public.my_rebook_campaign_stats(p_since timestamptz default date_trunc('month', now()))
returns table (sent int, booked int)
language sql stable security definer set search_path = '' as $$
  select count(*)::int,
         count(*) filter (where exists (select 1 from public.appointments b where b.provider_id = s.provider_id and b.client_id = s.client_id
                                        and b.created_at >= s.sent_at and b.id <> s.appointment_id and b.created_at < s.sent_at + interval '30 days'
                                        and b.status in ('pending', 'confirmed', 'completed')))::int
  from public.rebook_campaign_sends s where s.provider_id = (select auth.uid()) and s.sent_at >= p_since;
$$;

revoke execute on function public.run_my_rebook_campaign(), public.run_rebook_campaigns(), public.my_rebook_campaign_stats(timestamptz) from public, anon;
grant execute on function public.run_my_rebook_campaign(), public.run_rebook_campaigns(), public.my_rebook_campaign_stats(timestamptz) to authenticated;

-- ---------- Export version 9 ----------
alter function public.export_my_data() rename to export_my_data_v8;
revoke execute on function public.export_my_data_v8() from public, anon, authenticated;
create function public.export_my_data()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return public.export_my_data_v8() || jsonb_build_object(
    'version', 9,
    'rebook_campaign', (select jsonb_build_object('enabled', c.enabled, 'weeks', c.weeks, 'service_id', c.service_id, 'message', c.message) from public.rebook_campaigns c where c.provider_id = v_uid),
    'rebook_campaign_sends', coalesce((select jsonb_agg(jsonb_build_object('appointment_id', s.appointment_id, 'sent_at', s.sent_at) order by s.sent_at)
      from public.rebook_campaign_sends s where s.provider_id = v_uid), '[]'::jsonb));
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
