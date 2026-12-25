/**
 * Business time zones. A provider's hours, days and visit times belong to the place they work,
 * not to the phone they (or a client) happen to hold. These helpers turn an instant into the
 * wall clock of a time zone and back, including across daylight-saving changes.
 */
export const usTimeZones = [
  { id: 'America/New_York', label: 'Eastern' },
  { id: 'America/Chicago', label: 'Central' },
  { id: 'America/Denver', label: 'Mountain' },
  { id: 'America/Phoenix', label: 'Arizona' },
  { id: 'America/Los_Angeles', label: 'Pacific' },
  { id: 'America/Anchorage', label: 'Alaska' },
  { id: 'Pacific/Honolulu', label: 'Hawaii' },
] as const;

/** "Pacific", or "Europe/Paris" as "Paris". */
export const timeZoneLabel = (id: string) => usTimeZones.find((z) => z.id === id)?.label ?? id.split('/').at(-1)!.replace(/_/g, ' ');

export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Los_Angeles';

const formats = new Map<string, Intl.DateTimeFormat>();
function format(timeZone: string) {
  let f = formats.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    formats.set(timeZone, f);
  }
  return f;
}

/** The wall clock of a time zone at an instant, as milliseconds of a UTC clock showing the same digits. */
function wallClock(at: Date, timeZone: string): number {
  const [month, day, year, hour, minute, second] = format(timeZone).format(at).match(/\d+/g)!.map(Number) as [number, number, number, number, number, number];
  return Date.UTC(year, month - 1, day, hour % 24, minute, second);
}

/** A calendar day in a time zone, held as local midnight on this device so day pickers can use it. */
export function dayInZone(at: Date | string, timeZone: string): Date {
  const w = new Date(wallClock(new Date(at), timeZone));
  return new Date(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate());
}

/**
 * The instant when a calendar day (as dayInZone returns it) shows `minutes` past midnight in a
 * time zone. A time that a spring change skips moves forward by the change, and one that an
 * autumn change repeats is the second, both as PostgreSQL's `at time zone` does.
 */
export function zonedTime(day: Date, minutes: number, timeZone: string): Date {
  const wall = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
  const offset = (t: number) => wallClock(new Date(t), timeZone) - t;
  // Offsets a day either side cover both sides of any change near this time.
  const before = offset(wall - 86_400_000), after = offset(wall + 86_400_000);
  const late = wall - after;
  if (offset(late) === after) return new Date(late);
  return new Date(wall - before);
}

/** True when two time zones show a different clock at this instant. */
export const clocksDiffer = (at: Date | string, a: string, b: string) => wallClock(new Date(at), a) !== wallClock(new Date(at), b);

/** "PST" or "GMT+1". */
export function timeZoneAbbr(at: Date | string, timeZone: string): string {
  return new Date(at).toLocaleTimeString('en-US', { timeZone, timeZoneName: 'short' }).split(' ').at(-1)!;
}

/**
 * When to remind someone about a visit: 6 PM the evening before, and two hours before. Both follow
 * the business clock, because that is the time the reminder names. Moments already past are left out.
 */
export function visitReminderTimes(startsAt: Date, timeZone: string, now = new Date()): { kind: 'evening' | 'soon'; at: Date }[] {
  const day = dayInZone(startsAt, timeZone);
  const eve = zonedTime(new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1), 18 * 60, timeZone);
  return [{ kind: 'evening' as const, at: eve }, { kind: 'soon' as const, at: new Date(startsAt.getTime() - 2 * 3_600_000) }].filter((x) => x.at > now);
}
