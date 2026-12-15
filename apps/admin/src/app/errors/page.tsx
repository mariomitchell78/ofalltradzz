import Link from 'next/link';
import { Card, Logo } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const RANGES = [1, 7, 30] as const;

/**
 * Crashes and unhandled errors the app reported, grouped by message. Shows counts,
 * versions, platforms and screen templates only: never who, and never record content.
 */
export default async function Errors({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { days: raw } = await searchParams;
  const days = RANGES.includes(Number(raw) as (typeof RANGES)[number]) ? Number(raw) : 7;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_list_client_errors', { p_days: days });
  const rows = data ?? [];
  const crashes = rows.filter((r) => r.fatal).reduce((n, r) => n + r.reports, 0);
  return (
    <main className="shell wide stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo />
        <Link className="btn btn-secondary" href="/">Back</Link>
      </div>
      <h1>App errors</h1>
      <p className="muted">Crashes and errors the app reported, grouped by message. Kept 30 days. Emails and long numbers are masked before they are stored.</p>
      <nav className="row" aria-label="Time range">
        {RANGES.map((d) => (
          <Link key={d} className={`btn ${days === d ? 'btn-primary' : 'btn-secondary'}`} href={`/errors?days=${d}`}>{d === 1 ? 'Last day' : `Last ${d} days`}</Link>
        ))}
      </nav>
      {error ? <Card><p className="muted">Only staff can view app errors.</p></Card> : (
        <>
          <p>{rows.length} distinct errors · {crashes} crash reports</p>
          <Card>
            {rows.length === 0 ? <p className="muted">No errors reported in this range.</p> : (
              <table className="table">
                <thead><tr><th scope="col">Last seen</th><th scope="col">Error</th><th scope="col">Reports</th><th scope="col">People</th><th scope="col">Where</th><th scope="col">Versions</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.message}>
                      <td>{new Date(r.last_seen).toLocaleString()}</td>
                      <td>
                        <strong>{r.fatal ? 'Crash: ' : ''}</strong>{r.message}
                        {r.sample_stack ? (
                          <details><summary className="muted">Stack</summary><pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{r.sample_stack}</pre></details>
                        ) : null}
                      </td>
                      <td>{r.reports}</td>
                      <td>{r.people}</td>
                      <td className="muted">{(r.screens ?? []).join(', ')}{r.platforms?.length ? ` · ${r.platforms.join(', ')}` : ''}</td>
                      <td className="muted">{(r.versions ?? []).join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </main>
  );
}
