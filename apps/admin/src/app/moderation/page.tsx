import Link from 'next/link';
import { Button, Card, Logo } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';
import { resolveReport } from '../actions';

export const dynamic = 'force-dynamic';

/** Reports queue. Staff see the report and the one reported message, never the rest of the thread. */
export default async function Moderation({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = 'open' } = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_list_reports', { p_status: status });
  return (
    <main className="shell wide stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo />
        <Link className="btn btn-secondary" href="/">Back</Link>
      </div>
      <h1>Reports</h1>
      <div className="row">
        {['open', 'actioned', 'dismissed', 'all'].map((s) => (
          <Link key={s} className={`btn ${s === status ? 'btn-primary' : 'btn-secondary'}`} href={`/moderation?status=${s}`}>{s[0]!.toUpperCase() + s.slice(1)}</Link>
        ))}
      </div>
      {error ? <Card><p className="muted">Only staff can view reports.</p></Card> : (data ?? []).length === 0 ? <Card><p className="muted">Nothing here.</p></Card> : null}
      {(data ?? []).map((r) => (
        <Card key={r.id}>
          <div className="stack">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong>{r.reason} · {r.reported_name ?? 'Unknown'} ({r.reports_against} {r.reports_against === 1 ? 'report' : 'reports'} in total)</strong>
              <span className="muted">{new Date(r.created_at).toLocaleString()} · from {r.reporter_name ?? 'a deleted account'}</span>
            </div>
            {r.details ? <p>{r.details}</p> : null}
            {r.message_body ? <blockquote className="muted">“{r.message_body}”</blockquote> : r.message_kind ? <p className="muted">Reported a {r.message_kind} message.</p> : null}
            {r.status === 'open' ? (
              <form action={resolveReport} className="row" style={{ alignItems: 'flex-end' }}>
                <input type="hidden" name="id" value={r.id} />
                <div className="field" style={{ flex: 1, minWidth: 240 }}>
                  <label htmlFor={`note-${r.id}`}>Note (required, kept in the audit log)</label>
                  <input id={`note-${r.id}`} name="note" required minLength={3} maxLength={1000} />
                </div>
                <Button type="submit" name="status" value="actioned">Action taken</Button>
                <Button type="submit" name="status" value="dismissed" variant="secondary">Dismiss</Button>
              </form>
            ) : (
              <p className="muted">{r.status} {r.handled_at ? new Date(r.handled_at).toLocaleString() : ''}: {r.resolution_note}</p>
            )}
          </div>
        </Card>
      ))}
    </main>
  );
}
