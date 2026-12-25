import Link from 'next/link';
import { Button, Card, Logo } from '@/components/ui';
import { staffRole } from '@/lib/access';
import { can } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';
import { grantPlan, setSuspended } from '../actions';

export const dynamic = 'force-dynamic';

/**
 * Account search for staff. Shows account facts only (email, roles, plan, status):
 * never beauty records, messages or client lists. Suspend, restore and plan grants
 * are shown to admins only, need a reason and are checked and audited by the database.
 */
export default async function Users({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = '' } = await searchParams;
  const role = await staffRole();
  const suspend = can(role, 'users.suspend');
  const grant = can(role, 'users.grantPlan');
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_list_users', { p_query: q || null });
  return (
    <main className="shell wide stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo />
        <Link className="btn btn-secondary" href="/">Back</Link>
      </div>
      <h1>Users</h1>
      <p className="muted">Account facts only. Staff cannot open anyone&apos;s beauty record from here.</p>
      <form className="row" role="search" style={{ alignItems: 'center' }}>
        <label className="sr-only" htmlFor="q">Search</label>
        <input id="q" name="q" defaultValue={q} placeholder="Email, name, business or handle" style={{ minWidth: 280 }} />
        <Button type="submit" variant="secondary">Search</Button>
      </form>
      <Card>
        {error ? <p className="muted">Only staff can view users.</p> : (data ?? []).length === 0 ? <p className="muted">No accounts match.</p> : (
          <table className="table">
            <thead><tr><th scope="col">Account</th><th scope="col">Roles</th><th scope="col">Plan</th><th scope="col">Status</th>{suspend || grant ? <th scope="col"><span className="sr-only">Actions</span></th> : null}</tr></thead>
            <tbody>
              {data!.map((u) => (
                <tr key={u.user_id}>
                  <td>{u.display_name ?? 'No name'}<br /><span className="muted">{u.email}</span><br /><span className="muted">Joined {new Date(u.created_at).toLocaleDateString()}</span></td>
                  <td>{u.roles.join(', ') || 'none'}{u.is_public ? ' · live' : ''}</td>
                  <td>{u.plan}{u.plan_ends_at ? ` until ${new Date(u.plan_ends_at).toLocaleDateString()}` : ''}</td>
                  <td>{u.suspended_at ? <>Suspended {new Date(u.suspended_at).toLocaleDateString()}<br /><span className="muted">{u.suspended_reason}</span></> : 'Active'}</td>
                  {suspend || grant ? <td className="stack">
                    {suspend ? <form action={setSuspended} className="row" style={{ alignItems: 'center' }}>
                      <input type="hidden" name="id" value={u.user_id} />
                      <input type="hidden" name="suspend" value={String(!u.suspended_at)} />
                      <label className="sr-only" htmlFor={`s-${u.user_id}`}>Reason</label>
                      <input id={`s-${u.user_id}`} name="reason" placeholder="Reason (required)" required minLength={3} maxLength={300} />
                      <Button type="submit" variant="ghost">{u.suspended_at ? 'Restore' : 'Suspend'}</Button>
                    </form> : null}
                    {grant ? <form action={grantPlan} className="row" style={{ alignItems: 'center' }}>
                      <input type="hidden" name="id" value={u.user_id} />
                      <label className="sr-only" htmlFor={`p-${u.user_id}`}>Plan</label>
                      <select id={`p-${u.user_id}`} name="plan" defaultValue="pro"><option value="pro">Pro</option><option value="studio">Studio</option></select>
                      <label className="sr-only" htmlFor={`d-${u.user_id}`}>Days</label>
                      <input id={`d-${u.user_id}`} name="days" type="number" min={1} max={366} defaultValue={30} style={{ width: 70 }} />
                      <label className="sr-only" htmlFor={`r-${u.user_id}`}>Reason</label>
                      <input id={`r-${u.user_id}`} name="reason" placeholder="Reason (required)" required minLength={3} maxLength={300} />
                      <Button type="submit" variant="ghost">Give free days</Button>
                    </form> : null}
                  </td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {suspend ? <p className="muted">Suspending hides a provider page, cancels upcoming appointments for both sides and blocks new bookings, messages and invites. The person can still see, export and delete their own data. Restoring does not put a provider page back live; the provider does that.</p> : <p className="muted">Your role can view accounts. Suspending people and giving free days is for admins.</p>}
    </main>
  );
}
