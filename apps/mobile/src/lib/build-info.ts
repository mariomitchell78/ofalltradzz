/**
 * Which build this is. The browser QA build sets EXPO_PUBLIC_APP_ENV=qa and the commit it
 * was made from (.github/workflows/qa-web.yml). A QA build only ever talks to the hosted
 * test project: no demo mode, no testing kit and no sample providers.
 */
export const isQaBuild = process.env.EXPO_PUBLIC_APP_ENV === 'qa';
export const buildCommit = (process.env.EXPO_PUBLIC_BUILD_COMMIT ?? '').slice(0, 7);

/** The testing kit's sample providers (supabase/migrations/20261216000100_testing_kit.sql). */
export const SAMPLE_PROVIDER_IDS = [
  '5a000000-0000-4000-8000-000000000001',
  '5a000000-0000-4000-8000-000000000002',
  '5a000000-0000-4000-8000-000000000003',
] as const;
