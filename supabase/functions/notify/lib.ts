// Pure logic for the notify function, kept free of Deno and network code so it can be
// unit tested with Node. See index.ts for the handler.

export type Claimed = { id: number; user_id: string; title: string; body: string; data: Record<string, unknown>; tokens: string[] };
export type ExpoMessage = { to: string; title: string; body: string; data: Record<string, unknown>; sound: 'default'; priority: 'high' };
export type ExpoTicket = { status: 'ok'; id: string } | { status: 'error'; message?: string; details?: { error?: string } };
export type ExpoReceipt = { status: 'ok' } | { status: 'error'; message?: string; details?: { error?: string } };
export type Sent = { message: ExpoMessage; outboxId: number };
export type Outcome = { id: number; error: string | null; skipped: string | null; deadTokens: string[]; tickets: { id: string; token: string }[] };

export const EXPO_SEND_URL = 'https://exp.host/--/api/v2/push/send';
export const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
/** Expo's limit for one request. A person has at most 10 devices, so an alert always fits. */
export const EXPO_BATCH = 100;

const TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/;

/** One Expo message per device. Each entry remembers which outbox row it came from. */
export function toMessages(rows: Claimed[]): Sent[] {
  const out: Sent[] = [];
  for (const r of rows) {
    for (const to of new Set(r.tokens)) {
      if (!TOKEN.test(to)) continue;
      out.push({ outboxId: r.id, message: { to, title: r.title, body: r.body, data: r.data ?? {}, sound: 'default', priority: 'high' } });
    }
  }
  return out;
}

/** Splits rows into requests of at most 100 messages. One alert is never split over two. */
export function batches(rows: Claimed[], size = EXPO_BATCH): { rows: Claimed[]; sent: Sent[] }[] {
  const out: { rows: Claimed[]; sent: Sent[] }[] = [];
  for (const r of rows) {
    const sent = toMessages([r]).slice(0, size);
    const last = out.at(-1);
    if (last && last.sent.length + sent.length <= size) {
      last.rows.push(r);
      last.sent.push(...sent);
    } else out.push({ rows: [r], sent });
  }
  return out;
}

const errorOf = (t: { message?: string; details?: { error?: string } }) => t.details?.error ?? t.message ?? 'error';

/**
 * Turns Expo's tickets back into one result per outbox row. A row counts as sent when at least one
 * device accepted it, so no device gets it twice. A row with no working device is skipped, not
 * retried. DeviceNotRegistered tokens are reported as dead.
 */
export function outcomes(rows: Claimed[], sent: Sent[], tickets: (ExpoTicket | undefined)[], missing = 'no ticket'): Outcome[] {
  return rows.map((r) => {
    const errors: string[] = [], deadTokens: string[] = [], accepted: { id: string; token: string }[] = [];
    let ok = false;
    sent.forEach((s, i) => {
      if (s.outboxId !== r.id) return;
      const t = tickets[i];
      if (t?.status === 'ok') {
        ok = true;
        if (t.id) accepted.push({ id: t.id, token: s.message.to });
      } else if (t && errorOf(t) === 'DeviceNotRegistered') deadTokens.push(s.message.to);
      else errors.push(t ? errorOf(t) : missing);
    });
    const error = ok || !errors.length ? null : errors.slice(0, 3).join(', ');
    return { id: r.id, error, skipped: ok || error ? null : 'no device', deadTokens, tickets: accepted };
  });
}

/** What the receipts say. A ticket without a receipt yet is left out, and asked about again later. */
export function receiptResults(receipts: Record<string, ExpoReceipt> | undefined): { id: string; error: string | null }[] {
  return Object.entries(receipts ?? {}).map(([id, r]) => ({ id, error: r.status === 'ok' ? null : errorOf(r) }));
}
