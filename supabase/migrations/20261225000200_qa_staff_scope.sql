-- Round 1 QA: a hosted admin dashboard for outside testers needs a staff login that sees
-- synthetic accounts only.
--
-- public.qa_accounts lists the synthetic accounts. A staff member who is on that list is
-- "QA staff": they lose every ordinary staff power (is_staff() and has_app_role('admin' /
-- 'support') say no, so existing and future staff policies and functions refuse them by
-- default), and only the lists below let them in, showing rows where everyone involved is
-- synthetic. Real staff are unaffected. In production the list stays empty.

create table public.qa_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.qa_accounts enable row level security;
revoke all on public.qa_accounts from anon, authenticated;

-- The five standing accounts made by apps/mobile/e2e/qa/accounts.mjs. Their addresses can't
-- receive mail, so nobody can sign up with one. Matches nothing on a new project.
insert into public.qa_accounts (user_id)
select p.id from public.profiles p join auth.users u on u.id = p.id
where u.email in ('qa-client-1@ofalltradzz.invalid', 'qa-client-2@ofalltradzz.invalid',
                  'qa-provider-1@ofalltradzz.invalid', 'qa-provider-2@ofalltradzz.invalid', 'qa-admin@ofalltradzz.invalid');

create function public.is_qa_account(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.qa_accounts where user_id = p_user);
$$;
revoke execute on function public.is_qa_account(uuid) from public, anon, authenticated;

create or replace function public.has_app_role(p_role public.app_role)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid()) and ur.role = p_role
  )
  and (p_role not in ('admin', 'support') or (public.session_has_mfa() and not public.is_qa_account((select auth.uid()))));
$$;

-- Support role, second factor, and on the synthetic list.
create function public.is_qa_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.session_has_mfa() and public.is_qa_account((select auth.uid()))
    and exists (select 1 from public.user_roles where user_id = (select auth.uid()) and role = 'support');
$$;
revoke execute on function public.is_qa_staff() from public, anon;
grant execute on function public.is_qa_staff() to authenticated;

