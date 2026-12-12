-- Provider tools: client notes, products, formulas, waitlist, revenue, booking link,
-- Pro interest and the export (Phase 4).
begin;
select plan(42);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.new_user(p_email text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, raw_user_meta_data) values (v, p_email, jsonb_build_object('display_name', split_part(p_email, '@', 1)));
  return v;
end $$;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;

create temp table ids (name text primary key, id uuid) on commit drop;
grant select, insert on ids to anon, authenticated;
insert into ids values
  ('pro',   tests.new_user('pro@example.test')),
  ('pro2',  tests.new_user('pro2@example.test')),
  ('alice', tests.new_user('alice@example.test')),
  ('bob',   tests.new_user('bob@example.test')),
  ('admin', tests.new_user('admin@example.test'));
insert into public.user_roles (user_id, role) values ((select id from ids where name = 'admin'), 'admin');

-- Setup: a live provider with a priced service and hours tomorrow, and a second provider.
select tests.login((select id from ids where name = 'pro'));
select public.select_role('provider');
update public.provider_profiles set business_name = 'Pro Studio', is_public = true, timezone = 'UTC', min_notice_minutes = 0 where user_id = (select id from ids where name = 'pro');
insert into public.services (provider_id, name, duration_minutes, price_cents) values ((select id from ids where name = 'pro'), 'Silk press', 60, 8500);
select public.set_weekly_hours(jsonb_build_array(jsonb_build_object('weekday', extract(dow from now() + interval '1 day')::int, 'start', '09:00', 'end', '17:00')));
select tests.login((select id from ids where name = 'pro2'));
select public.select_role('provider');
select tests.login((select id from ids where name = 'bob'));
select public.select_role('client');
select tests.login((select id from ids where name = 'alice'));
select public.select_role('client');
insert into ids values ('appt', (public.request_booking((select id from public.services limit 1), date_trunc('day', now()) + interval '1 day 9 hours')).id);

-- ---------- Revenue snapshot ----------
select tests.login((select id from ids where name = 'pro'));
select is((select price_cents from public.appointments where id = (select id from ids where name = 'appt')), 8500, 'an appointment keeps the listed price at booking time');
update public.services set price_cents = 9900;
select is((select price_cents from public.appointments where id = (select id from ids where name = 'appt')), 8500, 'a later price change does not rewrite past appointments');

-- ---------- Client profiles ----------
insert into ids values ('pc', (select id from public.provider_clients where provider_id = (select id from ids where name = 'pro') limit 1));
update public.provider_clients set private_note = 'Prefers low heat', tags = array['VIP', 'Curly'], rebook_due_on = current_date + 42 where id = (select id from ids where name = 'pc');
select is((select private_note from public.provider_clients where id = (select id from ids where name = 'pc')), 'Prefers low heat', 'a provider keeps a private note on a client');
select throws_ok($$update public.provider_clients set tags = array['a','b','c','d','e','f','g','h','i','j','k'] where id = (select id from ids where name = 'pc')$$, '23514', null, 'at most 10 tags');
select throws_ok($$update public.provider_clients set tags = array[' '] where id = (select id from ids where name = 'pc')$$, '23514', null, 'a tag cannot be blank');
select tests.login((select id from ids where name = 'pro2'));
select is((select count(*)::int from public.provider_clients), 0, 'another provider cannot see the client list or notes');
select tests.login((select id from ids where name = 'alice'));
select is((select count(*)::int from public.provider_clients), 0, 'the client cannot read the provider''s private note');

-- ---------- Products ----------
select tests.login((select id from ids where name = 'pro'));
insert into ids values ('prod', (public.add_product('Acme', 'Gloss 7N', 'color', array['PPD (hair dye)', 'Ammonia'])).id);
select is((public.add_product(' acme ', 'gloss 7n', 'color', '{}')).id, (select id from ids where name = 'prod'), 'adding a duplicate product returns the existing one');
select throws_ok($$select public.add_product('Acme', 'Bad', 'color', array['Peanuts'])$$, '23514', null, 'ingredients must be ones the record knows');
select throws_ok($$insert into public.products (brand, name, category) values ('x', 'y', 'color')$$, '42501', null, 'products are added only through add_product');
select tests.login((select id from ids where name = 'alice'));
select throws_ok($$select public.add_product('Acme', 'Other', 'color', '{}')$$, '42501', null, 'a client cannot add products');
select is((select count(*)::int from public.products), 1, 'signed-in users can read the catalog');
select tests.anon();
select throws_ok($$select count(*) from public.products$$, '42501', null, 'the catalog is not public');

-- ---------- Formulas ----------
select tests.login((select id from ids where name = 'pro'));
insert into public.formulas (provider_id, provider_client_id, appointment_id, items, processing_minutes)
  values ((select id from ids where name = 'pro'), (select id from ids where name = 'pc'), (select id from ids where name = 'appt'),
          jsonb_build_array(jsonb_build_object('product_id', (select id from ids where name = 'prod'), 'label', 'Acme Gloss 7N', 'amount', '30 g')), 25);
select is((select count(*)::int from public.formulas), 1, 'a provider saves a formula for their client');
select throws_ok($$insert into public.formulas (provider_id, provider_client_id, items) values ((select id from ids where name = 'pro'), (select id from ids where name = 'pc'), '[]')$$,
  '23514', null, 'a formula needs at least one item');
