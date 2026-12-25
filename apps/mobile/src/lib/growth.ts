import { cleanEventProps, type AnalyticsEvent, type EventProps, type NotificationKind, type PaidPlanKey, type SurveyAnswers } from '@ofalltradzz/schemas';
import { isDemo } from './backend';
import { readDemo, updateDemo, type DemoData } from './demo-db';
import { supabase } from './supabase';

/**
 * Phase 5: plans and free trials, notification settings, referrals, the client value
 * survey, analytics opt-out and suspension status. No billing: nothing here charges.
 */
export type Plan = 'free' | PaidPlanKey;
export type MyPlan = { plan: Plan; trialUsed: boolean; endsAt: string | null; source: 'trial' | 'admin' | 'referral' | null; pilotAllFree: boolean };
export type NotificationPrefs = Record<NotificationKind, boolean>;
export type Referrals = { code: string | null; joined: number; rewarded: number; capped: number; daysEarned: number; usedCode: string | null; rewardDays: number; cap: number };
export type Suspension = { reason: string; suspendedAt: string } | null;

export type GrowthApi = {
  myPlan(userId: string): Promise<MyPlan>;
  startTrial(userId: string, plan: PaidPlanKey): Promise<void>;
  prefs(userId: string): Promise<NotificationPrefs>;
  savePrefs(userId: string, prefs: NotificationPrefs): Promise<void>;
  registerPushToken(userId: string, token: string, platform: 'ios' | 'android'): Promise<void>;
  removePushToken(token: string): Promise<void>;
  referralCode(userId: string): Promise<string>;
  referrals(userId: string): Promise<Referrals>;
  redeemReferral(userId: string, code: string): Promise<void>;
  survey(userId: string): Promise<SurveyAnswers | null>;
  submitSurvey(userId: string, a: SurveyAnswers): Promise<void>;
  analyticsOptOut(userId: string): Promise<boolean>;
  setAnalyticsOptOut(userId: string, optOut: boolean): Promise<void>;
  track(userId: string, name: AnalyticsEvent, props?: EventProps): Promise<void>;
  suspension(userId: string): Promise<Suspension>;
};

export const DEFAULT_PREFS: NotificationPrefs = { booking: true, messages: true, waitlist: true, rebook: true };

export function growthErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (m.includes('trial_used')) return 'You have already had your free trial.';
  if (m.includes('invalid_code')) return 'That code wasn’t found. Check it and try again.';
  if (m.includes('self_referral')) return 'You can’t use your own code.';
  if (m.includes('already_referred')) return 'A referral code is already on your account.';
  if (m.includes('too_late')) return 'Referral codes work in your first 30 days.';
  if (m.includes('only providers')) return 'This is for provider accounts.';
  if (m.includes('suspended')) return 'Your account is suspended. Contact support.';
  return `Something went wrong. Please try again. (${m})`;
}

const check = <T,>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

const supabaseGrowth: GrowthApi = {
  async myPlan() {
    const r = (check(await supabase.rpc('my_plan')) ?? [])[0];
    return { plan: r?.plan ?? 'free', trialUsed: !!r?.trial_used, endsAt: r?.ends_at ?? null, source: r?.source ?? null, pilotAllFree: r?.pilot_all_free ?? true };
  },
  async startTrial(_u, plan) {
    check(await supabase.rpc('start_trial', { p_plan: plan }));
  },
  async prefs(userId) {
    const r = check(await supabase.from('notification_prefs').select('booking, messages, waitlist, rebook').eq('user_id', userId).maybeSingle());
    return r ?? DEFAULT_PREFS;
  },
  async savePrefs(userId, p) {
    const existing = check(await supabase.from('notification_prefs').select('user_id').eq('user_id', userId).maybeSingle());
    if (existing) check(await supabase.from('notification_prefs').update({ ...p, updated_at: new Date().toISOString() }).eq('user_id', userId));
    else check(await supabase.from('notification_prefs').insert({ user_id: userId, ...p }));
  },
  async removePushToken(token) {
    check(await supabase.from('push_tokens').delete().eq('token', token));
  },
  async registerPushToken(_u, token, platform) {
    check(await supabase.rpc('register_push_token', { p_token: token, p_platform: platform }));
  },
  async referralCode() {
    return check(await supabase.rpc('my_referral_code')) ?? '';
  },
  async referrals() {
    const r = (check(await supabase.rpc('my_referrals')) ?? [])[0];
    return { code: r?.code ?? null, joined: r?.joined ?? 0, rewarded: r?.rewarded ?? 0, capped: r?.capped ?? 0, daysEarned: r?.days_earned ?? 0, usedCode: r?.used_code ?? null, rewardDays: r?.reward_days ?? 30, cap: r?.cap ?? 12 };
  },
  async redeemReferral(_u, code) {
    check(await supabase.rpc('redeem_referral_code', { p_code: code }));
  },
  async survey(userId) {
    const r = check(await supabase.from('survey_responses').select('answers').eq('user_id', userId).eq('survey', 'client_value_v1').maybeSingle());
    return (r?.answers as SurveyAnswers | undefined) ?? null;
  },
  async submitSurvey(_u, a) {
    check(await supabase.rpc('submit_survey', { p_survey: 'client_value_v1', p_answers: { ...a, comment: a.comment ?? null } }));
  },
  async analyticsOptOut(userId) {
    const r = check(await supabase.from('profiles').select('analytics_opt_out').eq('id', userId).maybeSingle());
    return !!r?.analytics_opt_out;
  },
  async setAnalyticsOptOut(userId, optOut) {
    check(await supabase.from('profiles').update({ analytics_opt_out: optOut }).eq('id', userId));
  },
  async track(_u, name, props) {
    // Best effort: analytics must never break the app.
    await supabase.rpc('track_event', { p_name: name, p_props: cleanEventProps(props) }).then(() => undefined, () => undefined);
  },
  async suspension() {
    const r = (check(await supabase.rpc('my_suspension')) ?? [])[0];
    return r ? { reason: r.reason, suspendedAt: r.suspended_at } : null;
  },
};

