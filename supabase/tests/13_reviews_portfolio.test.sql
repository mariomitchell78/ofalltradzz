-- Phase 6 slice B: reviews, ratings, portfolio and years in business.
begin;
select plan(32);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.new_user(p_email text, p_name text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, raw_user_meta_data) values (v, p_email, jsonb_build_object('display_name', p_name));
  return v;
end $$;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.visit(p_provider uuid, p_client uuid, p_status public.appointment_status, p_days_ago int) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.appointments (provider_id, client_id, client_name, service_name, starts_at, ends_at, blocked_until, status)
  values (p_provider, p_client, 'Client', 'Retwist', now() - make_interval(days => p_days_ago), now() - make_interval(days => p_days_ago) + interval '2 hours',
          now() - make_interval(days => p_days_ago) + interval '2 hours', p_status)
  returning id into v;
  return v;
end $$;
grant execute on all functions in schema tests to anon, authenticated;
create temp table ids (name text primary key, id uuid) on commit drop;
grant select, insert on ids to anon, authenticated;
insert into ids values ('pro', tests.new_user('pro@example.test', 'Nia Studio')), ('ana', tests.new_user('ana@example.test', 'Ana Lopez')),
  ('ben', tests.new_user('ben@example.test', 'Ben')), ('other', tests.new_user('other@example.test', 'Other Pro')),
  ('admin', tests.new_user('admin@example.test', 'Admin'));
insert into public.user_roles (user_id, role) select id, 'provider' from ids where name in ('pro', 'other');
insert into public.user_roles (user_id, role) select id, 'client' from ids where name in ('ana', 'ben');
insert into public.user_roles (user_id, role) values ((select id from ids where name = 'admin'), 'admin');
insert into public.provider_profiles (user_id, business_name, is_public) select id, 'Nia Studio', true from ids where name = 'pro';
insert into public.provider_profiles (user_id, business_name, is_public) select id, 'Hidden Studio', false from ids where name = 'other';
insert into ids values
  ('done', tests.visit((select id from ids where name = 'pro'), (select id from ids where name = 'ana'), 'completed', 3)),
  ('old', tests.visit((select id from ids where name = 'pro'), (select id from ids where name = 'ana'), 'completed', 120)),
  ('cancelled', tests.visit((select id from ids where name = 'pro'), (select id from ids where name = 'ana'), 'cancelled', 5)),
  ('bens', tests.visit((select id from ids where name = 'pro'), (select id from ids where name = 'ben'), 'completed', 2)),
  ('hidden', tests.visit((select id from ids where name = 'other'), (select id from ids where name = 'ana'), 'completed', 2));

-- ---------- Who can review ----------
select tests.login((select id from ids where name = 'ana'));
select is((select count(*)::int from public.my_reviewable_visits()), 2, 'recent completed visits are listed to review (not old, not cancelled)');
select throws_like($$select public.submit_review((select id from ids where name = 'cancelled'), 5)$$, 'review_not_completed%', 'a cancelled visit cannot be reviewed');
select throws_like($$select public.submit_review((select id from ids where name = 'old'), 5)$$, 'review_too_late%', 'reviews close after 90 days');
select throws_ok($$select public.submit_review((select id from ids where name = 'bens'), 1)$$, '42501', null, 'nobody can review someone else''s visit');
select throws_ok($$select public.submit_review((select id from ids where name = 'done'), 6)$$, '22023', null, 'ratings are 1 to 5');
select lives_ok($$select public.submit_review((select id from ids where name = 'done'), 4, '  Great retwist, gentle on my edges.  ')$$, 'a client reviews a completed visit');
select lives_ok($$select public.submit_review((select id from ids where name = 'done'), 5, 'Great retwist, gentle on my edges.')$$, 'and can edit it');
select is((select count(*)::int from public.reviews), 1, 'editing does not add a second review');
select lives_ok($$select public.submit_review((select id from ids where name = 'done'), 5, 'Great retwist, gentle on my edges.', array['gentle', 'read_record'])$$, 'a client picks what stood out');
select throws_ok($$select public.submit_review((select id from ids where name = 'done'), 5, null, array['free_drinks'])$$, '23514', null, 'only the listed chips are allowed');
select is((select rating::int from public.reviews), 5, 'the edit is kept');
select throws_ok($$insert into public.reviews (appointment_id, provider_id, client_id, rating) values ((select id from ids where name = 'old'), (select id from ids where name = 'pro'), auth.uid(), 5)$$, '42501', null, 'reviews cannot be written around the rules');
select lives_ok($$select public.submit_review((select id from ids where name = 'hidden'), 1, 'Bad')$$, 'a review for a provider that is not live is stored');

