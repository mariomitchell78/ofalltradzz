import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import type { Database } from '@ofalltradzz/api';
import { isSupabaseConfigured, supabasePublishableKey, supabaseUrl } from './lib/env';
import { canOpen, readStaffRole } from './lib/permissions';

const PUBLIC_PATHS = ['/sign-in', '/forbidden'];

/**
 * Admin gate, in order: signed in -> MFA verified (AAL2) -> has a staff role -> that role
 * may open this page (lib/permissions.ts).
 * The UI gate is convenience; Postgres RLS is what actually protects the data.
 */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const redirect = (to: string) => {
    const url = request.nextUrl.clone();
    url.pathname = to;
    url.search = '';
    return NextResponse.redirect(url);
  };
  if (!isSupabaseConfigured) return PUBLIC_PATHS.includes(path) ? NextResponse.next() : redirect('/sign-in');

  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();
  if (PUBLIC_PATHS.includes(path)) return response;
  if (!user) return redirect('/sign-in');

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== 'aal2') return path === '/mfa' ? response : redirect('/mfa');
  if (path === '/mfa') return redirect('/');

  return canOpen(await readStaffRole(supabase), path) ? response : redirect('/forbidden');
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