// ---------- Demo: everything stays on this phone ----------
type DemoGrowth = {
  grants: { userId: string; plan: PaidPlanKey; source: 'trial' | 'referral'; startsAt: string; endsAt: string }[];
  prefs: Record<string, NotificationPrefs>;
  codes: Record<string, string>;
  referrals: { referrerId: string; referredId: string; code: string; status: 'pending' | 'rewarded' | 'capped'; createdAt: string }[];
  surveys: Record<string, SurveyAnswers>;
  optOut: Record<string, boolean>;
  events: { userId: string; name: AnalyticsEvent; props: EventProps; at: string }[];
};
const getG = (d: DemoData) => {
  const g = (d.growth ??= {}) as Partial<DemoGrowth>;
  g.grants ??= []; g.prefs ??= {}; g.codes ??= {}; g.referrals ??= []; g.surveys ??= {}; g.optOut ??= {}; g.events ??= [];
  return g as DemoGrowth;
};
const snap = async () => getG(structuredClone(await readDemo()));
const TRIAL_DAYS = 30;
const REWARD_DAYS = 30;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function planOf(g: DemoGrowth, userId: string, now = Date.now()): { plan: Plan; endsAt: string | null; source: MyPlan['source'] } {
  const active = g.grants.filter((x) => x.userId === userId && Date.parse(x.startsAt) <= now && Date.parse(x.endsAt) > now);
  const best = active.sort((a, b) => (a.plan === b.plan ? Date.parse(b.endsAt) - Date.parse(a.endsAt) : a.plan === 'studio' ? -1 : 1))[0];
  const last = g.grants.filter((x) => x.userId === userId && Date.parse(x.endsAt) > now).sort((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt))[0];
  return { plan: best?.plan ?? 'free', endsAt: last?.endsAt ?? null, source: best?.source ?? null };
}
function addDays(g: DemoGrowth, userId: string, days: number) {
  const latest = Math.max(Date.now(), ...g.grants.filter((x) => x.userId === userId && x.plan === 'pro').map((x) => Date.parse(x.endsAt)));
  g.grants.push({ userId, plan: 'pro', source: 'referral', startsAt: new Date(latest).toISOString(), endsAt: new Date(latest + days * 86_400_000).toISOString() });
}

/** Demo stand-in for the server trigger: reward a pending referral when the provider goes live. */
export async function demoRewardReferral(userId: string) {
  await updateDemo((d) => {
    const g = getG(d);
    const r = g.referrals.find((x) => x.referredId === userId && x.status === 'pending');
    if (!r) return;
    addDays(g, userId, REWARD_DAYS);
    const year = Date.now() - 365 * 86_400_000;
    if (g.referrals.filter((x) => x.referrerId === r.referrerId && x.status === 'rewarded' && Date.parse(x.createdAt) > year).length < 12) {
      addDays(g, r.referrerId, REWARD_DAYS);
      r.status = 'rewarded';
    } else r.status = 'capped';
  });
}

