-- Phase 5, slices 6 and 7: provider referrals (rewarded with free Pro days, never
-- money) and the client value survey.

-- ---------- Referrals ----------
create table public.referral_codes (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z2-9]{6,10}$'),
  created_at timestamptz not null default now()
);

create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid references public.profiles (id) on delete set null,
  -- One referral per account, ever.
  referred_id uuid not null unique references public.profiles (id) on delete cascade,
  code text not null,
  status text not null default 'pending' check (status in ('pending', 'rewarded', 'capped')),
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  check (referrer_id is distinct from referred_id)
);
create index referrals_referrer on public.referrals (referrer_id, created_at desc);

alter table public.referral_codes enable row level security;
alter table public.referrals enable row level security;
create policy referral_codes_own on public.referral_codes for select to authenticated using (user_id = (select auth.uid()));
create policy referrals_own on public.referrals for select to authenticated
  using (referrer_id = (select auth.uid()) or referred_id = (select auth.uid()) or public.is_staff());
revoke all on public.referral_codes, public.referrals from anon, authenticated;
grant select on public.referral_codes, public.referrals to authenticated;

create function public.my_referral_code() returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text;
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if v_uid is null or not public.has_app_role('provider') then
    raise exception 'only providers have referral codes' using errcode = '42501';
  end if;
  select code into v_code from public.referral_codes where user_id = v_uid;
  if v_code is not null then return v_code; end if;
  loop
    -- 8 symbols from the random first 6 bytes of two UUID v4s (no extension needed).
    select string_agg(substr(v_alphabet, 1 + (get_byte(b, i) % 32), 1), '' order by i) into v_code
      from (select substring(uuid_send(gen_random_uuid()) from 1 for 6) || substring(uuid_send(gen_random_uuid()) from 1 for 2) as b) r, generate_series(0, 7) i;
    begin
      insert into public.referral_codes (user_id, code) values (v_uid, v_code);
      return v_code;
    exception when unique_violation then
      if exists (select 1 from public.referral_codes where user_id = v_uid) then
        return (select code from public.referral_codes where user_id = v_uid);
      end if;
    end;
  end loop;
end $$;

