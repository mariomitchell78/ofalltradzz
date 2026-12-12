import Link from 'next/link';
import { pilotGate } from '@ofalltradzz/schemas';
import { Card, Logo } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

type Metrics = {
  window_days: number; live_providers: number; gate_live_providers: number; completed_visits: number; visits_with_record: number;
  record_rate: number | null; gate_record_rate: number; rebook_base: number; rebooked: number; rebook_rate: number | null;
  weekly_active_clients: number; providers: number; clients: number; trials_active: number; trials_started: number; push_devices: number;
  events: Record<string, number>; opted_out: number;
};
type Survey = { responses: number; useful_avg: number | null; would_miss: Record<string, number>; would_pay: Record<string, number>; comments: string[] };
type Refs = { codes: number; pending: number; rewarded: number; capped: number };
const pct = (n: number | null) => (n == null ? 'n/a' : `${Math.round(n * 100)}%`);

/** Pilot gate numbers from our own database. Totals only, never one person's activity. */
export default async function MetricsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { days } = await searchParams;
  const window = [7, 30, 90].includes(Number(days)) ? Number(days) : 30;
  const supabase = await createClient();
  const [m, s, r] = await Promise.all([
    supabase.rpc('admin_pilot_metrics', { p_days: window }),
    supabase.rpc('admin_survey_summary'),
    supabase.rpc('admin_referral_summary'),
  ]);
  const metrics = m.data as Metrics | null;
  const survey = s.data as Survey | null;
  const refs = r.data as Refs | null;
  const gate = metrics ? pilotGate(metrics) : null;

  return (
    <main className="shell wide stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo />
        <Link className="btn btn-secondary" href="/">Back</Link>
      </div>
      <h1>Pilot metrics</h1>
      <nav className="row" aria-label="Window">
        {[7, 30, 90].map((d) => <Link key={d} className={`btn ${d === window ? 'btn-primary' : 'btn-secondary'}`} href={`/metrics?days=${d}`}>Last {d} days</Link>)}
      </nav>
      {m.error || !metrics ? <Card><p className="muted">Only staff can view metrics.</p></Card> : (
        <>
          <Card>
            <h2>Pilot gate {gate?.passed ? 'met' : 'not met yet'}</h2>
            <table className="table">
              <thead><tr><th scope="col">Measure</th><th scope="col">Now</th><th scope="col">Target</th><th scope="col">Met</th></tr></thead>
              <tbody>
                <tr><td>Providers live (public page and a service)</td><td>{metrics.live_providers}</td><td>{metrics.gate_live_providers}</td><td>{gate?.providers ? 'Yes' : 'No'}</td></tr>
                <tr><td>Completed visits where the provider opened the record</td><td>{pct(metrics.record_rate)} ({metrics.visits_with_record} of {metrics.completed_visits})</td><td>{pct(metrics.gate_record_rate)}</td><td>{gate?.records ? 'Yes' : 'No'}</td></tr>
              </tbody>
            </table>
          </Card>
          <Card>
            <h2>Retention and use</h2>
            <p>Rebook rate: {pct(metrics.rebook_rate)} ({metrics.rebooked} of {metrics.rebook_base} completed visits at least two weeks old were booked again with the same provider)</p>
            <p>Weekly active clients: {metrics.weekly_active_clients} · Providers: {metrics.providers} · Clients: {metrics.clients}</p>
            <p>Free trials active: {metrics.trials_active} · started in window: {metrics.trials_started} · Phones with push: {metrics.push_devices}</p>
            <p>Referrals: {refs?.codes ?? 0} codes · {refs?.pending ?? 0} waiting to go live · {refs?.rewarded ?? 0} rewarded · {refs?.capped ?? 0} over the cap</p>
            <p className="muted">App events in window: {Object.entries(metrics.events).map(([k, v]) => `${k} ${v}`).join(' · ') || 'none yet'}. {metrics.opted_out} people turned usage stats off; their events are deleted.</p>
          </Card>
        </>
      )}
      <Card>
        <h2>Client value survey</h2>
        {s.error || !survey ? <p className="muted">Only staff can view the survey.</p> : survey.responses === 0 ? <p className="muted">No answers yet.</p> : (
          <>
            <p>{survey.responses} answers · usefulness {survey.useful_avg ?? 'n/a'} of 5</p>
            <p>Would miss it: very {survey.would_miss.very ?? 0} · somewhat {survey.would_miss.somewhat ?? 0} · not really {survey.would_miss.not ?? 0}</p>
            <p>Would pay to keep it: yes {survey.would_pay.yes ?? 0} · maybe {survey.would_pay.maybe ?? 0} · no {survey.would_pay.no ?? 0}</p>
            <h3>Comments (no names attached)</h3>
            <ul>{survey.comments.map((c, i) => <li key={i}>{c}</li>)}</ul>
          </>
        )}
      </Card>
    </main>
  );
}