select tests.login((select id from ids where name = 'pro2'));
select is((select count(*)::int from public.formulas), 0, 'another provider cannot read the formula');
select throws_ok($$insert into public.formulas (provider_id, provider_client_id, items) values ((select id from ids where name = 'pro2'), (select id from ids where name = 'pc'), '[{"label":"x"}]')$$,
  '42501', null, 'a provider cannot add a formula to someone else''s client');
select tests.login((select id from ids where name = 'alice'));
select is((select count(*)::int from public.formulas), 0, 'formulas are the provider''s working notes, not visible to the client');

-- ---------- Waitlist ----------
select tests.login((select id from ids where name = 'bob'));
select lives_ok($$select public.join_waitlist((select id from public.services limit 1), current_date, current_date + 7, 'any morning')$$, 'a client joins a waitlist');
select throws_ok($$select public.join_waitlist((select id from public.services limit 1), current_date, current_date + 90)$$, '22023', null, 'a waitlist covers at most 60 days');
select is((select count(*)::int from public.waitlist), 1, 'joining again updates the same entry');
select tests.login((select id from ids where name = 'pro'));
select is((select count(*)::int from public.waitlist), 1, 'the provider sees their waitlist');
select throws_ok($$select public.join_waitlist((select id from public.services limit 1), current_date, current_date + 7)$$, '42501', null, 'a provider cannot join a waitlist');
select tests.login((select id from ids where name = 'pro2'));
select is((select count(*)::int from public.waitlist), 0, 'other providers cannot see it');
select tests.login((select id from ids where name = 'alice'));
select is((select count(*)::int from public.waitlist), 0, 'other clients cannot see it');
select public.cancel_booking((select id from ids where name = 'appt'), 'Sick');
select tests.login((select id from ids where name = 'bob'));
select isnt((select opened_at from public.waitlist), null, 'a cancellation tells waiting clients a time opened');

-- ---------- Revenue entries ----------
select tests.login((select id from ids where name = 'pro'));
insert into public.revenue_entries (provider_id, kind, amount_cents, occurred_on) values ((select id from ids where name = 'pro'), 'tip', 1500, current_date);
select is((select sum(amount_cents)::int from public.revenue_entries), 1500, 'a provider records a tip');
select throws_ok($$insert into public.revenue_entries (provider_id, kind, amount_cents, occurred_on) values ((select id from ids where name = 'pro'), 'tip', 0, current_date)$$, '23514', null, 'an amount must be positive');
select tests.login((select id from ids where name = 'pro2'));
select is((select count(*)::int from public.revenue_entries), 0, 'another provider cannot see revenue entries');
select throws_ok($$insert into public.revenue_entries (provider_id, kind, amount_cents, occurred_on, appointment_id) values ((select id from ids where name = 'pro2'), 'tip', 100, current_date, (select id from ids where name = 'appt'))$$,
  '42501', null, 'a provider cannot attach revenue to another provider''s appointment');

-- ---------- Booking link ----------
select tests.login((select id from ids where name = 'pro'));
update public.provider_profiles set handle = 'pro-studio' where user_id = (select id from ids where name = 'pro');
select throws_ok($$update public.provider_profiles set handle = 'Bad Handle' where user_id = (select id from ids where name = 'pro')$$, '23514', null, 'a handle is lowercase letters, numbers and dashes');
select tests.login((select id from ids where name = 'pro2'));
select throws_ok($$update public.provider_profiles set handle = 'pro-studio' where user_id = (select id from ids where name = 'pro2')$$, '23505', null, 'handles are unique');
select throws_ok($$update public.provider_profiles set verified_at = now() where user_id = (select id from ids where name = 'pro2')$$, '42501', null, 'a provider still cannot verify themselves');
select tests.anon();
select is((select business_name from public.provider_profiles where handle = 'pro-studio'), 'Pro Studio', 'anyone can open a live provider''s booking page');
select is((select count(*)::int from public.services where provider_id = (select id from ids where name = 'pro')), 1, 'and see their services');

-- ---------- Pro interest ----------
select tests.login((select id from ids where name = 'pro'));
insert into public.pro_interest (user_id, plan) values ((select id from ids where name = 'pro'), 'pro');
select tests.login((select id from ids where name = 'alice'));
select throws_ok($$insert into public.pro_interest (user_id, plan) values ((select id from ids where name = 'alice'), 'pro')$$, '42501', null, 'only providers register Pro interest');
select throws_ok($$select * from public.admin_pro_interest()$$, '42501', null, 'only staff see Pro interest counts');
select tests.login((select id from ids where name = 'admin'));
select is((select count from public.admin_pro_interest() where plan = 'pro'), 1::bigint, 'staff see how many providers want Pro');

-- ---------- Export ----------
select tests.login((select id from ids where name = 'pro'));
select is((select public.export_my_data() -> 'formulas' -> 0 -> 'items' -> 0 ->> 'label'), 'Acme Gloss 7N', 'the export includes formulas');
select is((select public.export_my_data() -> 'client_notes' -> 0 ->> 'private_note'), 'Prefers low heat', 'the export includes private client notes');

-- ---------- Account deletion ----------
reset role;
select lives_ok($$delete from auth.users where id = (select id from ids where name = 'pro')$$, 'a provider with formulas, products and revenue can delete their account');
select is((select count(*)::int from public.products where created_by is null), 1, 'products they added stay in the shared catalog without their name');

select * from finish();
rollback;
