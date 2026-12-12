import { File } from 'expo-file-system';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './auth';
import { demoDisplayName, isDemo } from './backend';
import { demoId, readDemo, updateDemo, type DemoData } from './demo-db';
import { getR } from './reputation';
import { supabase } from './supabase';

/**
 * Before and after with the client's OK (prototype "BeforeAfter"). The provider's photos stay
 * private until the client approves; only then can the provider add the pair to their public
 * portfolio. The client can withdraw at any time, which takes it off the portfolio.
 */
export type BAStatus = 'pending' | 'approved' | 'declined' | 'withdrawn';
export type BARequest = { id: string; providerId: string; clientId: string; providerName: string; clientName: string; beforeUri: string | null; afterUri: string | null; caption: string | null; status: BAStatus; createdAt: string; published: boolean };

type BAApi = {
  list(userId: string): Promise<BARequest[]>;
  request(providerId: string, v: { clientId: string; beforeUri: string; afterUri: string; caption: string | null; appointmentId: string | null }): Promise<void>;
  decide(userId: string, id: string, approve: boolean): Promise<void>;
  publish(providerId: string, r: BARequest): Promise<void>;
};

export function beforeAfterErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (m.includes('not_your_client')) return 'You can ask clients you have seen.';
  if (m.includes('too_many_pending')) return 'Wait for the client to answer your other requests.';
  if (m.includes('not_approved')) return 'The client has not approved this yet.';
  if (m.includes('portfolio_full')) return 'Your portfolio is full. Remove a photo first.';
  return 'Something went wrong. Try again.';
}
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
const uuid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : demoId());
const bytes = (uri: string) => new File(uri).arrayBuffer();

