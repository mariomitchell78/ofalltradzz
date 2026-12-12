-- Phase 6 slice B: before and after with the client's OK (prototype "BeforeAfter").
--
-- A provider takes a before and an after photo at a visit. They sit in a private bucket and
-- go to the client as a request. Only after the client approves can the provider publish
-- the pair to their public portfolio. The client can withdraw later, which takes the pair
-- off the portfolio at once. Nothing is posted to outside apps from here.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('before-after', 'before-after', false, 10485760, '{image/jpeg}')
on conflict (id) do nothing;

create table public.before_after_requests (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  appointment_id uuid references public.appointments (id) on delete set null,
  before_path text not null,
  after_path text not null,
  caption text check (char_length(caption) <= 200),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'withdrawn')),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (before_path like provider_id::text || '/%' and after_path like provider_id::text || '/%')
);
create index before_after_client_idx on public.before_after_requests (client_id, created_at desc);
create index before_after_provider_idx on public.before_after_requests (provider_id, created_at desc);
alter table public.before_after_requests enable row level security;
revoke all on public.before_after_requests from anon, authenticated;
create policy before_after_parties on public.before_after_requests for select to authenticated
  using (provider_id = (select auth.uid()) or client_id = (select auth.uid()));
grant select on public.before_after_requests to authenticated;

-- Storage: the provider writes and reads in their folder; the client reads the two files of
-- a request addressed to them.
create policy before_after_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'before-after' and (storage.foldername(name))[1] = (select auth.uid())::text and public.has_app_role('provider'));
create policy before_after_owner_rw on storage.objects for select to authenticated
  using (bucket_id = 'before-after' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (select 1 from public.before_after_requests r where r.client_id = (select auth.uid()) and name in (r.before_path, r.after_path))));
create policy before_after_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'before-after' and (storage.foldername(name))[1] = (select auth.uid())::text);

create function public.request_before_after(p_client uuid, p_before text, p_after text, p_caption text default null, p_appointment uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not public.has_app_role('provider') then raise exception 'providers only' using errcode = '42501'; end if;
  -- Only someone the provider has actually seen: a visit with them.
  if not exists (select 1 from public.appointments a where a.provider_id = v_uid and a.client_id = p_client and a.status in ('confirmed', 'completed')) then
    raise exception 'not_your_client: you can ask clients you have seen' using errcode = 'P0001';
  end if;
  if (select count(*) from public.before_after_requests where provider_id = v_uid and client_id = p_client and status = 'pending') >= 3 then
    raise exception 'too_many_pending: wait for the client to answer' using errcode = 'P0001';
  end if;
  insert into public.before_after_requests (provider_id, client_id, appointment_id, before_path, after_path, caption)
    values (v_uid, p_client, p_appointment, p_before, p_after, nullif(btrim(coalesce(p_caption, '')), ''))
  returning id into v_id;
  return v_id;
end $$;

-- The client answers, and can withdraw an approval at any time.
create function public.decide_before_after(p_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.before_after_requests;
begin
  select * into r from public.before_after_requests where id = p_id and client_id = (select auth.uid()) for update;
  if r.id is null then raise exception 'not your request' using errcode = '42501'; end if;
  if p_approve and r.status <> 'pending' then raise exception 'already answered' using errcode = 'P0001'; end if;
  if not p_approve and r.status not in ('pending', 'approved') then raise exception 'already answered' using errcode = 'P0001'; end if;
  update public.before_after_requests
     set status = case when p_approve then 'approved' when r.status = 'approved' then 'withdrawn' else 'declined' end, decided_at = now()
   where id = p_id;
  if not p_approve then delete from public.portfolio_items where request_id = p_id; end if;
end $$;

create function public.before_after_people(p_ids uuid[])
returns table (id uuid, provider_name text, client_name text)
language sql stable security definer set search_path = '' as $$
  select r.id, coalesce(pp.business_name, pr.display_name, 'Provider'), coalesce(pc.display_name, 'Client')
  from public.before_after_requests r
  left join public.provider_profiles pp on pp.user_id = r.provider_id
  left join public.profiles pr on pr.id = r.provider_id
  left join public.profiles pc on pc.id = r.client_id
  where r.id = any (p_ids) and (r.provider_id = (select auth.uid()) or r.client_id = (select auth.uid()));
$$;

revoke execute on function public.request_before_after(uuid, text, text, text, uuid), public.decide_before_after(uuid, boolean),
  public.before_after_people(uuid[]) from public, anon;
grant execute on function public.request_before_after(uuid, text, text, text, uuid), public.decide_before_after(uuid, boolean),
  public.before_after_people(uuid[]) to authenticated;

-- ---------- Portfolio: before and after pairs ----------
alter table public.portfolio_items add column before_path text,
  add column request_id uuid unique references public.before_after_requests (id) on delete cascade;
alter table public.portfolio_items add constraint portfolio_before_path_check
  check (before_path is null or before_path = provider_id::text || '/' || id::text || '-before.jpg');
alter table public.portfolio_items add constraint portfolio_pair_check check ((before_path is null) = (request_id is null));
grant insert (before_path, request_id) on public.portfolio_items to authenticated;

create function public.portfolio_pair_approved()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.request_id is not null and not exists (
    select 1 from public.before_after_requests r where r.id = new.request_id and r.provider_id = new.provider_id and r.status = 'approved') then
    raise exception 'not_approved: the client has not approved this before and after' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.portfolio_pair_approved() from public, anon, authenticated;
create trigger portfolio_items_pair_approved before insert on public.portfolio_items
  for each row execute function public.portfolio_pair_approved();

-- ---------- Export version 8 ----------
alter function public.export_my_data() rename to export_my_data_v7;
revoke execute on function public.export_my_data_v7() from public, anon, authenticated;
create function public.export_my_data()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return public.export_my_data_v7() || jsonb_build_object(
    'version', 8,
    'before_after', coalesce((select jsonb_agg(jsonb_build_object('role', case when r.client_id = v_uid then 'client' else 'provider' end,
        'before_path', r.before_path, 'after_path', r.after_path, 'caption', r.caption, 'status', r.status, 'created_at', r.created_at, 'decided_at', r.decided_at) order by r.created_at)
      from public.before_after_requests r where r.client_id = v_uid or r.provider_id = v_uid), '[]'::jsonb));
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