const demoGrowth: GrowthApi = {
  async myPlan(userId) {
    const g = await snap();
    const p = planOf(g, userId);
    return { ...p, trialUsed: g.grants.some((x) => x.userId === userId && x.source === 'trial'), pilotAllFree: true };
  },
  async startTrial(userId, plan) {
    await updateDemo((d) => {
      const g = getG(d);
      if (g.grants.some((x) => x.userId === userId && x.source === 'trial')) throw new Error('trial_used');
      const now = Date.now();
      g.grants.push({ userId, plan, source: 'trial', startsAt: new Date(now).toISOString(), endsAt: new Date(now + TRIAL_DAYS * 86_400_000).toISOString() });
    });
  },
  async prefs(userId) {
    return (await snap()).prefs[userId] ?? DEFAULT_PREFS;
  },
  async savePrefs(userId, p) {
    await updateDemo((d) => { getG(d).prefs[userId] = p; });
  },
  async removePushToken() { /* no server in demo mode */ },
  async registerPushToken() {
    // Demo mode has no server to send pushes from.
  },
  async referralCode(userId) {
    return updateDemo((d) => {
      const g = getG(d);
      if (!g.codes[userId]) {
        let c = '';
        do { c = Array.from({ length: 8 }, () => ALPHABET[Math.floor(Math.random() * 32)]).join(''); } while (Object.values(g.codes).includes(c));
        g.codes[userId] = c;
      }
      return g.codes[userId]!;
    });
  },
  async referrals(userId) {
    const g = await snap();
    const mine = g.referrals.filter((r) => r.referrerId === userId);
    const days = g.grants.filter((x) => x.userId === userId && x.source === 'referral').reduce((n, x) => n + Math.round((Date.parse(x.endsAt) - Date.parse(x.startsAt)) / 86_400_000), 0);
    return { code: g.codes[userId] ?? null, joined: mine.length, rewarded: mine.filter((r) => r.status === 'rewarded').length, capped: mine.filter((r) => r.status === 'capped').length, daysEarned: days, usedCode: g.referrals.find((r) => r.referredId === userId)?.code ?? null, rewardDays: REWARD_DAYS, cap: 12 };
  },
  async redeemReferral(userId, code) {
    const live = await updateDemo((d) => {
      const g = getG(d);
      const c = code.trim().toUpperCase();
      const owner = Object.entries(g.codes).find(([, v]) => v === c)?.[0];
      if (!owner) throw new Error('invalid_code');
      if (owner === userId) throw new Error('self_referral');
      if (g.referrals.some((r) => r.referredId === userId)) throw new Error('already_referred');
      g.referrals.push({ referrerId: owner, referredId: userId, code: c, status: 'pending', createdAt: new Date().toISOString() });
      const p = (d.booking as { profiles?: Record<string, { isPublic?: boolean }> } | undefined)?.profiles?.[userId];
      return !!p?.isPublic;
    });
    if (live) await demoRewardReferral(userId);
  },
  async survey(userId) {
    return (await snap()).surveys[userId] ?? null;
  },
  async submitSurvey(userId, a) {
    await updateDemo((d) => { getG(d).surveys[userId] = a; });
  },
  async analyticsOptOut(userId) {
    return !!(await snap()).optOut[userId];
  },
  async setAnalyticsOptOut(userId, optOut) {
    await updateDemo((d) => {
      const g = getG(d);
      g.optOut[userId] = optOut;
      if (optOut) g.events = g.events.filter((e) => e.userId !== userId);
    });
  },
  async track(userId, name, props) {
    await updateDemo((d) => {
      const g = getG(d);
      if (g.optOut[userId]) return;
      g.events.push({ userId, name, props: cleanEventProps(props), at: new Date().toISOString() });
      if (g.events.length > 500) g.events = g.events.slice(-500);
    }).catch(() => undefined);
  },
  async suspension() {
    return null;
  },
};

export const growthApi: GrowthApi = isDemo ? demoGrowth : supabaseGrowth;

export function deleteDemoGrowth(d: DemoData, userId: string) {
  const g = getG(d);
  g.grants = g.grants.filter((x) => x.userId !== userId);
  delete g.prefs[userId]; delete g.codes[userId]; delete g.surveys[userId]; delete g.optOut[userId];
  g.referrals = g.referrals.filter((r) => r.referredId !== userId).map((r) => (r.referrerId === userId ? { ...r, referrerId: '' } : r));
  g.events = g.events.filter((e) => e.userId !== userId);
}
export async function demoGrowthExport(userId: string) {
  const g = await snap();
  return {
    plan_grants: g.grants.filter((x) => x.userId === userId),
    notification_prefs: g.prefs[userId] ?? null,
    referral_code: g.codes[userId] ?? null,
    referrals_made: g.referrals.filter((r) => r.referrerId === userId).map((r) => ({ status: r.status, created_at: r.createdAt })),
    referred_by_code: g.referrals.find((r) => r.referredId === userId)?.code ?? null,
    survey_responses: g.surveys[userId] ? [{ survey: 'client_value_v1', answers: g.surveys[userId] }] : [],
    analytics_events: g.events.filter((e) => e.userId === userId),
  };
}
