export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
/** Set only on the hosted QA dashboard: the commit it was built from. */
export const qaCommit = (process.env.NEXT_PUBLIC_QA_COMMIT ?? '').slice(0, 7);
export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);
