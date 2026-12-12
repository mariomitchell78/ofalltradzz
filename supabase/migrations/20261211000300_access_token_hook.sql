-- Custom access token hook: copies the user's roles into the JWT as `app_roles`
-- so clients can choose navigation without a round trip. RLS never trusts this
-- claim; policies always check public.user_roles. Enable it in the Supabase
-- dashboard (Auth > Hooks) or config.toml [auth.hook.custom_access_token].

create function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := coalesce(event -> 'claims', '{}'::jsonb);
  v_roles jsonb;
begin
  select coalesce(jsonb_agg(ur.role order by ur.role), '[]'::jsonb)
    into v_roles
    from public.user_roles ur
   where ur.user_id = (event ->> 'user_id')::uuid;
  v_claims := jsonb_set(v_claims, '{app_roles}', v_roles);
  return jsonb_set(event, '{claims}', v_claims);
end;
$$;

revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
grant usage on schema public to supabase_auth_admin;
