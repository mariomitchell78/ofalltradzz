import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './auth';
import { demoDisplayName, isDemo } from './backend';
import { readDemo, updateDemo, type DemoData } from './demo-db';
import { messagingApi } from './messaging';
import { supabase } from './supabase';

/**
 * Rebook campaign: a message from the provider to clients whose last visit was N weeks ago
 * and who have nothing booked. Once per visit. Until a scheduler runs it, it runs when the
 * provider opens Studio.
 */
export type Campaign = { enabled: boolean; weeks: number; serviceId: string | null; message: string };
export type CampaignStats = { sent: number; booked: number };
export const DEFAULT_CAMPAIGN: Campaign = { enabled: false, weeks: 6, serviceId: null, message: "Hi {name}, it's been a while since your {service}. Want to book your next one?" };

type CampaignApi = {
  get(userId: string): Promise<Campaign>;
  save(userId: string, c: Campaign): Promise<void>;
  run(userId: string): Promise<number>;
  stats(userId: string): Promise<CampaignStats>;
};
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
const monthStart = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); };

const supabaseCampaign: CampaignApi = {
  async get(userId) {
    const r = check(await supabase.from('rebook_campaigns').select('*').eq('provider_id', userId).maybeSingle());
    return r ? { enabled: r.enabled, weeks: r.weeks, serviceId: r.service_id, message: r.message } : DEFAULT_CAMPAIGN;
  },
  async save(userId, c) {
    check(await supabase.from('rebook_campaigns').upsert({ provider_id: userId, enabled: c.enabled, weeks: c.weeks, service_id: c.serviceId, message: c.message }));
  },
  async run() {
    return check(await supabase.rpc('run_my_rebook_campaign')) ?? 0;
  },
  async stats() {
    const r = (check(await supabase.rpc('my_rebook_campaign_stats', { p_since: monthStart().toISOString() })) ?? [])[0];
    return { sent: r?.sent ?? 0, booked: r?.booked ?? 0 };
  },
};

// ---------- Demo: same rules, using the on-phone booking and messaging data ----------
type DemoAppt = { id: string; providerId: string; clientId: string | null; serviceId: string | null; serviceName: string; status: string; startsAt: string; endsAt: string; createdAt?: string };
type DemoCampaigns = { settings: Record<string, Campaign>; sends: { providerId: string; clientId: string; appointmentId: string; sentAt: string }[] };
const getC = (d: DemoData) => ((d.campaigns ??= { settings: {}, sends: [] }) as DemoCampaigns);
const WEEK = 7 * 86_400_000;
const demoCampaign: CampaignApi = {
  async get(userId) {
    return getC(structuredClone(await readDemo())).settings[userId] ?? DEFAULT_CAMPAIGN;
  },
  save(userId, c) {
    return updateDemo((d) => { getC(d).settings[userId] = c; });
  },
  async run(userId) {
    const d = structuredClone(await readDemo());
    const c = getC(d).settings[userId];
    if (!c?.enabled) return 0;
    const appts = ((d.booking as { appts?: DemoAppt[] } | undefined)?.appts ?? []).filter((a) => a.providerId === userId);
    const sent = new Set(getC(d).sends.map((s) => s.appointmentId));
    const now = Date.now();
    const due = appts.filter((a) => a.clientId && a.status === 'completed' && (!c.serviceId || a.serviceId === c.serviceId)
      && Date.parse(a.endsAt) <= now - c.weeks * WEEK && Date.parse(a.endsAt) > now - (c.weeks + 4) * WEEK && !sent.has(a.id)
      && !appts.some((l) => l.clientId === a.clientId && l.id !== a.id && l.startsAt > a.startsAt && ['pending', 'confirmed', 'completed'].includes(l.status)));
    let n = 0;
    for (const a of due) {
      const first = ((await demoDisplayName(a.clientId!)) ?? 'there').trim().split(/\s+/)[0] || 'there';
      try {
        const conv = await messagingApi.open(userId, a.clientId!, 'provider');
        await messagingApi.send(userId, conv, { body: c.message.replaceAll('{name}', first).replaceAll('{service}', a.serviceName.toLowerCase()) });
        await updateDemo((dd) => { getC(dd).sends.push({ providerId: userId, clientId: a.clientId!, appointmentId: a.id, sentAt: new Date().toISOString() }); });
        n++;
      } catch { /* blocked or not allowed: skip */ }
    }
    return n;
  },
  async stats(userId) {
    const d = structuredClone(await readDemo());
    const since = monthStart().toISOString();
    const sends = getC(d).sends.filter((s) => s.providerId === userId && s.sentAt >= since);
    const appts = ((d.booking as { appts?: DemoAppt[] } | undefined)?.appts ?? []).filter((a) => a.providerId === userId);
    const booked = sends.filter((s) => appts.some((a) => a.clientId === s.clientId && a.id !== s.appointmentId && (a.createdAt ?? a.startsAt) >= s.sentAt && ['pending', 'confirmed', 'completed'].includes(a.status))).length;
    return { sent: sends.length, booked };
  },
};

export const campaignApi: CampaignApi = isDemo ? demoCampaign : supabaseCampaign;

export function useCampaign() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['campaign', user?.id], enabled: !!user, queryFn: () => campaignApi.get(user!.id) });
}
export function useCampaignStats() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['campaign-stats', user?.id], enabled: !!user, queryFn: () => campaignApi.stats(user!.id) });
}
export function useSaveCampaign() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (c: Campaign) => { await campaignApi.save(user!.id, c); return c.enabled ? campaignApi.run(user!.id) : 0; },
    onSuccess: () => { for (const k of ['campaign', 'campaign-stats', 'conversations']) qc.invalidateQueries({ queryKey: [k] }); },
  });
}
/** Runs the provider's campaign once per app session when Studio opens. */
export function useRunCampaignOnOpen() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['campaign-run', user?.id], enabled: !!user, staleTime: Infinity, retry: false,
    queryFn: async () => { const n = await campaignApi.run(user!.id).catch(() => 0); if (n) qc.invalidateQueries({ queryKey: ['campaign-stats'] }); return n; },
  });
}
