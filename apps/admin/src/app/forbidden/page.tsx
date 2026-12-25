import Link from 'next/link';
import { Logo } from '@/components/ui';
import { staffRole } from '@/lib/access';
import { isSupabaseConfigured } from '@/lib/env';

export const dynamic = 'force-dynamic';

export default async function Forbidden() {
  const role = isSupabaseConfigured ? await staffRole() : null;
  return (
    <main className="shell stack">
      <Logo />
      {role ? (
        <>
          <h1>Not available for your role</h1>
          <p className="muted">Your staff role can&apos;t open this page or do this. Nothing was changed.</p>
          <p><Link className="btn btn-secondary" href="/">Back to the dashboard</Link></p>
        </>
      ) : (
        <>
          <h1>No admin access</h1>
          <p className="muted">This account does not have a staff role. Ask an administrator if you need access.</p>
        </>
      )}
    </main>
  );
}
