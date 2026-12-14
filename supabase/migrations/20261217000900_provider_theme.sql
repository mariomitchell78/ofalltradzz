-- Rio chose "provider theme" (2026-12-14): a provider picks a preset color theme for their own
-- public profile and booking page. The app keeps the OFALLTRADZZ brand everywhere else.
-- Presets only (see packages/tokens/src/provider-themes.ts), so contrast is always checked.
alter table public.provider_profiles
  add column theme text not null default 'teal' check (theme in ('teal', 'blue', 'plum', 'rose', 'gold', 'forest'));
grant select (theme) on public.provider_profiles to anon, authenticated;
grant update (theme) on public.provider_profiles to authenticated;

-- Show the theme on one sample provider (test projects only).
update public.provider_profiles set theme = 'blue'
  where handle = 'sample-nafeeza' and user_id in (select user_id from public.test_sample_accounts);