const supabaseBA: BAApi = {
  async list(userId) {
    const rows = check(await supabase.from('before_after_requests').select('*').or(`provider_id.eq.${userId},client_id.eq.${userId}`).order('created_at', { ascending: false })) ?? [];
    if (!rows.length) return [];
    const people = check(await supabase.rpc('before_after_people', { p_ids: rows.map((r) => r.id) })) ?? [];
    const paths = rows.flatMap((r) => (r.status === 'pending' || r.status === 'approved' ? [r.before_path, r.after_path] : []));
    const urls = new Map<string, string>();
    if (paths.length) for (const s of (await supabase.storage.from('before-after').createSignedUrls(paths, 300)).data ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
    const published = new Set((check(await supabase.from('portfolio_items').select('request_id').eq('provider_id', userId).not('request_id', 'is', null)) ?? []).map((x) => x.request_id));
    return rows.map((r) => {
      const p = people.find((x) => x.id === r.id);
      return { id: r.id, providerId: r.provider_id, clientId: r.client_id, providerName: p?.provider_name ?? 'Provider', clientName: p?.client_name ?? 'Client', beforeUri: urls.get(r.before_path) ?? null, afterUri: urls.get(r.after_path) ?? null, caption: r.caption, status: r.status, createdAt: r.created_at, published: published.has(r.id) };
    });
  },
  async request(providerId, v) {
    const stamp = uuid();
    const before = `${providerId}/${stamp}-before.jpg`;
    const after = `${providerId}/${stamp}-after.jpg`;
    for (const [path, uri] of [[before, v.beforeUri], [after, v.afterUri]] as const) {
      const up = await supabase.storage.from('before-after').upload(path, await bytes(uri), { contentType: 'image/jpeg', upsert: false });
      if (up.error) throw up.error;
    }
    check(await supabase.rpc('request_before_after', { p_client: v.clientId, p_before: before, p_after: after, p_caption: v.caption, p_appointment: v.appointmentId }));
  },
  async decide(_u, id, approve) {
    check(await supabase.rpc('decide_before_after', { p_id: id, p_approve: approve }));
  },
  async publish(providerId, r) {
    if (!r.beforeUri || !r.afterUri) throw new Error('not_approved');
    const id = uuid();
    const after = `${providerId}/${id}.jpg`;
    const before = `${providerId}/${id}-before.jpg`;
    for (const [path, url] of [[after, r.afterUri], [before, r.beforeUri]] as const) {
      const body = await (await fetch(url)).arrayBuffer();
      const up = await supabase.storage.from('portfolio').upload(path, body, { contentType: 'image/jpeg', upsert: false });
      if (up.error) throw up.error;
    }
    const ins = await supabase.from('portfolio_items').insert({ id, provider_id: providerId, storage_path: after, before_path: before, request_id: r.id, caption: r.caption, consent_confirmed: true });
    if (ins.error) { await supabase.storage.from('portfolio').remove([after, before]); throw ins.error; }
  },
};

// ---------- Demo ----------
type DemoReq = Omit<BARequest, 'published' | 'providerName' | 'clientName'> & { providerName: string; clientName: string };
const getBA = (d: DemoData) => ((d.beforeAfter ??= []) as DemoReq[]);
const demoBA: BAApi = {
  async list(userId) {
    const d = structuredClone(await readDemo());
    const pub = new Set(getR(d).portfolio.map((p) => p.requestId).filter(Boolean));
    return getBA(d).filter((r) => r.providerId === userId || r.clientId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => ({ ...r, published: pub.has(r.id) }));
  },
  async request(providerId, v) {
    const providerName = (await demoDisplayName(providerId)) ?? 'Provider';
    const clientName = (await demoDisplayName(v.clientId)) ?? 'Client';
    return updateDemo((d) => {
      const seen = ((d.booking as { appts?: { providerId: string; clientId: string | null; status: string }[] } | undefined)?.appts ?? [])
        .some((a) => a.providerId === providerId && a.clientId === v.clientId && (a.status === 'confirmed' || a.status === 'completed'));
      if (!seen) throw new Error('not_your_client');
      const profile = (d.booking as { profiles?: Record<string, { businessName: string | null }> }).profiles?.[providerId];
      getBA(d).push({ id: demoId(), providerId, clientId: v.clientId, providerName: profile?.businessName ?? providerName, clientName, beforeUri: v.beforeUri, afterUri: v.afterUri, caption: v.caption, status: 'pending', createdAt: new Date().toISOString() });
    });
  },
  decide(userId, id, approve) {
    return updateDemo((d) => {
      const r = getBA(d).find((x) => x.id === id && x.clientId === userId);
      if (!r) throw new Error('not your request');
      if (approve && r.status !== 'pending') throw new Error('already answered');
      r.status = approve ? 'approved' : r.status === 'approved' ? 'withdrawn' : 'declined';
      if (!approve) { const rep = getR(d); rep.portfolio = rep.portfolio.filter((p) => p.requestId !== id); }
    });
  },
  publish(providerId, r) {
    return updateDemo((d) => {
      const req = getBA(d).find((x) => x.id === r.id && x.providerId === providerId);
      if (!req || req.status !== 'approved') throw new Error('not_approved');
      const rep = getR(d);
      if (rep.portfolio.filter((p) => p.providerId === providerId).length >= 30) throw new Error('portfolio_full');
      rep.portfolio.push({ id: demoId(), providerId, uri: req.afterUri!, beforeUri: req.beforeUri, requestId: req.id, caption: req.caption, category: null, createdAt: new Date().toISOString() });
    });
  },
};

export const beforeAfterApi: BAApi = isDemo ? demoBA : supabaseBA;

export function useBeforeAfter() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['before-after', user?.id], enabled: !!user, queryFn: () => beforeAfterApi.list(user!.id) });
}
export function useBeforeAfterActions() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const done = () => { qc.invalidateQueries({ queryKey: ['before-after'] }); qc.invalidateQueries({ queryKey: ['portfolio'] }); };
  return {
    request: useMutation({ mutationFn: (v: Parameters<BAApi['request']>[1]) => beforeAfterApi.request(user!.id, v), onSuccess: done }),
    decide: useMutation({ mutationFn: (v: { id: string; approve: boolean }) => beforeAfterApi.decide(user!.id, v.id, v.approve), onSuccess: done }),
    publish: useMutation({ mutationFn: (r: BARequest) => beforeAfterApi.publish(user!.id, r), onSuccess: done }),
  };
}
