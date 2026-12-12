import Link from 'next/link';
import { Button, Card, Logo } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';
import { setFlag, signOut } from './actions';

export const dynamic = 'force-dynamic';

export default async function AdminHome() {
  const supabase = await createClient();
  const [{ data: flags }, { data: settings }, { data: audit, error: auditError }] = await Promise.all([
    supabase.from('feature_flags').select('*').order('key'),
    supabase.from('platform_settings').select('*').order('key'),
    supabase.from('admin_audit_logs').select('*').order('created_at', { ascending: false }).limit(25),
  ]);

  return (
    <main className="shell wide stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo />
        <form action={signOut}><Button variant="secondary" type="submit">Sign out</Button></form>
      </div>

      <nav className="row" aria-label="Staff tools">
        <Link className="btn btn-secondary" href="/moderation">Reports</Link>
        <Link className="btn btn-secondary" href="/providers">Providers</Link>
      </nav>

      <h2>Feature flags</h2>
      <Card>
        {(flags ?? []).length === 0 ? <p className="muted">No flags.</p> : (
          <table className="table">
            <thead><tr><th scope="col">Flag</th><th scope="col">Description</th><th scope="col">State</th><th scope="col"><span className="sr-only">Action</span></th></tr></thead>
            <tbody>
              {flags!.map((f) => (
                <tr key={f.key}>
                  <td><code>{f.key}</code></td>
                  <td className="muted">{f.description}</td>
                  <td>{f.enabled ? 'On' : 'Off'}</td>
                  <td>
                    <form action={setFlag}>
                      <input type="hidden" name="key" value={f.key} />
                      <input type="hidden" name="enabled" value={String(!f.enabled)} />
                      <input type="hidden" name="rolloutPercent" value={f.enabled ? 0 : 100} />
                      <Button variant="ghost" type="submit">Turn {f.enabled ? 'off' : 'on'}</Button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <h2>Platform settings</h2>
      <Card>
        <table className="table">
          <thead><tr><th scope="col">Key</th><th scope="col">Value</th><th scope="col">Description</th><th scope="col">Public</th></tr></thead>
          <tbody>
            {(settings ?? []).map((s) => (
              <tr key={s.key}><td><code>{s.key}</code></td><td><code>{JSON.stringify(s.value)}</code></td><td className="muted">{s.description}</td><td>{s.is_public ? 'Yes' : 'No'}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>

      <h2>Audit log</h2>
      <Card>
        {auditError ? <p className="muted">Only admins can view the audit log.</p> : (audit ?? []).length === 0 ? <p className="muted">No entries yet.</p> : (
          <table className="table">
            <thead><tr><th scope="col">When</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Actor</th><th scope="col">Reason</th></tr></thead>
            <tbody>
              {audit!.map((a) => (
                <tr key={a.id}><td>{new Date(a.created_at).toLocaleString()}</td><td>{a.action}</td><td><code>{a.target_table}:{a.target_id}</code></td><td><code>{a.actor_id?.slice(0, 8) ?? 'system'}</code></td><td className="muted">{a.reason ?? ''}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </main>
  );
}
