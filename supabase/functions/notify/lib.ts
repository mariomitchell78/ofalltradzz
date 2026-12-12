// Pure logic for the notify function, kept free of Deno and network code so it can be
// unit tested with Node. See index.ts for the HTTP handler.

export type Claimed = { id: number; user_id: string; title: string; body: string; data: Record<string, unknown>; tokens: string[] };
export type ExpoMessage = { to: string; title: string; body: string; data: Record<string, unknown>; sound: 'default'; priority: 'high' };
export type ExpoTicket = { status: 'ok'; id: string } | { status: 'error'; message?: string; details?: { error?: string } };
export type Outcome = { id: number; error: string | null; deadTokens: string[] };

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
export const EXPO_BATCH = 100;

const TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/;

/** One Expo message per device. Each entry remembers which outbox row it came from. */
export function toMessages(rows: Claimed[]): { message: ExpoMessage; outboxId: number }[] {
  const out: { message: ExpoMessage; outboxId: number }[] = [];
  for (const r of rows) {
    for (const to of new Set(r.tokens)) {
      if (!TOKEN.test(to)) continue;
      out.push({ outboxId: r.id, message: { to, title: r.title, body: r.body, data: r.data ?? {}, sound: 'default', priority: 'high' } });
    }
  }
  return out;
}

export function chunk<T>(items: T[], size = EXPO_BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Turns Expo's tickets back into one result per outbox row. A row counts as sent when
 * at least one device accepted it; a row whose person has no devices is finished with
 * a note so it is not retried. DeviceNotRegistered tokens are reported as dead.
 */
export function outcomes(rows: Claimed[], sent: { message: ExpoMessage; outboxId: number }[], tickets: (ExpoTicket | undefined)[]): Outcome[] {
  const byRow = new Map<number, { ok: boolean; errors: string[]; dead: string[] }>();
  for (const r of rows) byRow.set(r.id, { ok: false, errors: [], dead: [] });
  sent.forEach((s, i) => {
    const t = tickets[i];
    const acc = byRow.get(s.outboxId)!;
    if (t?.status === 'ok') acc.ok = true;
    else {
      const code = t && t.status === 'error' ? t.details?.error ?? t.message ?? 'error' : 'no ticket';
      if (code === 'DeviceNotRegistered') acc.dead.push(s.message.to);
      else acc.errors.push(code);
    }
  });
  return rows.map((r) => {
    const acc = byRow.get(r.id)!;
    const hadDevices = sent.some((s) => s.outboxId === r.id);
    // No devices (or every device gone): nothing to retry, so mark it done.
    const error = acc.ok || !hadDevices || acc.errors.length === 0 ? null : acc.errors.slice(0, 3).join(', ');
    return { id: r.id, error, deadTokens: acc.dead };
  });
}

/** Constant-time compare for the shared secret. */
export function sameSecret(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
