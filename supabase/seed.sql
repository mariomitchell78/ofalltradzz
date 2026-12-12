-- Local and TEST PROJECT seed only. Never applied to production.
-- Turns on the testing kit: sample providers (Nafeeza, Krit, Nami), one-tap sample
-- data and auto-replies. See migrations/20261216000100_testing_kit.sql.
select public.test_enable_sample_mode();
