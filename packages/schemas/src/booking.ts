import { z } from 'zod';
import { recordSectionKeys } from './record.js';
import { zonedTime } from './timezone.js';

const categories = recordSectionKeys.filter((k) => k !== 'sensitivities') as Exclude<(typeof recordSectionKeys)[number], 'sensitivities'>[];

/** Service form. Prices are shown only; the pilot takes no payments. */
export const serviceSchema = z.object({
  name: z.string().trim().min(1, 'Give the service a name').max(80, 'Keep the name under 80 characters'),
  description: z.string().trim().max(500, 'Keep the description under 500 characters').optional(),
  category: z.enum(categories as [typeof categories[number], ...typeof categories]).nullable().optional(),
  durationMinutes: z.number({ message: 'Enter how long it takes, in minutes' }).int().min(5, 'At least 5 minutes').max(600, 'At most 10 hours'),
  bufferMinutes: z.number().int().min(0).max(120, 'Buffer can be at most 2 hours').default(0),
  priceCents: z.number().int().min(0).max(10_000_000).nullable().optional(),
  priceFrom: z.boolean().default(false),
  /** Top of a price range ("$85 to $200"). */
  priceMaxCents: z.number().int().min(0).max(10_000_000).nullable().optional(),
  /** The time is a minimum ("2 hr+"); bookings still block the listed length. */
  durationVaries: z.boolean().default(false),
}).refine((s) => s.priceMaxCents == null || (s.priceCents != null && s.priceMaxCents > s.priceCents), {
  message: 'The top of the range must be more than the starting price', path: ['priceMaxCents'],
});
export type ServiceInput = z.infer<typeof serviceSchema>;

export const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export type HoursBlock = { weekday: number; start: string; end: string };
const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
export const hoursSchema = z
  .array(z.object({ weekday: z.number().int().min(0).max(6), start: z.string().regex(hhmm, 'Use HH:MM'), end: z.string().regex(hhmm, 'Use HH:MM') }))
  .max(50)
  .superRefine((blocks, ctx) => {
    blocks.forEach((b, i) => {
      if (b.start >= b.end) ctx.addIssue({ code: 'custom', path: [i, 'end'], message: `On ${weekdays[b.weekday]}, the end time must be after the start time` });
    });
    for (let d = 0; d < 7; d++) {
      const day = blocks.filter((b) => b.weekday === d).sort((a, b) => a.start.localeCompare(b.start));
      for (let i = 1; i < day.length; i++) if (day[i]!.start < day[i - 1]!.end) ctx.addIssue({ code: 'custom', path: [], message: `Two blocks overlap on ${weekdays[d]}` });
    }
  });

export function formatPrice(cents: number | null | undefined, from = false): string {
  if (cents == null) return 'Price on request';
  const v = cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
  return from ? `From ${v}` : v;
}

const money = (cents: number) => (cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`);

/** Service price as clients see it: "$85", "From $85", "$85 to $200" or "Price on request". */
export function formatServicePrice(s: { priceCents: number | null; priceFrom: boolean; priceMaxCents?: number | null }): string {
  if (s.priceCents != null && s.priceMaxCents != null && s.priceMaxCents > s.priceCents) return `${money(s.priceCents)} to ${money(s.priceMaxCents)}`;
  return formatPrice(s.priceCents, s.priceFrom);
}

/** Service time as clients see it: "1 hr 30 min", or "2 hr+" when it can run longer. */
export function formatServiceTime(s: { durationMinutes: number; durationVaries?: boolean }): string {
  return `${formatDuration(s.durationMinutes)}${s.durationVaries ? '+' : ''}`;
}

export function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h && m ? `${h} hr ${m} min` : h ? `${h} hr` : `${m} min`;
}

/** "$85" or "8500" style input to cents; empty means no price. */
export function parsePrice(input: string): number | null | undefined {
  const s = input.trim().replace(/^\$/, '');
  if (!s) return null;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return undefined;
  return Math.round(Number(s) * 100);
}

export type Busy = { start: Date; end: Date };

/**
 * Open start times, every 15 minutes, inside weekly hours in the business time zone,
 * skipping busy ranges (which already include buffers), the minimum notice and
 * anything past the booking window. Mirrors public.bookable_slots for demo mode.
 */
export function generateSlots(o: {
  hours: HoursBlock[];
  durationMinutes: number;
  bufferMinutes: number;
  busy: Busy[];
  /** First calendar day to look at, in the business time zone (see dayInZone). */
  from: Date;
  days: number;
  timeZone: string;
  minNoticeMinutes: number;
  windowDays: number;
  now?: Date;
}): { start: Date; end: Date }[] {
  const now = o.now ?? new Date();
  const earliest = now.getTime() + o.minNoticeMinutes * 60_000;
  const latest = now.getTime() + o.windowDays * 86_400_000;
  const out: { start: Date; end: Date }[] = [];
  for (let i = 0; i < Math.min(Math.max(o.days, 1), 31); i++) {
    const d = new Date(o.from.getFullYear(), o.from.getMonth(), o.from.getDate() + i);
    for (const b of o.hours.filter((h) => h.weekday === d.getDay())) {
      const [sh, sm] = b.start.split(':').map(Number) as [number, number];
      const [eh, em] = b.end.split(':').map(Number) as [number, number];
      const wEnd = zonedTime(d, eh * 60 + em, o.timeZone).getTime();
      const step = 15 * 60_000;
      for (let t = zonedTime(d, sh * 60 + sm, o.timeZone).getTime(); t + o.durationMinutes * 60_000 <= wEnd; t += step) {
        const end = t + o.durationMinutes * 60_000;
        const block = end + o.bufferMinutes * 60_000;
        if (t < earliest || t > latest) continue;
        if (o.busy.some((x) => x.start.getTime() < block && t < x.end.getTime())) continue;
        out.push({ start: new Date(t), end: new Date(end) });
      }
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}
