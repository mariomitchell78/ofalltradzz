import { afterEach, describe, expect, it } from 'vitest';
import { clocksDiffer, dayInZone, generateSlots, timeZoneAbbr, timeZoneLabel, visitReminderTimes, zonedTime } from './index.js';

const LA = 'America/Los_Angeles', NY = 'America/New_York';
const own = process.env.TZ;
/** Runs a check as if the phone were in each of these places. */
const phones = ['America/Los_Angeles', 'America/New_York', 'Asia/Tokyo', 'Pacific/Honolulu', 'Europe/London'];
const onEveryPhone = (fn: () => void) => { for (const tz of phones) { process.env.TZ = tz; fn(); } };
afterEach(() => { if (own === undefined) delete process.env.TZ; else process.env.TZ = own; });

const slots = (from: Date, timeZone: string, hours = { start: '09:00', end: '11:00' }) =>
  generateSlots({ hours: Array.from({ length: 7 }, (_, weekday) => ({ weekday, ...hours })), timeZone, durationMinutes: 60, bufferMinutes: 0, busy: [], from, days: 1, minNoticeMinutes: 0, windowDays: 365, now: new Date('2027-01-01T00:00:00Z') })
    .map((s) => s.start.toISOString());

describe('business time zone', () => {
  it('finds the business day, whatever the phone is set to', () => onEveryPhone(() => {
    const d = dayInZone('2027-01-12T05:30:00Z', LA); // 9:30 PM on the 11th in Los Angeles
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2027, 0, 11]);
  }));

  it('9:00 at the business is the same instant on every phone', () => onEveryPhone(() => {
    expect(zonedTime(new Date(2027, 0, 12), 9 * 60, LA).toISOString()).toBe('2027-01-12T17:00:00.000Z');
    expect(slots(new Date(2027, 0, 12), LA)[0]).toBe('2027-01-12T17:00:00.000Z');
    expect(slots(new Date(2027, 0, 12), NY)[0]).toBe('2027-01-12T14:00:00.000Z');
  }));

  it('keeps 9:00 at 9:00 across both daylight-saving changes', () => onEveryPhone(() => {
    expect(slots(new Date(2027, 2, 13), LA)[0]).toBe('2027-03-13T17:00:00.000Z');
    expect(slots(new Date(2027, 2, 14), LA)[0]).toBe('2027-03-14T16:00:00.000Z');
    expect(slots(new Date(2027, 10, 6), LA)[0]).toBe('2027-11-06T16:00:00.000Z');
    expect(slots(new Date(2027, 10, 7), LA)[0]).toBe('2027-11-07T17:00:00.000Z');
  }));

  it('never offers a skipped hour, and offers no time twice on a repeated one', () => onEveryPhone(() => {
    const spring = slots(new Date(2027, 2, 14), LA, { start: '01:00', end: '04:00' });
    expect(spring).toEqual(['2027-03-14T09:00:00.000Z', '2027-03-14T09:15:00.000Z', '2027-03-14T09:30:00.000Z', '2027-03-14T09:45:00.000Z', '2027-03-14T10:00:00.000Z']);
    const autumn = slots(new Date(2027, 10, 7), LA, { start: '00:00', end: '04:00' });
    expect(new Set(autumn).size).toBe(autumn.length);
  }));

  it('matches PostgreSQL for skipped and repeated times', () => onEveryPhone(() => {
    // select ('2027-03-14 02:30'::timestamp at time zone 'America/Los_Angeles') and the 7 November 01:30 one
    expect(zonedTime(new Date(2027, 2, 14), 150, LA).toISOString()).toBe('2027-03-14T10:30:00.000Z');
    expect(zonedTime(new Date(2027, 10, 7), 90, LA).toISOString()).toBe('2027-11-07T09:30:00.000Z');
  }));

  it('reminds on the business clock, also the evening before a clock change', () => onEveryPhone(() => {
    const at = (iso: string, now = '2027-01-01T00:00:00Z') => visitReminderTimes(new Date(iso), LA, new Date(now)).map((x) => `${x.kind} ${x.at.toISOString()}`);
    expect(at('2027-01-12T17:00:00Z')).toEqual(['evening 2027-01-12T02:00:00.000Z', 'soon 2027-01-12T15:00:00.000Z']);
    expect(at('2027-03-14T16:00:00Z')).toEqual(['evening 2027-03-14T02:00:00.000Z', 'soon 2027-03-14T14:00:00.000Z']);
    expect(at('2027-01-12T17:00:00Z', '2027-01-12T03:00:00Z')).toEqual(['soon 2027-01-12T15:00:00.000Z']);
    expect(at('2027-01-12T17:00:00Z', '2027-01-12T16:00:00Z')).toEqual([]);
  }));

  it('says when the viewer’s clock differs, and names the zone', () => {
    expect(clocksDiffer('2027-01-12T17:00:00Z', LA, NY)).toBe(true);
    expect(clocksDiffer('2027-01-12T17:00:00Z', LA, 'America/Tijuana')).toBe(false);
    expect(clocksDiffer('2027-07-12T17:00:00Z', LA, 'America/Phoenix')).toBe(false);
    expect(clocksDiffer('2027-01-12T17:00:00Z', LA, 'America/Phoenix')).toBe(true);
    expect(timeZoneAbbr('2027-01-12T17:00:00Z', LA)).toBe('PST');
    expect(timeZoneAbbr('2027-07-12T17:00:00Z', LA)).toBe('PDT');
    expect(timeZoneLabel(LA)).toBe('Pacific');
    expect(timeZoneLabel('America/Boise')).toBe('Boise');
  });
});
