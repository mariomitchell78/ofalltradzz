// notify: sends queued notifications through Expo's push service, then checks the delivery
// receipts of earlier ones. The scheduler calls it every minute.
import { scheduled } from '../_shared/scheduler.ts';
import { batches, EXPO_RECEIPTS_URL, EXPO_SEND_URL, outcomes, receiptResults, type Claimed, type ExpoReceipt, type ExpoTicket } from './lib.ts';

// Tests point this at a stand-in for Expo.
const expo = Deno.env.get('EXPO_PUSH_BASE');
const at = (url: string) => (expo ? url.replace('https://exp.host', expo) : url);

async function post<T>(url: string, body: unknown): Promise<{ data?: T; status: string }> {
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  try {
    const res = await fetch(at(url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    return { data: res.ok ? ((await res.json()) as { data?: T }).data : undefined, status: `http ${res.status}` };
  } catch {
    return { status: 'network' };
  }
}

scheduled('notify', async (admin) => {
  const claimed = await admin.rpc('claim_notifications', { p_limit: 300 });
  if (claimed.error) throw new Error(claimed.error.message);
  const rows = (claimed.data ?? []) as Claimed[];
  let failed = 0;
  // Each batch is recorded before the next is sent, so a run that stops half way repeats at most one.
  for (const batch of batches(rows)) {
    const sent = batch.sent.length ? await post<ExpoTicket[]>(EXPO_SEND_URL, batch.sent.map((s) => s.message)) : { data: [], status: '' };
    for (const r of outcomes(batch.rows, batch.sent, sent.data ?? [], sent.status)) {
      const { error } = await admin.rpc('finish_notification', { p_id: r.id, p_error: r.error, p_dead_tokens: r.deadTokens, p_tickets: r.tickets, p_skipped: r.skipped });
      if (error) console.error('finish_notification:', error.message);
      if (r.error) failed++;
    }
  }

  const due = await admin.rpc('claim_receipts', { p_limit: 300 });
  if (due.error) throw new Error(due.error.message);
  const ids = ((due.data ?? []) as { ticket_id: string }[]).map((r) => r.ticket_id);
  if (ids.length) {
    const { data } = await post<Record<string, ExpoReceipt>>(EXPO_RECEIPTS_URL, { ids });
    const results = receiptResults(data);
    if (results.length) {
      const { error } = await admin.rpc('finish_receipts', { p_results: results });
      if (error) throw new Error(error.message);
    }
  }
  return { claimed: rows.length, failed, receipts: ids.length };
});
