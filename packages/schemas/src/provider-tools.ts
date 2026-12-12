import { z } from 'zod';
import type { HoursBlock } from './booking.js';

// ---------- Booking link ----------
export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/, 'Use 3 to 30 letters, numbers or dashes, starting and ending with a letter or number')
  .refine((s) => !s.includes('--'), 'Use single dashes');

/** A suggested handle from a business name: "Maya's Studio" -> "mayas-studio". */
export function suggestHandle(name: string): string {
  const s = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/g, '');
  return s.length >= 3 ? s : `${s || 'pro'}-studio`;
}

// ---------- Client profiles ----------
export const tagSchema = z.string().trim().min(1, 'A tag cannot be empty').max(24, 'Keep tags under 24 characters');
export const tagsSchema = z.array(tagSchema).max(10, 'Use at most 10 tags');
export const privateNoteSchema = z.string().max(2000, 'Keep the note under 2000 characters');

export type RebookState = 'overdue' | 'due' | 'later' | 'none';
/** Overdue when the date has passed, due within the next 14 days. */
export function rebookState(dueOn: string | null, hasUpcoming: boolean, today = new Date()): RebookState {
  if (!dueOn || hasUpcoming) return 'none';
  const [y, m, d] = dueOn.split('-').map(Number) as [number, number, number];
  const due = new Date(y, m - 1, d).getTime();
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (due < t) return 'overdue';
  if (due <= t + 14 * 86_400_000) return 'due';
  return 'later';
}
export function addWeeksYmd(from: Date, weeks: number): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + weeks * 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------- Products and formulas ----------
export const productCategories = ['color', 'developer', 'lightener', 'treatment', 'styling', 'care', 'lash', 'nail', 'skin', 'other'] as const;
export type ProductCategoryKey = (typeof productCategories)[number];
export const productCategoryLabel: Record<ProductCategoryKey, string> = {
  color: 'Color', developer: 'Developer', lightener: 'Lightener', treatment: 'Treatment', styling: 'Styling',
  care: 'Care', lash: 'Lash', nail: 'Nail', skin: 'Skin', other: 'Other',
};
/** The same words clients use for allergies in their record, so a match is exact. */
export const allergens = ['PPD (hair dye)', 'Latex', 'Fragrance', 'Nickel', 'Ammonia', 'Lanolin', 'Formaldehyde', 'Adhesive (lash glue)'] as const;
export type Allergen = (typeof allergens)[number];

export const productSchema = z.object({
  brand: z.string().trim().min(1, 'Add the brand').max(60, 'Keep the brand under 60 characters'),
  name: z.string().trim().min(1, 'Add the product name').max(80, 'Keep the name under 80 characters'),
  category: z.enum(productCategories),
  contains: z.array(z.enum(allergens)).default([]),
});
export type ProductInput = z.infer<typeof productSchema>;

export const formulaItemSchema = z.object({
  productId: z.string().nullable().optional(),
  label: z.string().trim().min(1, 'Name the product').max(140),
  amount: z.string().trim().max(40, 'Keep the amount short, like 30 g').optional(),
});
export const formulaSchema = z.object({
  items: z.array(formulaItemSchema).min(1, 'Add at least one product').max(20, 'Use at most 20 products'),
  processingMinutes: z.number().int().min(0).max(600, 'At most 10 hours').nullable().optional(),
  notes: z.string().trim().max(1000, 'Keep notes under 1000 characters').optional(),
});
export type FormulaInput = z.infer<typeof formulaSchema>;

/**
 * Warnings for a formula, only from allergies the client has shared. Products the
 * provider typed freely (no catalog entry) can't be checked, so they are listed as
 * unchecked rather than silently passing.
 */
export function formulaWarnings(
  items: { label: string; contains?: readonly string[] | null }[],
  sharedAllergies: readonly string[] | null,
): { label: string; allergen: string }[] {
  if (!sharedAllergies?.length) return [];
  const out: { label: string; allergen: string }[] = [];
  for (const it of items) for (const a of it.contains ?? []) if (sharedAllergies.includes(a)) out.push({ label: it.label, allergen: a });
  return out;
}

// ---------- Dashboard ----------
export type StatAppt = { clientKey: string; startsAt: string; endsAt: string; status: string; priceCents?: number | null };
const counted = (s: string) => s === 'pending' || s === 'confirmed' || s === 'completed' || s === 'no_show';

/** Minutes of weekly hours between from (inclusive) and to (exclusive), device local time. */
export function openMinutes(hours: HoursBlock[], from: Date, to: Date): number {
  let total = 0;
  for (let d = new Date(from.getFullYear(), from.getMonth(), from.getDate()); d < to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    for (const b of hours.filter((h) => h.weekday === d.getDay())) {
      const [sh, sm] = b.start.split(':').map(Number) as [number, number];
      const [eh, em] = b.end.split(':').map(Number) as [number, number];
      total += eh * 60 + em - (sh * 60 + sm);
    }
  }
  return total;
}

export type DashboardStats = {
  bookings: number;
  completed: number;
  noShows: number;
  cancelled: number;
  newClients: number;
  returningClients: number;
  bookedMinutes: number;
  openMinutes: number;
  chairUse: number | null;
  rebookRate: number | null;
  noShowRate: number | null;
};

