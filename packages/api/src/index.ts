import { createClient, type SupabaseClient, type SupabaseClientOptions } from '@supabase/supabase-js';
import { appRoles, type AppRole } from '@ofalltradzz/schemas';
import type { Database } from './database.js';

export type { AppointmentStatus, Database, PaidPlan, Plan, ProductCategory, RevenueKind } from './database.js';
export type AppSupabaseClient = SupabaseClient<Database>;

/**
 * Creates a browser/mobile client. Only the publishable (anon) key may be passed here:
 * service-role keys are rejected so they can never ship in a client bundle.
 */
export function createAppClient(
  url: string,
  publishableKey: string,
  options?: SupabaseClientOptions<'public'>,
): AppSupabaseClient {
  assertPublishableKey(publishableKey);
  return createClient<Database>(url, publishableKey, options);
}

export function assertPublishableKey(key: string): void {
  if (key.startsWith('sb_secret_')) throw new Error('Refusing to use a Supabase secret key in a client.');
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(atob(parts[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string };
      if (payload.role === 'service_role') throw new Error('Refusing to use a service_role key in a client.');
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('Refusing')) throw e;
    }
  }
}

/** Reads the cached roles claim set by public.custom_access_token_hook. UX only; RLS decides access. */
export function rolesFromAccessToken(accessToken: string | undefined | null): AppRole[] {
  if (!accessToken) return [];
  const part = accessToken.split('.')[1];
  if (!part) return [];
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))) as { app_roles?: unknown };
    if (!Array.isArray(claims.app_roles)) return [];
    return claims.app_roles.filter((r): r is AppRole => (appRoles as readonly string[]).includes(r as string));
  } catch {
    return [];
  }
}

/** Which home a signed-in person lands on. Provider wins when someone holds both. */
export function homeFor(roles: AppRole[]): 'onboarding' | 'client' | 'provider' {
  if (roles.includes('provider')) return 'provider';
  if (roles.includes('client')) return 'client';
  return 'onboarding';
}
