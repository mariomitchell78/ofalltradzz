import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@ofalltradzz/api';

/**
 * What each staff role may do. The database decides and refuses on its own; this only keeps
 * the dashboard from offering what it would refuse. The two are compared by
 * supabase/tests/28_staff_permissions.test.sql and e2e/roles.cjs.
 *
 * 'qa' is a support account on the synthetic list (qa_staff_scope migration): it sees and
 * handles synthetic accounts only.
 */
export type StaffRole = 'admin' | 'support' | 'qa';

const TRIAGE = ['users.view', 'providers.view', 'licenses.view', 'reports.handle', 'reviews.handle', 'feedback.handle'] as const;
const INSIGHT = ['metrics.view', 'errors.view', 'preflight.view', 'config.view'] as const;
const ADMIN_ONLY = ['users.suspend', 'users.grantPlan', 'providers.verify', 'licenses.review', 'config.edit', 'audit.view'] as const;

export type Permission = (typeof TRIAGE)[number] | (typeof INSIGHT)[number] | (typeof ADMIN_ONLY)[number];

const GRANTS: Record<StaffRole, readonly Permission[]> = {
  qa: TRIAGE,
  support: [...TRIAGE, ...INSIGHT],
  admin: [...TRIAGE, ...INSIGHT, ...ADMIN_ONLY],
};

export const can = (role: StaffRole | null, permission: Permission): boolean => role !== null && GRANTS[role].includes(permission);

/** The permission a page needs. A page that isn't listed is refused, so a new one has to be added here. */
const PAGES: Record<string, Permission | 'any'> = {
  '/': 'any',
  '/users': 'users.view',
  '/providers': 'providers.view',
  '/licenses': 'licenses.view',
  '/moderation': 'reports.handle',
  '/reviews': 'reviews.handle',
  '/feedback': 'feedback.handle',
  '/metrics': 'metrics.view',
  '/errors': 'errors.view',
  '/preflight': 'preflight.view',
};

export function canOpen(role: StaffRole | null, path: string): boolean {
  if (role === null) return false;
  const page = PAGES[path.length > 1 ? path.replace(/\/+$/, '') : path];
  return page === 'any' || (page !== undefined && can(role, page));
}

/** Asks the database, which also requires the second factor. Any failure means no role. */
export async function readStaffRole(supabase: SupabaseClient<Database>): Promise<StaffRole | null> {
  const { data: isStaff } = await supabase.rpc('is_staff');
  if (isStaff) {
    const { data: isAdmin } = await supabase.rpc('has_app_role', { p_role: 'admin' });
    return isAdmin ? 'admin' : 'support';
  }
  const { data: isQa } = await supabase.rpc('is_qa_staff');
  return isQa ? 'qa' : null;
}