-- May the caller, as staff, see something that belongs to this person?
create function public.staff_can_see(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff() or (public.is_qa_staff() and public.is_qa_account(p_user));
$$;
revoke execute on function public.staff_can_see(uuid) from public, anon, authenticated;

-- ---------- Staff lists and actions, now limited per row ----------
-- Same bodies as before; only the gate and the staff_can_see() conditions are new.

create or replace function public.admin_list_users(p_query text default null)
returns table (user_id uuid, email text, display_name text, roles text[], created_at timestamptz,
               plan text, plan_ends_at timestamptz, is_public boolean, suspended_at timestamptz, suspended_reason text)
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := nullif(btrim(coalesce(p_query, '')), '');
begin
  if not (public.is_staff() or public.is_qa_staff()) then raise exception 'staff only' using errcode = '42501'; end if;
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
  where public.staff_can_see(p.id) and (v_q is null
     or u.email ilike '%' || v_q || '%'
     or p.display_name ilike '%' || v_q || '%'
     or exists (select 1 from public.provider_profiles pp where pp.user_id = p.id and (pp.business_name ilike '%' || v_q || '%' or pp.handle = lower(v_q)))
     or p.id::text = v_q)
  order by p.created_at desc
  limit 200;
end $$;

create or replace function public.admin_list_providers()
returns table (user_id uuid, business_name text, display_name text, city text, region text, is_public boolean,
               verified_at timestamptz, service_count int, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_staff() or public.is_qa_staff()) then raise exception 'staff only' using errcode = '42501'; end if;
  return query
  select pp.user_id, pp.business_name, pr.display_name, pp.city, pp.region, pp.is_public, pp.verified_at,
         (select count(*)::int from public.services s where s.provider_id = pp.user_id and s.active), pp.created_at
  from public.provider_profiles pp join public.profiles pr on pr.id = pp.user_id
  where public.staff_can_see(pp.user_id)
  order by (pp.verified_at is null) desc, pp.is_public desc, pp.created_at
  limit 500;
end;
$$;

create or replace function public.admin_list_reports(p_status text default 'open')
returns table (id uuid, created_at timestamptz, reason text, details text, status text, reporter_name text, reported_id uuid,
               reported_name text, message_body text, message_kind text, reports_against int, resolution_note text, handled_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_staff() or public.is_qa_staff()) then raise exception 'staff only' using errcode = '42501'; end if;
  return query
  select r.id, r.created_at, r.reason, r.details, r.status,
         (select display_name from public.profiles where profiles.id = r.reporter_id),
         r.reported_id,
         (select coalesce(pp.business_name, pr.display_name) from public.profiles pr left join public.provider_profiles pp on pp.user_id = pr.id where pr.id = r.reported_id),
         m.body, m.kind,
         (select count(*)::int from public.reports x where x.reported_id = r.reported_id),
         r.resolution_note, r.handled_at
  from public.reports r
  left join public.messages m on m.id = r.message_id
  where (p_status = 'all' or r.status = p_status)
    and public.staff_can_see(r.reporter_id) and public.staff_can_see(r.reported_id)
  order by r.created_at
  limit 500;
end;
$$;

create or replace function public.admin_resolve_report(p_report uuid, p_status text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_before text;
begin
  if not (public.is_staff() or public.is_qa_staff()) then raise exception 'staff only' using errcode = '42501'; end if;
  if p_status not in ('actioned', 'dismissed') then raise exception 'resolve as actioned or dismissed' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'a note is required' using errcode = '22023'; end if;
  select status into v_before from public.reports where id = p_report
    and public.staff_can_see(reporter_id) and public.staff_can_see(reported_id) for update;
  if not found then raise exception 'no such report' using errcode = 'P0002'; end if;
  update public.reports set status = p_status, resolution_note = btrim(p_note), handled_by = v_uid, handled_at = now() where id = p_report;
  insert into public.admin_audit_logs (actor_id, action, target_table, target_id, before, after, reason)
  values (v_uid, 'report.' || p_status, 'reports', p_report::text, jsonb_build_object('status', v_before), jsonb_build_object('status', p_status), btrim(p_note));
end;
$$;

create or replace function public.admin_list_reviews(p_hidden boolean default null)
returns table (id uuid, created_at timestamptz, business_name text, reviewer text, rating smallint, body text, reply text, hidden_at timestamptz, hidden_reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_staff() or public.is_qa_staff()) then raise exception 'staff only' using errcode = '42501'; end if;
  return query select r.id, r.created_at, pp.business_name, p.display_name, r.rating, r.body, r.reply, r.hidden_at, r.hidden_reason
    from public.reviews r join public.provider_profiles pp on pp.user_id = r.provider_id
    left join public.profiles p on p.id = r.client_id
    where (p_hidden is null or (r.hidden_at is not null) = p_hidden)
      and public.staff_can_see(r.provider_id) and public.staff_can_see(r.client_id)
    order by r.created_at desc limit 300;
end $$;

create or replace function public.admin_hide_review(p_id uuid, p_hide boolean, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := (select auth.uid());
begin
  if not (public.is_staff() or public.is_qa_staff()) then raise exception 'staff only' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason required' using errcode = '22023'; end if;
  update public.reviews set hidden_at = case when p_hide then now() end,
    hidden_reason = case when p_hide then btrim(p_reason) end where id = p_id
    and public.staff_can_see(provider_id) and public.staff_can_see(client_id);
  if not found then raise exception 'no such review' using errcode = 'P0002'; end if;
  insert into public.admin_audit_logs (actor_id, action, target_table, target_id, reason)
    values (v_actor, case when p_hide then 'review.hide' else 'review.show' end, 'reviews', p_id::text, btrim(p_reason));
end $$;

create or replace function public.admin_list_license_submissions(p_status text default 'pending')
returns table (id uuid, provider_id uuid, business_name text, display_name text, state text, license_type text, license_number text,
               photo_path text, insured boolean, status text, staff_note text, created_at timestamptz, verified boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_staff() or public.is_qa_staff()) then raise exception 'staff only' using errcode = '42501'; end if;
  return query select s.id, s.provider_id, pp.business_name, p.display_name, s.state, s.license_type, s.license_number,
                      s.photo_path, s.insured, s.status, s.staff_note, s.created_at, pp.verified_at is not null
    from public.license_submissions s join public.provider_profiles pp on pp.user_id = s.provider_id
    left join public.profiles p on p.id = s.provider_id
    where (p_status is null or s.status = p_status) and public.staff_can_see(s.provider_id) order by s.created_at limit 300;
end $$;

create or replace function public.admin_list_feedback(p_status text default null)
returns table (id uuid, created_at timestamptz, display_name text, screen text, note text, app_version text, platform text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_staff() or public.is_qa_staff()) then raise exception 'staff only' using errcode = '42501'; end if;
  return query select f.id, f.created_at, p.display_name, f.screen, f.note, f.app_version, f.platform, f.status
    from public.feedback f left join public.profiles p on p.id = f.user_id
    where (p_status is null or f.status = p_status) and public.staff_can_see(f.user_id) order by f.created_at desc limit 300;
end $$;

create or replace function public.admin_set_feedback_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_staff() or public.is_qa_staff()) then raise exception 'staff only' using errcode = '42501'; end if;
  if p_status not in ('new', 'seen', 'fixed') then raise exception 'unknown status' using errcode = '22023'; end if;
  update public.feedback set status = p_status where id = p_id and public.staff_can_see(user_id);
end $$;
