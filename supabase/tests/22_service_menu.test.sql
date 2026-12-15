-- Service price ranges, "can run longer" times, and the Instagram portfolio link.
begin;
select plan(11);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select on ids to anon, authenticated;
insert into ids values ('pro', gen_random_uuid()), ('other', gen_random_uuid());
insert into auth.users (id, email) select id, name || '@example.test' from ids;
insert into public.user_roles (user_id, role) select id, 'provider' from ids;
insert into public.provider_profiles (user_id, business_name, is_public) select id, 'Studio ' || name, true from ids;

select tests.login((select id from ids where name = 'pro'));
select lives_ok($$insert into public.services (provider_id, name, duration_minutes, price_cents, price_max_cents, duration_varies)
  values (auth.uid(), 'Loc retwist', 120, 8500, 20000, true)$$, 'a provider lists a price range and a time that can run longer');
select throws_ok($$insert into public.services (provider_id, name, duration_minutes, price_cents, price_max_cents) values (auth.uid(), 'Bad', 60, 9000, 8000)$$,
  '23514', null, 'the top of the range must be above the start');
select throws_ok($$insert into public.services (provider_id, name, duration_minutes, price_max_cents) values (auth.uid(), 'Bad', 60, 9000)$$,
  '23514', null, 'a range needs a starting price');
select lives_ok($$update public.provider_profiles set instagram_handle = 'the.naturalhair_effect' where user_id = auth.uid()$$, 'a provider adds their Instagram');
select throws_ok($$update public.provider_profiles set instagram_handle = 'https://instagram.com/x' where user_id = auth.uid()$$, '23514', null, 'only a username, not a link');
select is((select theme from public.provider_profiles where user_id = auth.uid()), 'teal', 'profiles start with the OFALLTRADZZ theme');
select lives_ok($$update public.provider_profiles set theme = 'blue' where user_id = auth.uid()$$, 'a provider picks a theme for their page');
select throws_ok($$update public.provider_profiles set theme = '#ff00ff' where user_id = auth.uid()$$, '23514', null, 'only the preset themes');
select tests.login((select id from ids where name = 'other'));
update public.provider_profiles set instagram_handle = 'hijack' where user_id = (select id from ids where name = 'pro');
update public.services set price_max_cents = 99999 where name = 'Loc retwist';
select pass('another provider tries to change both');
set local role anon;
select is((select instagram_handle from public.provider_profiles where business_name = 'Studio pro'), 'the.naturalhair_effect', 'the public sees the Instagram link');
select is((select price_max_cents from public.services where name = 'Loc retwist'), 20000, 'and the price range, both unchanged by the other provider');

select * from finish();
rollback;
