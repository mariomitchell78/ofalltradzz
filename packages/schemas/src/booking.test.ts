import { describe, expect, it } from 'vitest';
import { deviceTimeZone, formatDuration, formatPrice, formatServicePrice, formatServiceTime, generateSlots, hoursSchema, parsePrice, serviceSchema } from './index.js';

describe('booking helpers', () => {
  const now = new Date(2026, 11, 14, 8, 0); // Monday 08:00 local
  const hours = [{ weekday: 1, start: '10:00', end: '13:00' }];

  it('generates 15-minute starts that fit inside the hours', () => {
    const s = generateSlots({ hours, timeZone: deviceTimeZone(), durationMinutes: 60, bufferMinutes: 15, busy: [], from: now, days: 1, minNoticeMinutes: 0, windowDays: 30, now });
    expect(s).toHaveLength(9);
    expect(s[0]!.start.getHours()).toBe(10);
    expect(s.at(-1)!.start.getHours()).toBe(12);
  });

  it('skips busy times including the new service buffer, and respects notice and window', () => {
    const busy = [{ start: new Date(2026, 11, 14, 10, 0), end: new Date(2026, 11, 14, 11, 15) }];
    const s = generateSlots({ hours, timeZone: deviceTimeZone(), durationMinutes: 60, bufferMinutes: 15, busy, from: now, days: 1, minNoticeMinutes: 0, windowDays: 30, now });
    expect(s.map((x) => `${x.start.getHours()}:${x.start.getMinutes()}`)).toEqual(['11:15', '11:30', '11:45', '12:0']);
    expect(generateSlots({ hours, timeZone: deviceTimeZone(), durationMinutes: 60, bufferMinutes: 0, busy: [], from: now, days: 1, minNoticeMinutes: 180, windowDays: 30, now })).toHaveLength(5);
    expect(generateSlots({ hours, timeZone: deviceTimeZone(), durationMinutes: 60, bufferMinutes: 0, busy: [], from: new Date(2027, 0, 25), days: 1, minNoticeMinutes: 0, windowDays: 7, now })).toHaveLength(0);
  });

  it('validates hours and services with friendly messages', () => {
    expect(hoursSchema.safeParse(hours).success).toBe(true);
    const bad = hoursSchema.safeParse([{ weekday: 1, start: '12:00', end: '11:00' }]);
    expect(bad.success).toBe(false);
    expect(bad.error!.issues[0]!.message).toMatch(/Monday/);
    expect(hoursSchema.safeParse([{ weekday: 2, start: '09:00', end: '12:00' }, { weekday: 2, start: '11:00', end: '14:00' }]).success).toBe(false);
    expect(serviceSchema.safeParse({ name: 'Silk press', durationMinutes: 60 }).success).toBe(true);
    expect(serviceSchema.safeParse({ name: '', durationMinutes: 2 }).success).toBe(false);
  });

  it('formats and parses prices and durations', () => {
    expect(formatPrice(8500)).toBe('$85');
    expect(formatPrice(8550, true)).toBe('From $85.50');
    expect(formatPrice(null)).toBe('Price on request');
    expect(formatServicePrice({ priceCents: 8500, priceFrom: false, priceMaxCents: 20000 })).toBe('$85 to $200');
    expect(formatServicePrice({ priceCents: 8500, priceFrom: true, priceMaxCents: null })).toBe('From $85');
    expect(formatServiceTime({ durationMinutes: 120, durationVaries: true })).toBe('2 hr+');
    expect(serviceSchema.safeParse({ name: 'Retwist', durationMinutes: 60, priceCents: 9000, priceMaxCents: 8000 }).success).toBe(false);
    expect(parsePrice('$85')).toBe(8500);
    expect(parsePrice('')).toBe(null);
    expect(parsePrice('abc')).toBe(undefined);
    expect(formatDuration(90)).toBe('1 hr 30 min');
    expect(formatDuration(45)).toBe('45 min');
  });
});
