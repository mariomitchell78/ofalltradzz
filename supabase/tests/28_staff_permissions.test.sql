-- OFT-008: what each staff role may do, checked in the database itself. Every admin_* function
-- is called as every kind of caller, and the answer is compared with the matrix below.
-- The dashboard's copy of these rules is apps/admin/src/lib/permissions.ts.
begin;
select plan(17);

create schema tests;
grant usage on schema tests to anon, authenticated;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select on ids to anon, authenticated;
do $$
declare n text; v uuid;
begin
  foreach n in array array['admin', 'support', 'qa', 'client', 'qaclient', 'qapro'] loop
    v := gen_random_uuid();
    insert into auth.users (id, email, raw_user_meta_data) values (v, n || '@example.test', jsonb_build_object('display_name', n));
    insert into ids values (n, v);
  end loop;
end $$;
create function tests.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into public.qa_accounts (user_id) select id from ids where name like 'qa%';
insert into public.user_roles (user_id, role) values
  (tests.id('admin'), 'admin'), (tests.id('support'), 'support'), (tests.id('qa'), 'support'),
  (tests.id('client'), 'client'), (tests.id('qaclient'), 'client'), (tests.id('qapro'), 'provider');
insert into public.provider_profiles (user_id, business_name) values (tests.id('qapro'), 'QA Pro');

-- Signs in as a caller. 'admin without code' is an admin who gave only the password.
create function tests.act_as(p text) returns void language plpgsql as $$
begin
  if p = 'nobody' then
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('role', 'anon', true);
  else
    perform set_config('request.jwt.claims', json_build_object('sub', tests.id(case when p = 'admin without code' then 'admin' else p end),
      'role', 'authenticated', 'aal', case when p = 'admin without code' then 'aal1' else 'aal2' end)::text, true);
    perform set_config('role', 'authenticated', true);
  end if;
