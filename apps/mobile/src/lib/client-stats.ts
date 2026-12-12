import type { Appointment, ClientStats } from './booking';

/**
 * Lifetime visit totals for one client on the provider's list. Appointments can
 * carry the list entry id or, for older bookings, only the client's account id,
 * so both keys are added up. Falls back to the loaded appointments while the
 * server totals are loading.
 */
export function lifetime(
  stats: Record<string, ClientStats> | undefined,
  c: { id: string; clientId: string | null },
  loaded: Appointment[],
): { visits: number; noShows: number; lastCompletedAt: string | null } {
  const completed = loaded.filter((a) => a.status === 'completed');
  const local = { visits: completed.length, noShows: loaded.filter((a) => a.status === 'no_show').length, lastCompletedAt: completed.at(-1)?.startsAt ?? null };
  if (!stats) return local;
  const parts = [stats[c.id], c.clientId ? stats[c.clientId] : undefined].filter((x): x is ClientStats => !!x);
  if (!parts.length) return local;
  const last = parts.map((p) => p.lastCompletedAt).filter((x): x is string => !!x).sort().at(-1) ?? null;
  return {
    visits: Math.max(local.visits, parts.reduce((n, p) => n + p.visits, 0)),
    noShows: Math.max(local.noShows, parts.reduce((n, p) => n + p.noShows, 0)),
    lastCompletedAt: [last, local.lastCompletedAt].filter((x): x is string => !!x).sort().at(-1) ?? null,
  };
}
