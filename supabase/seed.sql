-- Local and TEST PROJECT seed only. Never applied to production.
-- Turns on the testing kit: sample providers (Nafeeza, Krit, Nami), one-tap sample
-- data and auto-replies. See migrations/20261216000100_testing_kit.sql.
select public.test_enable_sample_mode();

-- Sample studio details for the visit reminder screen.
update public.provider_profiles set address_line = '100 Sample Street, Las Vegas, NV (sample)', arrival_note = 'Sample data: parking in back'
  where user_id in (select user_id from public.test_sample_accounts);
update public.services set prep_note = 'Come with hair washed and fully dry.'
  where provider_id in (select user_id from public.test_sample_accounts) and name in ('Retwist', 'Interlocking maintenance', 'Silk press', 'Knotless braids');
