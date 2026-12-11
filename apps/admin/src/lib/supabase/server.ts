import 'server-only';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { assertPublishableKey, type Database } from '@ofalltradzz/api';
import { supabasePublishableKey, supabaseUrl } from '../env';

/** A new client per request; never cache or share across users. */
export async function createClient() {
  assertPublishableKey(supabasePublishableKey);
  const cookieStore = await cookies();
  return createServerClient<Database>(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: proxy.ts refreshes the session instead.
        }
      },
    },
  });
}