-- A new provider enters a code. The reward waits until they go live, so an empty
-- sign-up earns nothing.
create function public.redeem_referral_code(p_code text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_referrer uuid;
begin
  if v_uid is null or not public.has_app_role('provider') then
    raise exception 'only providers can use a referral code' using errcode = '42501';
  end if;
  select user_id into v_referrer from public.referral_codes where code = v_code;
  if v_referrer is null then raise exception 'invalid_code: that code wasn''t found' using errcode = 'P0002'; end if;
  if v_referrer = v_uid then raise exception 'self_referral: you can''t use your own code' using errcode = '22023'; end if;
  if exists (select 1 from public.referrals where referred_id = v_uid) then
    raise exception 'already_referred: a code is already on this account' using errcode = '23505';
  end if;
  if (select created_at from public.profiles where id = v_uid) < now() - interval '30 days' then
    raise exception 'too_late: codes are for accounts in their first 30 days' using errcode = '22023';
  end if;
  if exists (select 1 from public.referrals where referrer_id = v_uid and referred_id = v_referrer) then
    raise exception 'self_referral: you referred this provider' using errcode = '22023';
  end if;
  insert into public.referrals (referrer_id, referred_id, code) values (v_referrer, v_uid, v_code);
  -- Already live? Reward now.
  if exists (select 1 from public.provider_profiles where user_id = v_uid and is_public) then
    perform public.reward_referral(v_uid);
  end if;
end $$;

-- Extends Pro from whenever the person's current access ends, so days stack.
create function public.grant_referral_days(p_user uuid, p_days int, p_reason text)
returns void language sql security definer set search_path = '' as $$
  insert into public.plan_grants (user_id, plan, source, starts_at, ends_at, reason)
  select p_user, 'pro', 'referral', s, s + make_interval(days => p_days), p_reason
  from (select greatest(now(), coalesce((select max(g.ends_at) from public.plan_grants g where g.user_id = p_user and g.plan = 'pro'), now())) as s) t
$$;

create function public.reward_referral(p_referred uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.referrals;
  v_days int := coalesce((public.setting('referrals.reward_days'))::int, 30);
  v_cap int := coalesce((public.setting('referrals.max_rewards_per_year'))::int, 12);
begin
  select * into r from public.referrals where referred_id = p_referred and status = 'pending' for update;
  if not found then return; end if;
  perform public.grant_referral_days(p_referred, v_days, 'Joined with a referral code');
  if r.referrer_id is not null
     and not public.is_suspended(r.referrer_id)
     and (select count(*) from public.referrals x where x.referrer_id = r.referrer_id and x.status = 'rewarded' and x.rewarded_at > now() - interval '365 days') < v_cap then
    perform public.grant_referral_days(r.referrer_id, v_days, 'Referred a provider who went live');
    update public.referrals set status = 'rewarded', rewarded_at = now() where id = r.id;
    perform public.enqueue_notification(r.referrer_id, 'booking', 'You earned free Pro days',
      'A provider you referred just went live. ' || v_days || ' days of Pro were added.', '{"type":"referrals"}'::jsonb, 'ref:' || r.id);
  else
    update public.referrals set status = 'capped', rewarded_at = now() where id = r.id;
  end if;
end $$;

create function public.referral_on_live() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_public and not coalesce(old.is_public, false) then
    perform public.reward_referral(new.user_id);
  end if;
  return new;
end $$;
create trigger provider_profiles_referral after update of is_public on public.provider_profiles
  for each row execute function public.referral_on_live();

create function public.my_referrals()
returns table (code text, joined int, rewarded int, capped int, days_earned int, used_code text, reward_days int, cap int)
language sql stable security definer set search_path = '' as $$
  select
    (select c.code from public.referral_codes c where c.user_id = (select auth.uid())),
    (select count(*)::int from public.referrals r where r.referrer_id = (select auth.uid())),
    (select count(*)::int from public.referrals r where r.referrer_id = (select auth.uid()) and r.status = 'rewarded'),
    (select count(*)::int from public.referrals r where r.referrer_id = (select auth.uid()) and r.status = 'capped'),
    coalesce((select sum(extract(day from g.ends_at - g.starts_at))::int from public.plan_grants g where g.user_id = (select auth.uid()) and g.source = 'referral'), 0),
    (select r.code from public.referrals r where r.referred_id = (select auth.uid())),
    coalesce((public.setting('referrals.reward_days'))::int, 30),
    coalesce((public.setting('referrals.max_rewards_per_year'))::int, 12)
$$;

revoke execute on function public.grant_referral_days(uuid, int, text), public.reward_referral(uuid) from public, anon, authenticated;
revoke execute on function public.my_referral_code(), public.redeem_referral_code(text), public.my_referrals() from public, anon;
grant execute on function public.my_referral_code(), public.redeem_referral_code(text), public.my_referrals() to authenticated;

-- ---------- Client value survey ----------
create table public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  survey text not null check (survey in ('client_value_v1')),
  answers jsonb not null,
  created_at timestamptz not null default now(),
  unique (user_id, survey)
);
alter table public.survey_responses enable row level security;
create policy survey_responses_own on public.survey_responses for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.survey_responses from anon, authenticated;
grant select on public.survey_responses to authenticated;

-- Four questions: useful (1-5), would_miss, would_pay, and an optional comment.
create function public.submit_survey(p_survey text, p_answers jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_useful int;
  v_comment text := nullif(btrim(coalesce(p_answers ->> 'comment', '')), '');
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_survey <> 'client_value_v1' then raise exception 'unknown survey' using errcode = '22023'; end if;
  if jsonb_typeof(p_answers) <> 'object' or exists (select 1 from jsonb_object_keys(p_answers) k where k not in ('useful', 'would_miss', 'would_pay', 'comment')) then
    raise exception 'unexpected answers' using errcode = '22023';
  end if;
  v_useful := (p_answers ->> 'useful')::int;
  if v_useful not between 1 and 5
     or coalesce(p_answers ->> 'would_miss', '') not in ('very', 'somewhat', 'not')
     or coalesce(p_answers ->> 'would_pay', '') not in ('yes', 'maybe', 'no')
     or char_length(coalesce(v_comment, '')) > 500 then
    raise exception 'please answer each question' using errcode = '22023';
  end if;
  insert into public.survey_responses (user_id, survey, answers)
    values (v_uid, p_survey, jsonb_build_object('useful', v_useful, 'would_miss', p_answers ->> 'would_miss', 'would_pay', p_answers ->> 'would_pay', 'comment', v_comment))
    on conflict (user_id, survey) do update set answers = excluded.answers, created_at = now();
end $$;

-- Totals plus comments, never who wrote them.
create function public.admin_survey_summary(p_survey text default 'client_value_v1')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'responses', (select count(*) from public.survey_responses where survey = p_survey),
    'useful_avg', (select round(avg((answers ->> 'useful')::numeric), 2) from public.survey_responses where survey = p_survey),
    'would_miss', coalesce((select jsonb_object_agg(k, n) from (select answers ->> 'would_miss' k, count(*) n from public.survey_responses where survey = p_survey group by 1) t), '{}'::jsonb),
    'would_pay', coalesce((select jsonb_object_agg(k, n) from (select answers ->> 'would_pay' k, count(*) n from public.survey_responses where survey = p_survey group by 1) t), '{}'::jsonb),
    'comments', coalesce((select jsonb_agg(c order by d desc) from (
        select answers ->> 'comment' c, created_at d from public.survey_responses
        where survey = p_survey and answers ->> 'comment' is not null order by created_at desc limit 100) t), '[]'::jsonb)
  );
end $$;

revoke execute on function public.submit_survey(text, jsonb), public.admin_survey_summary(text) from public, anon;
grant execute on function public.submit_survey(text, jsonb), public.admin_survey_summary(text) to authenticated;

-- Admins see referral totals (no names) next to trials.
create function public.admin_referral_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'codes', (select count(*) from public.referral_codes),
    'pending', (select count(*) from public.referrals where status = 'pending'),
    'rewarded', (select count(*) from public.referrals where status = 'rewarded'),
    'capped', (select count(*) from public.referrals where status = 'capped'));
end $$;
revoke execute on function public.admin_referral_summary() from public, anon;
grant execute on function public.admin_referral_summary() to authenticated;
