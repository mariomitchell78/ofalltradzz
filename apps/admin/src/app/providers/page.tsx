import Link from 'next/link';
import { Button, Card, Logo } from '@/components/ui';
import { staffRole } from '@/lib/access';
import { can } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';
import { setVerified } from '../actions';

export const dynamic = 'force-dynamic';

/** Provider verification queue. Only admins can change verification; support can view. */
export default async function Providers() {
  const verify = can(await staffRole(), 'providers.verify');
  const supabase = await createClient();
  const [{ data, error }, interest] = await Promise.all([supabase.rpc('admin_list_providers'), supabase.rpc('admin_pro_interest')]);
  return (
    <main className="shell wide stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo />
        <Link className="btn btn-secondary" href="/">Back</Link>
      </div>
      <h1>Providers</h1>
      <p className="muted">Verified means OFALLTRADZZ checked identity and licence. Specialties and years are self-reported.{verify ? null : ' Your role can view providers. Verifying them is for admins.'}</p>
      {!interest.error ? (
        <Card>
          <h2>Pro interest test</h2>
          <p className="muted">Providers who tapped &quot;Start free trial&quot;. Nothing is charged; this only counts interest.</p>
          <p>Pro: {interest.data?.find((r) => r.plan === 'pro')?.count ?? 0} · Studio: {interest.data?.find((r) => r.plan === 'studio')?.count ?? 0}</p>
        </Card>
      ) : null}
      <Card>
        {error ? <p className="muted">Only staff can view providers.</p> : (
          <table className="table">
            <thead><tr><th scope="col">Business</th><th scope="col">City</th><th scope="col">Live</th><th scope="col">Services</th><th scope="col">Verified</th>{verify ? <th scope="col"><span className="sr-only">Action</span></th> : null}</tr></thead>
            <tbody>
              {(data ?? []).map((p) => (
                <tr key={p.user_id}>
                  <td>{p.business_name ?? p.display_name ?? 'Unnamed'}</td>
                  <td className="muted">{[p.city, p.region].filter(Boolean).join(', ')}</td>
                  <td>{p.is_public ? 'Yes' : 'No'}</td>
                  <td>{p.service_count}</td>
                  <td>{p.verified_at ? new Date(p.verified_at).toLocaleDateString() : 'No'}</td>
                  {verify ? <td>
                    <form action={setVerified} className="row" style={{ alignItems: 'center' }}>
                      <input type="hidden" name="id" value={p.user_id} />
                      <input type="hidden" name="verified" value={String(!p.verified_at)} />
                      <label className="sr-only" htmlFor={`reason-${p.user_id}`}>Reason</label>
                      <input id={`reason-${p.user_id}`} name="reason" placeholder="Reason (required)" required minLength={3} maxLength={300} />
                      <Button type="submit" variant="ghost">{p.verified_at ? 'Remove' : 'Verify'}</Button>
                    </form>
                  </td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </main>
  );
}
