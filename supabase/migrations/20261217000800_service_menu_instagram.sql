-- Rio's phone feedback (2026-12-14), modelled on how real providers list services:
-- price ranges ("$85 to $200"), times that can run long ("2 hr+"), and a portfolio
-- link to the provider's Instagram.

alter table public.services
  add column price_max_cents int check (price_max_cents between 0 and 10000000),
  add column duration_varies boolean not null default false,
  add constraint services_price_range check (price_max_cents is null or (price_cents is not null and price_max_cents > price_cents));
grant insert (price_max_cents, duration_varies), update (price_max_cents, duration_varies) on public.services to authenticated;

-- Instagram username only (no URL), so the app builds the link itself.
alter table public.provider_profiles
  add column instagram_handle text check (instagram_handle ~ '^[A-Za-z0-9._]{1,30}$');
grant select (instagram_handle) on public.provider_profiles to anon, authenticated;
grant update (instagram_handle) on public.provider_profiles to authenticated;

-- Show the new labels on the sample providers (test projects only: sample accounts exist only there).
update public.services set price_max_cents = 20000, duration_varies = true
  where name = 'Retwist' and price_max_cents is null and provider_id in (select user_id from public.test_sample_accounts);
update public.services set price_max_cents = 35000, duration_varies = true
  where name = 'Balayage' and price_max_cents is null and provider_id in (select user_id from public.test_sample_accounts);
