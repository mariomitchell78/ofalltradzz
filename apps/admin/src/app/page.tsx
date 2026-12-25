import Link from 'next/link';
import { Button, Card, Logo } from '@/components/ui';
import { staffRole } from '@/lib/access';
import { can } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';
import { setFlag, setSetting, signOut } from './actions';

export const dynamic = 'force-dynamic';

export default async function AdminHome() {
  const role = await staffRole();
  const editConfig = can(role, 'config.edit');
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
        <Link className="btn btn-secondary" href="/users">Users</Link>
        {can(role, 'metrics.view') ? <Link className="btn btn-secondary" href="/metrics">Pilot metrics</Link> : null}
        <Link className="btn btn-secondary" href="/feedback">Tester feedback</Link>
        <Link className="btn btn-secondary" href="/reviews">Reviews</Link>
        <Link className="btn btn-secondary" href="/licenses">License checks</Link>
        {can(role, 'errors.view') ? <Link className="btn btn-secondary" href="/errors">App errors</Link> : null}
        {can(role, 'preflight.view') ? <Link className="btn btn-secondary" href="/preflight">Launch checks</Link> : null}
      </nav>

      {role === 'qa' ? (
        <Card>
          <h2>QA access</h2>
          <p className="muted">You see synthetic test accounts only. You can handle their reports, reviews and feedback. Verifying providers, suspending people, plans, flags, settings and metrics are for real staff.</p>
        </Card>
      ) : (
        <>

      <h2>Feature flags</h2>
      <Card>
        {(flags ?? []).length === 0 ? <p className="muted">No flags.</p> : (
          <table className="table">
            <thead><tr><th scope="col">Flag</th><th scope="col">Description</th><th scope="col">State</th>{editConfig ? <th scope="col"><span className="sr-only">Action</span></th> : null}</tr></thead>
            <tbody>
              {flags!.map((f) => (
                <tr key={f.key}>
                  <td><code>{f.key}</code></td>
                  <td className="muted">{f.description}</td>
                  <td>{f.enabled ? 'On' : 'Off'}</td>
                  {editConfig ? <td>
                    <form action={setFlag} className="row" style={{ alignItems: 'center' }}>
                      <input type="hidden" name="key" value={f.key} />
                      <input type="hidden" name="enabled" value={String(!f.enabled)} />
                      <input type="hidden" name="rolloutPercent" value={f.enabled ? 0 : 100} />
                      <label className="sr-only" htmlFor={`flag-reason-${f.key}`}>Reason</label>
                      <input id={`flag-reason-${f.key}`} name="reason" placeholder="Reason (required)" required minLength={3} maxLength={300} />
                      <Button variant="ghost" type="submit">Turn {f.enabled ? 'off' : 'on'}</Button>
                    </form>
                  </td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <h2>Platform settings</h2>
      <Card>
        <table className="table">
          <thead><tr><th scope="col">Key</th><th scope="col">Description</th><th scope="col">Public</th><th scope="col">{editConfig ? 'Value (JSON, same type)' : 'Value'}</th></tr></thead>
          <tbody>
            {(settings ?? []).map((s) => (
              <tr key={s.key}>
                <td><code>{s.key}</code></td><td className="muted">{s.description}</td><td>{s.is_public ? 'Yes' : 'No'}</td>
                <td>
                  {editConfig ? <form action={setSetting} className="row" style={{ alignItems: 'center' }}>
                    <input type="hidden" name="key" value={s.key} />
                    <label className="sr-only" htmlFor={`val-${s.key}`}>Value for {s.key}</label>
                    <input id={`val-${s.key}`} name="value" defaultValue={JSON.stringify(s.value)} required style={{ fontFamily: 'monospace', minWidth: 120 }} />
                    <label className="sr-only" htmlFor={`reason-${s.key}`}>Reason</label>
                    <input id={`reason-${s.key}`} name="reason" placeholder="Reason (required)" required minLength={3} maxLength={300} />
                    <Button variant="ghost" type="submit">Save</Button>
                  </form> : <code>{JSON.stringify(s.value)}</code>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {can(role, 'audit.view') ? <>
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
      </> : null}
        </>
      )}
    </main>
  );
}
