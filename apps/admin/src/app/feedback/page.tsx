import Link from 'next/link';
import { Button, Card, Logo } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';
import { setFeedbackStatus } from '../actions';

export const dynamic = 'force-dynamic';

const FILTERS = [
  { key: '', label: 'All' },
  { key: 'new', label: 'New' },
  { key: 'seen', label: 'Seen' },
  { key: 'fixed', label: 'Fixed' },
] as const;

/**
 * "Report a problem" notes from testers. Shows the tester's name, the screen, the note
 * and the app version only: never beauty records or messages.
 */
export default async function Feedback({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = '' } = await searchParams;
  const filter = ['new', 'seen', 'fixed'].includes(status) ? status : null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_list_feedback', { p_status: filter });
  return (
    <main className="shell wide stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo />
        <Link className="btn btn-secondary" href="/">Back</Link>
      </div>
      <h1>Tester feedback</h1>
      <p className="muted">Problems testers reported from the app, newest first.</p>
      <nav className="row" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <Link key={f.key} className={`btn ${(filter ?? '') === f.key ? 'btn-primary' : 'btn-secondary'}`} href={f.key ? `/feedback?status=${f.key}` : '/feedback'}>{f.label}</Link>
        ))}
      </nav>
      <Card>
        {error ? <p className="muted">Only staff can view feedback.</p> : (data ?? []).length === 0 ? <p className="muted">No reports yet.</p> : (
          <table className="table">
            <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">Screen</th><th scope="col">Problem</th><th scope="col">Version</th><th scope="col">Status</th></tr></thead>
            <tbody>
              {data!.map((f) => (
                <tr key={f.id}>
                  <td>{new Date(f.created_at).toLocaleString()}</td>
                  <td>{f.display_name ?? 'No name'}</td>
                  <td>{f.screen ?? ''}</td>
                  <td style={{ whiteSpace: 'pre-wrap' }}>{f.note}</td>
                  <td className="muted">{f.app_version ?? ''}{f.platform ? ` · ${f.platform}` : ''}</td>
                  <td>
                    <form action={setFeedbackStatus} className="row" style={{ alignItems: 'center' }}>
                      <input type="hidden" name="id" value={f.id} />
                      <label className="sr-only" htmlFor={`st-${f.id}`}>Status</label>
                      <select id={`st-${f.id}`} name="status" defaultValue={f.status}>
                        <option value="new">New</option><option value="seen">Seen</option><option value="fixed">Fixed</option>
                      </select>
                      <Button type="submit" variant="ghost">Save</Button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </main>
  );
}
