// notify: sends queued notifications through Expo's push service.
// Runs only on Supabase Edge Functions with the service role; the secret key never
// reaches a client. Call it on a schedule (every minute) with the header
// x-notify-secret set to the scheduler secret (private.job_settings, checked by notify_secret_ok). Body {"digest": true}
// also queues the daily rebook digest.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { chunk, EXPO_PUSH_URL, outcomes, sameSecret, toMessages, type Claimed, type ExpoTicket } from './lib.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  // The scheduler's secret lives in the database (migration 20261217001000); a NOTIFY_SECRET
  // function secret, if one is set, also works (manual runs).
  const given = req.headers.get('x-notify-secret');
  const envOk = sameSecret(given, Deno.env.get('NOTIFY_SECRET'));
  const dbOk = !envOk && !!given && (await admin.rpc('notify_secret_ok', { p_secret: given })).data === true;
  if (!envOk && !dbOk) return json({ error: 'forbidden' }, 403);
  const body = await req.json().catch(() => ({}));
  if (body?.digest === true) {
    const { error } = await admin.rpc('queue_rebook_digests');
    if (error) return json({ error: 'digest failed' }, 500);
  }

  const { data, error } = await admin.rpc('claim_notifications', { p_limit: 300 });
  if (error) return json({ error: 'claim failed' }, 500);
  const rows = (data ?? []) as Claimed[];
  const sent = toMessages(rows);
  const tickets: (ExpoTicket | undefined)[] = [];
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  for (const batch of chunk(sent)) {
    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
        body: JSON.stringify(batch.map((b) => b.message)),
      });
      const out = res.ok ? ((await res.json()) as { data?: ExpoTicket[] }) : { data: [] };
      for (let i = 0; i < batch.length; i++) tickets.push(out.data?.[i] ?? { status: 'error', message: `http ${res.status}` });
    } catch {
      for (let i = 0; i < batch.length; i++) tickets.push({ status: 'error', message: 'network' });
    }
  }
  const results = outcomes(rows, sent, tickets);
  for (const r of results) {
    await admin.rpc('finish_notification', { p_id: r.id, p_error: r.error, p_dead_tokens: r.deadTokens });
  }
  return json({ claimed: rows.length, devices: sent.length, failed: results.filter((r) => r.error).length }, 200);
});

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
