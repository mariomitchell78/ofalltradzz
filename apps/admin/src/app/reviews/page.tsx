import Link from 'next/link';
import { Button, Card, Logo } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';
import { setReviewHidden } from '../actions';

export const dynamic = 'force-dynamic';

/**
 * Review moderation. Staff can hide a review that breaks the rules (spam, abuse, private
 * details) with a reason, which is audited. Staff cannot edit what a client wrote.
 */
export default async function Reviews({ searchParams }: { searchParams: Promise<{ hidden?: string }> }) {
  const { hidden } = await searchParams;
  const filter = hidden === 'true' ? true : hidden === 'false' ? false : null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_list_reviews', { p_hidden: filter });
  return (
    <main className="shell wide stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo />
        <Link className="btn btn-secondary" href="/">Back</Link>
      </div>
      <h1>Reviews</h1>
      <p className="muted">Hide a review only when it breaks the rules. The reason is saved in the audit log.</p>
      <nav className="row" aria-label="Filter">
        <Link className={`btn ${filter === null ? 'btn-primary' : 'btn-secondary'}`} href="/reviews">All</Link>
        <Link className={`btn ${filter === false ? 'btn-primary' : 'btn-secondary'}`} href="/reviews?hidden=false">Shown</Link>
        <Link className={`btn ${filter === true ? 'btn-primary' : 'btn-secondary'}`} href="/reviews?hidden=true">Hidden</Link>
      </nav>
      <Card>
        {error ? <p className="muted">Only staff can view reviews.</p> : (data ?? []).length === 0 ? <p className="muted">No reviews.</p> : (
          <table className="table">
            <thead><tr><th scope="col">When</th><th scope="col">Provider</th><th scope="col">Client</th><th scope="col">Stars</th><th scope="col">Review</th><th scope="col">Status</th></tr></thead>
            <tbody>
              {data!.map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.created_at).toLocaleDateString()}</td>
                  <td>{r.business_name ?? 'Provider'}</td>
                  <td>{r.reviewer ?? 'Client'}</td>
                  <td>{r.rating}</td>
                  <td style={{ whiteSpace: 'pre-wrap' }}>{r.body ?? ''}{r.reply ? <><br /><span className="muted">Reply: {r.reply}</span></> : null}</td>
                  <td>
                    {r.hidden_at ? <p>Hidden: {r.hidden_reason}</p> : null}
                    <form action={setReviewHidden} className="row" style={{ alignItems: 'center' }}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="hide" value={String(!r.hidden_at)} />
                      <label className="sr-only" htmlFor={`r-${r.id}`}>Reason</label>
                      <input id={`r-${r.id}`} name="reason" placeholder="Reason (required)" required minLength={3} maxLength={300} />
                      <Button type="submit" variant="ghost">{r.hidden_at ? 'Show' : 'Hide'}</Button>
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
