-- Launch slice 1: security hardening.
--
-- 1. Staff roles (admin, support) count only in a session that passed MFA.
--    Until now the admin web app checked aal2 in its middleware, but a staff
--    member's ordinary aal1 token could call staff RPCs straight from the API.
--    has_app_role() is the single gate every staff check goes through
--    (is_staff(), admin_* functions, RLS policies), so the rule lives there.
-- 2. Booking request limits: a client could fill a provider's calendar with
--    pending requests (each pending request blocks its slot).

create or replace function public.session_has_mfa()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2';
$$;

create or replace function public.has_app_role(p_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid()) and ur.role = p_role
  )
  and (p_role not in ('admin', 'support') or public.session_has_mfa());
$$;

grant execute on function public.session_has_mfa() to authenticated;

-- Booking request limits (client-made requests only; providers booking
-- their own clients are not limited).
create or replace function public.limit_client_booking_requests()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.client_id is null or new.created_by is distinct from new.client_id then
    return new;
  end if;
  if (select count(*) from public.appointments a
      where a.client_id = new.client_id and a.created_by = new.client_id
        and a.created_at > now() - interval '1 day') >= 10 then
    raise exception 'rate_limited: that''s a lot of booking requests today. Try again tomorrow.' using errcode = '54000';
  end if;
  if (select count(*) from public.appointments a
      where a.client_id = new.client_id and a.provider_id = new.provider_id and a.created_by = new.client_id
        and a.status = 'pending' and a.starts_at > now()) >= 3 then
    raise exception 'rate_limited: you already have 3 requests waiting with this provider' using errcode = '54000';
  end if;
  return new;
end;
$$;
revoke all on function public.limit_client_booking_requests() from public, anon, authenticated;

create trigger appointments_client_request_limits
  before insert on public.appointments
  for each row execute function public.limit_client_booking_requests();

-- Trigger functions are never meant to be called directly. Firing a trigger
-- does not check EXECUTE, so revoking it only closes the direct-call path.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;
