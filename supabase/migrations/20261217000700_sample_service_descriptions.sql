-- Rio's phone feedback (2026-12-14): "is there a way to show the service description".
-- The app already shows descriptions; the sample providers just had none. Give their
-- services real descriptions, now and whenever sample mode is turned on again.

create function public.test_fill_sample_descriptions() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.services s set description = d.description, updated_at = now()
  from (values
    ('Retwist', 'Palm roll or interlock retwist of new growth, with a scalp cleanse and light oil. Low tension on edges.'),
    ('Interlocking maintenance', 'Interlocking of new growth with a tool, root to tip check, and a scalp cleanse. Best for mature or micro locs.'),
    ('Consultation', 'A 30-minute chat about your hair history, goals and the right service. We look at your beauty record together.'),
    ('Knotless braids', 'Medium knotless braids to mid-back. Hair included. Edges kept loose and tension-free.'),
    ('Cornrows', 'Straight-back or simple pattern cornrows on your own hair. Wash and blow-dry not included.'),
    ('Fade', 'Clipper fade with lineup and beard tidy. Tell us your usual guard numbers.'),
    ('Gloss', 'Demi-permanent gloss for shine and tone. A patch test is needed 48 hours before if you have not had one with us.'),
    ('Balayage', 'Hand-painted lightening with toner and a bond-building treatment. Includes a consultation and patch test.'),
    ('Silk press', 'Wash, deep condition, blow-dry and flat-iron silk press with heat protectant.')
  ) as d(name, description)
  where s.name = d.name and s.description is null
    and s.provider_id in (select user_id from public.test_sample_accounts);
end $$;
revoke execute on function public.test_fill_sample_descriptions() from public, anon, authenticated;

create or replace function public.test_enable_sample_mode() returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  d int;
begin
  update public.platform_settings set value = 'true' where key = 'testing.enabled';
  for r in select * from (values
    ('5a000000-0000-4000-8000-000000000001'::uuid, 'nafeeza.sample@ofalltradzz.invalid', 'Nafeeza', 'The Natural Hair Effect (sample)', 'sample-nafeeza', 'Loctician for 9 years. Mature locs, interlocking and low-tension retwists. A sample provider for testing.', array['locs_braids', 'hair']::public.record_section_key[]),
    ('5a000000-0000-4000-8000-000000000002'::uuid, 'krit.sample@ofalltradzz.invalid', 'Krit', 'Braid Bar (sample)', 'sample-krit', 'Braids and edge-safe styling. A sample provider for testing.', array['locs_braids', 'barbering']::public.record_section_key[]),
    ('5a000000-0000-4000-8000-000000000003'::uuid, 'nami.sample@ofalltradzz.invalid', 'Nami', 'Crown Studio (sample)', 'sample-nami', 'Colorist. Gloss, balayage and color correction. A sample provider for testing.', array['color', 'hair']::public.record_section_key[])
  ) as t(id, email, display_name, business, handle, bio, specialties)
  loop
    insert into auth.users (id, email, raw_user_meta_data) values (r.id, r.email, jsonb_build_object('display_name', r.display_name))
      on conflict (id) do nothing;
    insert into public.profiles (id, display_name) values (r.id, r.display_name) on conflict (id) do nothing;
    insert into public.user_roles (user_id, role) values (r.id, 'provider') on conflict do nothing;
    insert into public.provider_profiles (user_id) values (r.id) on conflict do nothing;
    insert into public.test_sample_accounts (user_id) values (r.id) on conflict do nothing;
    if not exists (select 1 from public.services where provider_id = r.id) then
      if r.handle = 'sample-nafeeza' then
        insert into public.services (provider_id, name, duration_minutes, price_cents, category, sort) values
          (r.id, 'Retwist', 120, 9500, 'locs_braids', 0), (r.id, 'Interlocking maintenance', 150, 12000, 'locs_braids', 1), (r.id, 'Consultation', 30, 0, 'locs_braids', 2);
      elsif r.handle = 'sample-krit' then
        insert into public.services (provider_id, name, duration_minutes, price_cents, category, sort) values
          (r.id, 'Knotless braids', 240, 22000, 'locs_braids', 0), (r.id, 'Cornrows', 90, 7000, 'locs_braids', 1), (r.id, 'Fade', 45, 4000, 'barbering', 2);
      else
        insert into public.services (provider_id, name, duration_minutes, price_cents, category, sort) values
          (r.id, 'Gloss', 60, 8500, 'color', 0), (r.id, 'Balayage', 180, 26000, 'color', 1), (r.id, 'Silk press', 90, 9000, 'hair', 2);
      end if;
    end if;
    if not exists (select 1 from public.availability_rules where provider_id = r.id) then
      for d in 1..6 loop
        insert into public.availability_rules (provider_id, weekday, start_time, end_time) values (r.id, d, '09:00', '18:00');
      end loop;
    end if;
    update public.provider_profiles set business_name = r.business, bio = r.bio, city = 'Las Vegas', region = 'NV',
      specialties = r.specialties, timezone = 'America/Los_Angeles', instant_book = false, min_notice_minutes = 0,
      handle = r.handle, verified_at = coalesce(verified_at, now()), is_public = true
    where user_id = r.id;
  end loop;
  perform public.test_fill_sample_descriptions();
end $$;
revoke execute on function public.test_enable_sample_mode() from public, anon, authenticated;

select public.test_fill_sample_descriptions();