select tests.login((select id from ids where name = 'ben'));
select lives_ok($$select public.submit_review((select id from ids where name = 'bens'), 4)$$, 'a second client reviews');

-- ---------- Public view ----------
reset role;
insert into ids select 'nia_review', r.id from public.reviews r where r.appointment_id = (select id from ids where name = 'done');
set local role anon;
select is((select count(*)::int from public.provider_reviews((select id from ids where name = 'pro'))), 2, 'anyone sees a live provider''s reviews');
select is((select reviewer from public.provider_reviews((select id from ids where name = 'pro')) where rating = 5), 'Ana', 'reviewers show by first name only');
select is((select count(*)::int from public.provider_reviews((select id from ids where name = 'other'))), 0, 'a provider that is not live shows no reviews');
select is((select average from public.provider_ratings(array[(select id from ids where name = 'pro')])), 4.5::numeric, 'the average rating');
select is((select count from public.provider_ratings(array[(select id from ids where name = 'pro')])), 2, 'and the count');
select throws_ok($$select * from public.reviews$$, '42501', null, 'the public cannot read the reviews table');

-- ---------- Provider reply and moderation ----------
select tests.login((select id from ids where name = 'pro'));
select lives_ok($$select public.reply_to_review((select id from public.reviews where rating = 5), 'Thank you, Ana!')$$, 'the provider replies');
select tests.login((select id from ids where name = 'other'));
select throws_ok($$select public.reply_to_review((select id from ids where name = 'nia_review'), 'hi')$$, '42501', null, 'another provider cannot reply');
select throws_ok($$select public.admin_hide_review(gen_random_uuid(), true, 'spam')$$, '42501', null, 'only staff hide reviews');
select tests.login((select id from ids where name = 'admin'));
select lives_ok($$select public.admin_hide_review((select id from public.admin_list_reviews() where rating = 4 limit 1), true, 'Off-topic')$$, 'staff hide a review with a reason');
reset role;
select is((select count(*)::int from public.admin_audit_logs where action = 'review.hide'), 1, 'hiding is audited');
set local role anon;
select is((select count(*)::int from public.provider_reviews((select id from ids where name = 'pro'))), 1, 'a hidden review is left out');

-- ---------- Portfolio ----------
select tests.login((select id from ids where name = 'pro'));
select lives_ok($$insert into public.portfolio_items (id, provider_id, storage_path, caption, consent_confirmed)
  values ('11111111-1111-4111-8111-111111111111', auth.uid(), auth.uid() || '/11111111-1111-4111-8111-111111111111.jpg', 'Fresh retwist', true)$$, 'a provider adds a portfolio photo');
select throws_ok($$insert into public.portfolio_items (provider_id, storage_path, consent_confirmed) values (auth.uid(), 'x.jpg', false)$$, '23514', null, 'the client''s OK must be confirmed');
select lives_ok($$update public.provider_profiles set started_year = 2016 where user_id = auth.uid()$$, 'a provider sets the year they started');
select tests.login((select id from ids where name = 'ana'));
select throws_ok($$insert into public.portfolio_items (id, provider_id, storage_path, consent_confirmed)
  values ('22222222-2222-4222-8222-222222222222', auth.uid(), auth.uid() || '/22222222-2222-4222-8222-222222222222.jpg', true)$$, '42501', null, 'a client cannot post portfolio photos');
set local role anon;
select is((select count(*)::int from public.portfolio_items), 1, 'anyone sees a live provider''s portfolio');

-- ---------- Export ----------
select tests.login((select id from ids where name = 'ana'));
select is(jsonb_array_length(public.export_my_data() -> 'reviews_written'), 2, 'the export (version 6) includes reviews written');

select * from finish();
rollback;
