import Link from 'next/link';
import { Card, Logo } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Read-only checks to run on a project before it takes real users. Changes nothing. */
export default async function Preflight() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('launch_preflight');
  const rows = data ?? [];
  const failing = rows.filter((r) => !r.ok).length;
  return (
    <main className="shell wide stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo />
        <Link className="btn btn-secondary" href="/">Back</Link>
      </div>
      <h1>Launch checks</h1>
      <p className="muted">Run these on a project before real people use it. On the test project, the testing checks are expected to fail.</p>
      <Card>
        {error ? <p className="muted">Only staff can run launch checks.</p> : (
          <>
            <p>{failing === 0 ? 'All checks pass.' : `${failing} of ${rows.length} checks need attention.`}</p>
            <table className="table">
              <thead><tr><th scope="col">Check</th><th scope="col">Result</th><th scope="col">Why it matters</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.check_name}><td>{r.check_name}</td><td>{r.ok ? 'Pass' : 'Needs attention'}</td><td className="muted">{r.detail}</td></tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Card>
    </main>
  );
}
