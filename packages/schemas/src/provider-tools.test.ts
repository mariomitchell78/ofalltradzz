import { describe, expect, it } from 'vitest';
import { dashboardStats, formulaWarnings, handleSchema, openMinutes, rebookState, revenueBuckets, suggestHandle, tagsSchema } from './index.js';

describe('provider tools', () => {
  it('validates and suggests booking-link handles', () => {
    expect(handleSchema.safeParse('Maya-Studio').success).toBe(true);
    expect(handleSchema.parse(' Maya-Studio ')).toBe('maya-studio');
    for (const bad of ['ab', '-maya', 'maya-', 'ma--ya', 'maya studio', 'x'.repeat(31)]) expect(handleSchema.safeParse(bad).success).toBe(false);
    expect(suggestHandle("Maya's Café & Studio")).toBe('maya-s-cafe-studio');
    expect(suggestHandle('Jo')).toBe('jo-studio');
    expect(handleSchema.safeParse(suggestHandle('A very long business name that keeps going and going')).success).toBe(true);
  });

  it('limits tags', () => {
    expect(tagsSchema.safeParse(['VIP', 'Curly']).success).toBe(true);
    expect(tagsSchema.safeParse([' ']).success).toBe(false);
    expect(tagsSchema.safeParse(Array.from({ length: 11 }, (_, i) => `t${i}`)).success).toBe(false);
  });

  it('works out when a client is due to rebook', () => {
    const today = new Date(2026, 11, 14);
    expect(rebookState('2026-12-01', false, today)).toBe('overdue');
    expect(rebookState('2026-12-20', false, today)).toBe('due');
    expect(rebookState('2027-02-01', false, today)).toBe('later');
    expect(rebookState('2026-12-01', true, today)).toBe('none');
    expect(rebookState(null, false, today)).toBe('none');
  });

  it('warns only about allergies the client shared', () => {
    const items = [{ label: 'Gloss 7N', contains: ['PPD (hair dye)', 'Ammonia'] }, { label: 'Free text' }];
    expect(formulaWarnings(items, ['Ammonia'])).toEqual([{ label: 'Gloss 7N', allergen: 'Ammonia' }]);
    expect(formulaWarnings(items, null)).toEqual([]);
    expect(formulaWarnings(items, ['Latex'])).toEqual([]);
  });

  it('computes dashboard numbers', () => {
    const hours = [{ weekday: 1, start: '09:00', end: '17:00' }];
    const from = new Date(2026, 11, 14); // Monday
    const to = new Date(2026, 11, 21);
    expect(openMinutes(hours, from, to)).toBe(480);
    const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
    const appts = [
      { clientKey: 'a', startsAt: at(1, 10), endsAt: at(1, 11), status: 'completed' }, // a seen before
      { clientKey: 'a', startsAt: at(14, 10), endsAt: at(14, 12), status: 'completed' },
      { clientKey: 'a', startsAt: at(28, 10), endsAt: at(28, 12), status: 'confirmed' }, // a rebooked
      { clientKey: 'b', startsAt: at(14, 13), endsAt: at(14, 14), status: 'completed' },
      { clientKey: 'c', startsAt: at(14, 15), endsAt: at(14, 16), status: 'no_show' },
      { clientKey: 'd', startsAt: at(15, 9), endsAt: at(15, 10), status: 'cancelled' },
    ];
    const s = dashboardStats(appts, hours, from, to);
    expect(s).toMatchObject({ bookings: 3, completed: 2, noShows: 1, cancelled: 1, newClients: 2, returningClients: 1, bookedMinutes: 240, openMinutes: 480 });
    expect(s.chairUse).toBe(0.5);
    expect(s.rebookRate).toBe(0.5);
    expect(s.noShowRate).toBeCloseTo(1 / 3);
    expect(dashboardStats([], [], from, to)).toMatchObject({ chairUse: null, rebookRate: null, noShowRate: null });
    // b's first visit is older than the loaded list: the server's first-seen date makes b returning.
    const known = new Map([['b', new Date(2024, 0, 5).getTime()]]);
    expect(dashboardStats(appts, hours, from, to, known)).toMatchObject({ newClients: 1, returningClients: 2 });
  });

  it('estimates revenue by week, counting unpriced visits separately', () => {
    const now = new Date(2026, 11, 16); // Wednesday
    const at = (d: number) => new Date(2026, 11, d, 10).toISOString();
    const appts = [
      { clientKey: 'a', startsAt: at(14), endsAt: at(14), status: 'completed', priceCents: 8500 },
      { clientKey: 'b', startsAt: at(15), endsAt: at(15), status: 'completed', priceCents: null },
      { clientKey: 'c', startsAt: at(15), endsAt: at(15), status: 'no_show', priceCents: 5000 },
      { clientKey: 'd', startsAt: at(8), endsAt: at(8), status: 'completed', priceCents: 4000 },
    ];
    const entries = [{ kind: 'tip' as const, amountCents: 1500, occurredOn: '2026-12-14' }, { kind: 'product' as const, amountCents: 2000, occurredOn: '2026-12-09' }];
    const b = revenueBuckets(appts, entries, 'week', 2, now);
    expect(b.map((x) => x.start.getDate())).toEqual([7, 14]);
    expect(b[1]).toMatchObject({ services: 8500, tips: 1500, other: 0, total: 10000, visits: 2, unpriced: 1 });
    expect(b[0]).toMatchObject({ services: 4000, other: 2000, total: 6000 });
    const m = revenueBuckets(appts, entries, 'month', 1, now);
    expect(m[0]!.total).toBe(16000);
  });
});
