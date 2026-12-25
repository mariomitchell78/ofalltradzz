import Link from 'next/link';
import { Button, Card, Logo } from '@/components/ui';
import { staffRole } from '@/lib/access';
import { can } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';
import { reviewLicense } from '../actions';

export const dynamic = 'force-dynamic';

/**
 * License checks for the verified badge. Staff look up the number on the state board's
 * public lookup, then an admin approves (sets the badge) or rejects with a note the
 * provider sees. Every decision is audited.
 */
export default async function Licenses({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = 'pending' } = await searchParams;
  const filter = ['pending', 'approved', 'rejected'].includes(status) ? status : null;
  const review = can(await staffRole(), 'licenses.review');
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_list_license_submissions', { p_status: filter });
  const paths = (data ?? []).map((r) => r.photo_path).filter((p): p is string => !!p);
  const signed = paths.length ? (await supabase.storage.from('licenses').createSignedUrls(paths, 600)).data ?? [] : [];
  const url = (p: string | null) => (p ? signed.find((s) => s.path === p)?.signedUrl ?? null : null);
  return (
    <main className="shell wide stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo />
        <Link className="btn btn-secondary" href="/">Back</Link>
      </div>
      <h1>License checks</h1>
      <p className="muted">Check the number with the state board&apos;s license lookup before approving. Photos are private and links expire after 10 minutes.{review ? null : ' Your role can view license checks. Approving and rejecting is for admins.'}</p>
      <nav className="row" aria-label="Filter by status">
        {['pending', 'approved', 'rejected'].map((s) => (
          <Link key={s} className={`btn ${filter === s ? 'btn-primary' : 'btn-secondary'}`} href={`/licenses?status=${s}`}>{s[0]!.toUpperCase() + s.slice(1)}</Link>
        ))}
        <Link className={`btn ${filter === null ? 'btn-primary' : 'btn-secondary'}`} href="/licenses?status=all">All</Link>
      </nav>
      <Card>
        {error ? <p className="muted">Only staff can view license checks.</p> : (data ?? []).length === 0 ? <p className="muted">Nothing here.</p> : (
          <table className="table">
            <thead><tr><th scope="col">Sent</th><th scope="col">Provider</th><th scope="col">License</th><th scope="col">Photo</th><th scope="col">Status</th></tr></thead>
            <tbody>
              {data!.map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.created_at).toLocaleString()}</td>
                  <td>{r.business_name ?? r.display_name ?? 'Provider'}{r.verified ? <><br /><span className="muted">Verified</span></> : null}</td>
                  <td>{r.license_type}<br />{r.state} · {r.license_number}{r.insured ? <><br /><span className="muted">Says insured</span></> : null}</td>
                  <td>{url(r.photo_path) ? <a href={url(r.photo_path)!} target="_blank" rel="noreferrer">Open photo</a> : <span className="muted">{r.photo_path ? 'Not shown for your role' : 'None'}</span>}</td>
                  <td>
                    {r.status !== 'pending' || !review ? <p>{r.status}{r.staff_note ? `: ${r.staff_note}` : ''}</p> : (
                      <div className="stack">
                        {[true, false].map((approve) => (
                          <form key={String(approve)} action={reviewLicense} className="row" style={{ alignItems: 'center' }}>
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="approve" value={String(approve)} />
                            <label className="sr-only" htmlFor={`n-${r.id}-${approve}`}>Note</label>
                            <input id={`n-${r.id}-${approve}`} name="note" placeholder={approve ? 'How you checked it' : 'Why (the provider sees this)'} required minLength={3} maxLength={300} />
                            <Button type="submit" variant={approve ? 'primary' : 'ghost'}>{approve ? 'Approve' : 'Reject'}</Button>
                          </form>
                        ))}
                      </div>
                    )}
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
