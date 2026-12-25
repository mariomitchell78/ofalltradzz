import { z } from 'zod';

/** Phase 5: plans, trials, referrals, survey and analytics helpers shared by app and admin. */

export const paidPlans = ['pro', 'studio'] as const;
export type PaidPlanKey = (typeof paidPlans)[number];

/** Whole days left until `endsAt`, never negative. Partial days round up. */
export function daysLeft(endsAt: string | Date | null | undefined, now: Date = new Date()): number {
  if (!endsAt) return 0;
  const ms = new Date(endsAt).getTime() - now.getTime();
  return ms > 0 ? Math.ceil(ms / 86_400_000) : 0;
}

/** Referral codes are 6 to 10 letters and digits, without look-alikes (0, O, 1, I). */
export const referralCodeSchema = z
  .string()
  .transform((s) => s.replace(/[\s-]/g, '').toUpperCase())
  .pipe(z.string().regex(/^[A-HJ-NP-Z2-9]{6,10}$/, 'Codes are 6 to 10 letters and numbers'));

export const surveyAnswersSchema = z.object({
  useful: z.number().int().min(1, 'Pick a number').max(5),
  would_miss: z.enum(['very', 'somewhat', 'not']),
  would_pay: z.enum(['yes', 'maybe', 'no']),
  comment: z.string().trim().max(500, 'Keep it under 500 characters').optional().transform((s) => (s ? s : undefined)),
});
export type SurveyAnswers = z.infer<typeof surveyAnswersSchema>;

export const analyticsEvents = ['app_open', 'screen_view', 'booking_started', 'booking_requested', 'record_shared', 'rebook_sent', 'booking_link_shared', 'trial_started', 'referral_shared', 'survey_done', 'push_enabled'] as const;
export type AnalyticsEvent = (typeof analyticsEvents)[number];
const PROP_KEYS = ['screen', 'role', 'source', 'plan'] as const;
export type EventProps = Partial<Record<(typeof PROP_KEYS)[number], string>>;

/**
 * Keeps only the props the server accepts: known keys, short slug values. Route
 * params are dropped so ids and names never reach analytics.
 */
export function cleanEventProps(p: EventProps | undefined): EventProps {
  const out: EventProps = {};
  for (const k of PROP_KEYS) {
    const v = p?.[k];
    // Anything that looks like an email or has digits runs (ids, phone numbers) is dropped.
    if (typeof v !== 'string' || v.includes('@') || /\d{4,}/.test(v)) continue;
    const slug = v.toLowerCase().split('?')[0]!.replace(/[^a-z0-9_/[\]-]/g, '').slice(0, 40);
    if (slug) out[k] = slug;
  }
  return out;
}

export const notificationKinds = ['booking', 'messages', 'waitlist', 'rebook'] as const;
export type NotificationKind = (typeof notificationKinds)[number];
export const notificationLabels: Record<NotificationKind, { title: string; detail: string }> = {
  booking: { title: 'Bookings', detail: 'Requests, changes, cancellations and visit reminders' },
  messages: { title: 'Messages', detail: 'Who wrote to you. Never what they wrote.' },
  waitlist: { title: 'Waitlist openings', detail: 'When a time opens in your waitlist dates' },
  rebook: { title: 'Rebook reminders', detail: 'For providers: clients due back this week' },
};

/** Pilot gate check from admin_pilot_metrics(). */
export function pilotGate(m: { live_providers: number; gate_live_providers: number; record_rate: number | null; gate_record_rate: number }) {
  return {
    providers: m.live_providers >= m.gate_live_providers,
    records: m.record_rate != null && m.record_rate >= m.gate_record_rate,
    get passed() { return this.providers && this.records; },
  };
}