end $$;
-- True when the caller gets past the permission check. The call itself is always undone.
create function tests.permitted(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  raise exception 'undo' using errcode = 'ZZ001';
exception
  when insufficient_privilege then return false;
  when others then return true;
end $$;
grant execute on all functions in schema tests to anon, authenticated;

-- who: the callers who may use it. Everyone else must be refused.
create temp table matrix (fn text primary key, call text not null, who text[] not null) on commit drop;
grant select on matrix to anon, authenticated;
insert into matrix
select fn, format(call, tests.id('qaclient')), who from (values
  ('admin_list_users',               'select * from public.admin_list_users(null)',                      array['admin', 'support', 'qa']),
  ('admin_list_providers',           'select * from public.admin_list_providers()',                      array['admin', 'support', 'qa']),
  ('admin_list_reports',             'select * from public.admin_list_reports(''all'')',                 array['admin', 'support', 'qa']),
  ('admin_resolve_report',           'select public.admin_resolve_report(%1$L, ''dismissed'', ''test'')', array['admin', 'support', 'qa']),
  ('admin_list_reviews',             'select * from public.admin_list_reviews(null)',                    array['admin', 'support', 'qa']),
  ('admin_hide_review',              'select public.admin_hide_review(%1$L, true, ''test'')',            array['admin', 'support', 'qa']),
  ('admin_list_license_submissions', 'select * from public.admin_list_license_submissions(null)',        array['admin', 'support', 'qa']),
  ('admin_list_feedback',            'select * from public.admin_list_feedback(null)',                   array['admin', 'support', 'qa']),
  ('admin_set_feedback_status',      'select public.admin_set_feedback_status(%1$L, ''seen'')',          array['admin', 'support', 'qa']),
  ('admin_pilot_metrics',            'select public.admin_pilot_metrics(30)',                            array['admin', 'support']),
  ('admin_survey_summary',           'select public.admin_survey_summary()',                             array['admin', 'support']),
  ('admin_referral_summary',         'select public.admin_referral_summary()',                           array['admin', 'support']),
  ('admin_pro_interest',             'select * from public.admin_pro_interest()',                        array['admin', 'support']),
  ('admin_list_client_errors',       'select * from public.admin_list_client_errors(7)',                 array['admin', 'support']),
  ('admin_scheduler_status',         'select * from public.admin_scheduler_status()',                    array['admin', 'support']),
  ('launch_preflight',               'select * from public.launch_preflight()',                          array['admin', 'support']),
  ('admin_set_verified',             'select public.admin_set_verified(%1$L, true, ''test'')',           array['admin']),
  ('admin_review_license',           'select public.admin_review_license(%1$L, true, ''test'')',         array['admin']),
  ('admin_suspend_user',             'select public.admin_suspend_user(%1$L, ''test'')',                 array['admin']),
  ('admin_restore_user',             'select public.admin_restore_user(%1$L, ''test'')',                 array['admin']),
  ('admin_grant_plan',               'select public.admin_grant_plan(%1$L, ''pro'', 30, ''test'')',      array['admin']),
  ('admin_set_setting',              'select public.admin_set_setting(''plans.trial_days'', ''30'', ''test'')', array['admin']),
  ('admin_set_flag',                 'select public.admin_set_flag(''discover'', true, ''test'')',       array['admin']),
  ('admin_grant_role',               'select public.admin_grant_role(%1$L, ''support'', ''test'')',      array['admin']),
  ('admin_revoke_role',              'select public.admin_revoke_role(%1$L, ''support'', ''test'')',     array['admin'])
) t(fn, call, who);

select is_empty($$
  select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like 'admin\_%' and p.proname not in (select fn from matrix)
$$, 'every admin_* function is in the matrix, so a new one can''t be missed');

-- ---------- Allowed and refused, function by function ----------
select tests.act_as('admin');
select results_eq($$select fn from matrix where tests.permitted(call) order by fn$$, $$select fn from matrix where 'admin' = any(who) order by fn$$, 'admin: everything');
select tests.act_as('support');
select results_eq($$select fn from matrix where tests.permitted(call) order by fn$$, $$select fn from matrix where 'support' = any(who) order by fn$$, 'support: views and triage, no admin actions');
select tests.act_as('qa');
select results_eq($$select fn from matrix where tests.permitted(call) order by fn$$, $$select fn from matrix where 'qa' = any(who) order by fn$$, 'QA support: triage only');
select tests.act_as('admin without code');
select is_empty($$select fn from matrix where tests.permitted(call)$$, 'an admin without the second factor: nothing');
select tests.act_as('client');
select is_empty($$select fn from matrix where tests.permitted(call)$$, 'a client: nothing');
select tests.act_as('qapro');
select is_empty($$select fn from matrix where tests.permitted(call)$$, 'a provider: nothing');
select tests.act_as('nobody');
select is_empty($$select fn from matrix where tests.permitted(call)$$, 'signed out: nothing');

-- ---------- The tables behind them, without going through a function ----------
select set_config('role', 'postgres', true);
insert into public.admin_audit_logs (action, reason) values ('test.probe', 'staff permissions test');
select tests.act_as('admin');
select ok((select count(*) from public.admin_audit_logs) > 0, 'admin reads the audit log');
select tests.act_as('support');
select is((select count(*)::int from public.admin_audit_logs), 0, 'support does not read the audit log');
select ok(exists (select 1 from public.platform_settings where not is_public), 'support reads private settings');
select tests.act_as('qa');
select is((select count(*)::int from public.admin_audit_logs), 0, 'QA support does not read the audit log');
select ok(not exists (select 1 from public.platform_settings where not is_public), 'QA support does not read private settings');
-- An update that row security hides changes no rows; either way nothing may change.
select ok(not tests.permitted($$update public.provider_profiles set verified_at = now() where user_id = tests.id('qapro')$$), 'QA support can''t verify a provider by writing to the table');
select ok(not tests.permitted($$insert into public.account_suspensions (user_id, reason) values (tests.id('qaclient'), 'test')$$), 'or suspend someone');
select ok(not tests.permitted($$insert into public.plan_grants (user_id, plan, source, ends_at) values (tests.id('qaclient'), 'pro', 'admin', now() + interval '30 days')$$), 'or give free days');
select ok(not tests.permitted($$insert into public.user_roles (user_id, role) values (tests.id('qa'), 'admin')$$), 'or make themselves an admin');

select * from finish();
rollback;
