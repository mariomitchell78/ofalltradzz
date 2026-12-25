import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { can, readStaffRole, type Permission } from './permissions';
import { createClient } from './supabase/server';

/** The signed-in person's staff role, asked once per request. */
export const staffRole = cache(async () => readStaffRole(await createClient()));

/** For server actions and pages: a caller without the permission goes to /forbidden and nothing runs. */
export async function requirePermission(permission: Permission): Promise<void> {
  if (!can(await staffRole(), permission)) redirect('/forbidden');
}