/**
 * `knownFirstSeen` (first visit per client from the server) keeps "new client"
 * right when `appts` only holds recent history.
 */
export function dashboardStats(appts: StatAppt[], hours: HoursBlock[], from: Date, to: Date, knownFirstSeen?: Map<string, number>): DashboardStats {
  const inRange = (a: StatAppt) => { const t = new Date(a.startsAt).getTime(); return t >= from.getTime() && t < to.getTime(); };
  const range = appts.filter(inRange);
  const live = range.filter((a) => counted(a.status));
  const firstSeen = new Map<string, number>();
  for (const a of appts.filter((x) => counted(x.status))) {
    const t = new Date(a.startsAt).getTime();
    if (!firstSeen.has(a.clientKey) || t < firstSeen.get(a.clientKey)!) firstSeen.set(a.clientKey, t);
  }
  for (const [k, t] of knownFirstSeen ?? []) if (!firstSeen.has(k) || t < firstSeen.get(k)!) firstSeen.set(k, t);
  const clients = new Set(live.map((a) => a.clientKey));
  let fresh = 0;
  for (const c of clients) if ((firstSeen.get(c) ?? 0) >= from.getTime()) fresh++;
  const completed = range.filter((a) => a.status === 'completed');
  const noShows = range.filter((a) => a.status === 'no_show').length;
  const rebooked = completed.filter((a) => appts.some((b) => b.clientKey === a.clientKey && counted(b.status) && b.status !== 'no_show' && new Date(b.startsAt).getTime() > new Date(a.startsAt).getTime())).length;
  const bookedMinutes = live.reduce((n, a) => n + Math.round((new Date(a.endsAt).getTime() - new Date(a.startsAt).getTime()) / 60_000), 0);
  const open = openMinutes(hours, from, to);
  return {
    bookings: live.length,
    completed: completed.length,
    noShows,
    cancelled: range.filter((a) => a.status === 'cancelled' || a.status === 'declined').length,
    newClients: fresh,
    returningClients: clients.size - fresh,
    bookedMinutes,
    openMinutes: open,
    chairUse: open ? Math.min(1, bookedMinutes / open) : null,
    rebookRate: completed.length ? rebooked / completed.length : null,
    noShowRate: completed.length + noShows ? noShows / (completed.length + noShows) : null,
  };
}

// ---------- Revenue (estimated) ----------
export const revenueKinds = ['tip', 'cash', 'product', 'other'] as const;
export type RevenueKindKey = (typeof revenueKinds)[number];
export const revenueKindLabel: Record<RevenueKindKey, string> = { tip: 'Tip', cash: 'Cash payment', product: 'Product sale', other: 'Other' };
export const revenueEntrySchema = z.object({
  kind: z.enum(revenueKinds),
  amountCents: z.number({ message: 'Enter an amount' }).int().min(1, 'Enter an amount above $0').max(10_000_000),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date'),
  note: z.string().trim().max(200).optional(),
});
export type RevenueEntryInput = z.infer<typeof revenueEntrySchema>;
export type RevenueEntry = { kind: RevenueKindKey; amountCents: number; occurredOn: string };
export type RevenueBucket = { start: Date; label: string; services: number; tips: number; other: number; total: number; visits: number; unpriced: number };

const startOfWeek = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)); // Monday
const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const ymdToDate = (s: string) => { const [y, m, d] = s.split('-').map(Number) as [number, number, number]; return new Date(y, m - 1, d); };

/**
 * Estimated earnings per week or month: listed prices of completed visits plus the
 * tips and cash the provider entered. Visits with no listed price are counted
 * separately so the total is never silently low.
 */
export function revenueBuckets(appts: StatAppt[], entries: RevenueEntry[], bucket: 'week' | 'month', count: number, now = new Date()): RevenueBucket[] {
  const step = (d: Date, n: number) => (bucket === 'week' ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n) : new Date(d.getFullYear(), d.getMonth() + n, 1));
  const first = step(bucket === 'week' ? startOfWeek(now) : startOfMonth(now), -(count - 1));
  const out: RevenueBucket[] = [];
  for (let i = 0; i < count; i++) {
    const start = step(first, i);
    const label = bucket === 'week'
      ? start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      : start.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    out.push({ start, label, services: 0, tips: 0, other: 0, total: 0, visits: 0, unpriced: 0 });
  }
  const find = (t: Date) => {
    for (let i = out.length - 1; i >= 0; i--) if (t >= out[i]!.start) return t < step(out[i]!.start, 1) ? out[i] : undefined;
    return undefined;
  };
  for (const a of appts) {
    if (a.status !== 'completed') continue;
    const b = find(new Date(a.startsAt));
    if (!b) continue;
    b.visits++;
    if (a.priceCents == null) b.unpriced++;
    else b.services += a.priceCents;
  }
  for (const e of entries) {
    const b = find(ymdToDate(e.occurredOn));
    if (!b) continue;
    if (e.kind === 'tip') b.tips += e.amountCents;
    else b.other += e.amountCents;
  }
  for (const b of out) b.total = b.services + b.tips + b.other;
  return out;
}

export const pct = (x: number | null) => (x == null ? '–' : `${Math.round(x * 100)}%`);
