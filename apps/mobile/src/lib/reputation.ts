import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { RecordSectionKey } from '@ofalltradzz/schemas';
import { demoDisplayName, isDemo } from './backend';
import { demoId, readDemo, updateDemo, type DemoData } from './demo-db';
import { fileBytes } from './file-bytes';
import { supabase } from './supabase';

/**
 * Reviews, ratings and portfolio photos. Only a client with a completed visit can review it,
 * once per visit, within 90 days. The public sees the reviewer's first name only.
 * Portfolio photos are public, and the provider confirms the client agreed before posting.
 * Before-and-after pairs are different: they stay in the private bucket and are shown through
 * links that last PAIR_LINK_SECONDS, so nothing is left behind when the client withdraws.
 */
export const REVIEW_TAGS = [
  { key: 'read_record', label: 'Read my record' },
  { key: 'gentle', label: 'Gentle on edges' },
  { key: 'on_time', label: 'On time' },
  { key: 'clean', label: 'Clean space' },
  { key: 'value', label: 'Great value' },
] as const;
export type ReviewTag = (typeof REVIEW_TAGS)[number]['key'];
export const tagLabel = (k: string) => REVIEW_TAGS.find((x) => x.key === k)?.label ?? k;
export type Rating = { average: number; count: number };
export type Review = { id: string; rating: number; body: string | null; tags: string[]; reply: string | null; createdAt: string; reviewer: string; serviceName: string | null; mine: boolean };
export type Reviewable = { appointmentId: string; providerId: string; businessName: string; serviceName: string; startsAt: string; reviewId: string | null; rating: number | null; body: string | null; tags: string[] };
export type PortfolioItem = { id: string; providerId: string; uri: string; caption: string | null; category: RecordSectionKey | null; createdAt: string; beforeUri?: string | null; requestId?: string | null };

export type ReputationApi = {
  ratings(providerIds: string[]): Promise<Record<string, Rating>>;
  reviews(providerId: string, userId: string | null): Promise<Review[]>;
  reviewable(userId: string): Promise<Reviewable[]>;
  submit(userId: string, appointmentId: string, rating: number, body: string | null, tags: ReviewTag[]): Promise<void>;
  remove(userId: string, reviewId: string): Promise<void>;
  reply(userId: string, reviewId: string, reply: string): Promise<void>;
  portfolio(providerIds: string[]): Promise<PortfolioItem[]>;
  addPhoto(userId: string, localUri: string, caption: string | null, category: RecordSectionKey | null): Promise<void>;
  removePhoto(userId: string, id: string): Promise<void>;
};

export const PORTFOLIO_MAX = 30;
export const PAIR_LINK_SECONDS = 300;
export const firstName = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] || 'A client';

export function reputationErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (m.includes('review_not_completed')) return 'You can review a visit once your provider marks it done.';
  if (m.includes('review_too_late')) return 'Reviews close 90 days after the visit.';
  if (m.includes('portfolio_full')) return `You can show up to ${PORTFOLIO_MAX} photos. Remove one first.`;
  if (m.includes('pick 1 to 5')) return 'Pick 1 to 5 stars.';
  return 'Something went wrong. Try again.';
}

function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
const uuid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : demoId());

// ---------- Supabase ----------
const supabaseRep: ReputationApi = {
  async ratings(ids) {
    if (!ids.length) return {};
    const rows = check(await supabase.rpc('provider_ratings', { p_providers: ids })) ?? [];
    return Object.fromEntries(rows.map((r) => [r.provider_id, { average: Number(r.average), count: r.count }]));
  },
  async reviews(providerId) {
    const rows = check(await supabase.rpc('provider_reviews', { p_provider: providerId, p_limit: 50 })) ?? [];
    return rows.map((r) => ({ id: r.id, rating: r.rating, body: r.body, tags: r.tags ?? [], reply: r.reply, createdAt: r.created_at, reviewer: r.reviewer, serviceName: r.service_name, mine: r.mine }));
  },
  async reviewable() {
    const rows = check(await supabase.rpc('my_reviewable_visits')) ?? [];
    return rows.map((r) => ({ appointmentId: r.appointment_id, providerId: r.provider_id, businessName: r.business_name ?? 'Provider', serviceName: r.service_name, startsAt: r.starts_at, reviewId: r.review_id, rating: r.rating, body: r.body, tags: r.tags ?? [] }));
  },
  async submit(_u, appointmentId, rating, body, tags) {
    check(await supabase.rpc('submit_review', { p_appointment: appointmentId, p_rating: rating, p_body: body, p_tags: tags }));
  },
  async remove(_u, id) {
    check(await supabase.rpc('delete_my_review', { p_id: id }));
  },
  async reply(_u, id, reply) {
    check(await supabase.rpc('reply_to_review', { p_id: id, p_reply: reply }));
  },
  async portfolio(ids) {
    if (!ids.length) return [];
    const rows = check(await supabase.from('portfolio_items').select('*').in('provider_id', ids).order('created_at', { ascending: false })) ?? [];
    const pairPaths = rows.flatMap((r) => (r.before_path ? [r.storage_path, r.before_path] : []));
    const links = new Map<string, string>();
    if (pairPaths.length) for (const s of (await supabase.storage.from('before-after').createSignedUrls(pairPaths, PAIR_LINK_SECONDS)).data ?? []) if (s.path && s.signedUrl) links.set(s.path, s.signedUrl);
    return rows.flatMap((r): PortfolioItem[] => {
      const item = { id: r.id, providerId: r.provider_id, caption: r.caption, category: r.category, createdAt: r.created_at, requestId: r.request_id };
      if (!r.before_path) return [{ ...item, uri: supabase.storage.from('portfolio').getPublicUrl(r.storage_path).data.publicUrl, beforeUri: null }];
      const uri = links.get(r.storage_path), beforeUri = links.get(r.before_path);
      return uri && beforeUri ? [{ ...item, uri, beforeUri }] : [];
    });
  },
  async addPhoto(userId, localUri, caption, category) {
    const id = uuid();
    const path = `${userId}/${id}.jpg`;
    const body = await fileBytes(localUri);
    const up = await supabase.storage.from('portfolio').upload(path, body, { contentType: 'image/jpeg', upsert: false });
    if (up.error) throw up.error;
    const ins = await supabase.from('portfolio_items').insert({ id, provider_id: userId, storage_path: path, caption, category, consent_confirmed: true });
    if (ins.error) {
      await supabase.storage.from('portfolio').remove([path]);
      throw ins.error;
    }
  },
  async removePhoto(userId, id) {
    const row = check(await supabase.from('portfolio_items').select('storage_path, request_id').eq('id', id).eq('provider_id', userId).maybeSingle());
    // The public file goes first: if that fails the photo stays listed, so it can be removed again.
    // A pair has no public file; its private originals stay with the request.
    if (row && !row.request_id) {
      const gone = await supabase.storage.from('portfolio').remove([row.storage_path]);
      if (gone.error) throw gone.error;
    }
    check(await supabase.from('portfolio_items').delete().eq('id', id).eq('provider_id', userId));
  },
};

// ---------- Demo ----------
type DemoReview = { id: string; appointmentId: string; providerId: string; clientId: string; reviewer: string; serviceName: string; rating: number; body: string | null; tags: string[]; reply: string | null; createdAt: string };
type DemoRep = { reviews: DemoReview[]; portfolio: PortfolioItem[] };
type DemoApptLite = { id: string; providerId: string; clientId: string | null; serviceName: string; startsAt: string; endsAt: string; status: string };
export const getR = (d: DemoData) => ((d.reputation ??= { reviews: [], portfolio: [] }) as DemoRep);
const demoAppts = (d: DemoData) => ((d.booking as { appts?: DemoApptLite[] } | undefined)?.appts ?? []);
const demoProfiles = (d: DemoData) => ((d.booking as { profiles?: Record<string, { businessName: string | null; isPublic: boolean }> } | undefined)?.profiles ?? {});
const DAY = 86_400_000;
function keepLocally(uri: string, name: string): string {
  if (Platform.OS === 'web') return uri;
  const dir = new Directory(Paths.document, 'portfolio');
  if (!dir.exists) dir.create();
  const dest = new File(dir, name);
  new File(uri).copy(dest);
  return dest.uri;
}

const demoRep: ReputationApi = {
  async ratings(ids) {
    const d = await readDemo();
    const out: Record<string, Rating> = {};
    for (const id of ids) {
      const rs = getR(structuredClone(d)).reviews.filter((r) => r.providerId === id);
      if (rs.length) out[id] = { average: Math.round((rs.reduce((a, r) => a + r.rating, 0) / rs.length) * 10) / 10, count: rs.length };
    }
    return out;
  },
  async reviews(providerId, me) {
    const d = structuredClone(await readDemo());
    return getR(d).reviews.filter((r) => r.providerId === providerId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({ id: r.id, rating: r.rating, body: r.body, tags: r.tags ?? [], reply: r.reply, createdAt: r.createdAt, reviewer: r.reviewer, serviceName: r.serviceName, mine: r.clientId === me }));
  },
  async reviewable(userId) {
    const d = structuredClone(await readDemo());
    const reviews = getR(d).reviews;
    const profiles = demoProfiles(d);
    return demoAppts(d)
      .filter((a) => a.clientId === userId && a.status === 'completed' && Date.parse(a.endsAt) >= Date.now() - 90 * DAY)
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
      .map((a) => {
        const r = reviews.find((x) => x.appointmentId === a.id);
        return { appointmentId: a.id, providerId: a.providerId, businessName: profiles[a.providerId]?.businessName ?? 'Provider', serviceName: a.serviceName, startsAt: a.startsAt, reviewId: r?.id ?? null, rating: r?.rating ?? null, body: r?.body ?? null, tags: r?.tags ?? [] };
      });
  },
  async submit(userId, appointmentId, rating, body, tags) {
    const reviewer = firstName(await demoDisplayName(userId));
    return updateDemo((d) => {
      const a = demoAppts(d).find((x) => x.id === appointmentId);
      if (!a || a.clientId !== userId) throw new Error('not your visit');
      if (a.status !== 'completed') throw new Error('review_not_completed');
      if (Date.parse(a.endsAt) < Date.now() - 90 * DAY) throw new Error('review_too_late');
      if (!(rating >= 1 && rating <= 5)) throw new Error('pick 1 to 5 stars');
      const rep = getR(d);
      const clean = body?.trim() || null;
      const existing = rep.reviews.find((r) => r.appointmentId === appointmentId);
      if (existing) Object.assign(existing, { rating, body: clean, tags });
      else rep.reviews.push({ id: demoId(), appointmentId, providerId: a.providerId, clientId: userId, reviewer, serviceName: a.serviceName, rating, body: clean, tags, reply: null, createdAt: new Date().toISOString() });
    });
  },
  remove(userId, id) {
    return updateDemo((d) => { const rep = getR(d); rep.reviews = rep.reviews.filter((r) => !(r.id === id && r.clientId === userId)); });
  },
  reply(userId, id, reply) {
    return updateDemo((d) => {
      const r = getR(d).reviews.find((x) => x.id === id && x.providerId === userId);
      if (!r) throw new Error('not your review');
      r.reply = reply.trim() || null;
    });
  },
  async portfolio(ids) {
    return getR(structuredClone(await readDemo())).portfolio.filter((p) => ids.includes(p.providerId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  addPhoto(userId, localUri, caption, category) {
    const id = demoId();
    const uri = keepLocally(localUri, `${id}.jpg`);
    return updateDemo((d) => {
      const rep = getR(d);
      if (rep.portfolio.filter((p) => p.providerId === userId).length >= PORTFOLIO_MAX) throw new Error('portfolio_full');
      rep.portfolio.push({ id, providerId: userId, uri, caption, category, createdAt: new Date().toISOString() });
    });
  },
  removePhoto(userId, id) {
    return updateDemo((d) => {
      const rep = getR(d);
      const gone = rep.portfolio.find((p) => p.id === id && p.providerId === userId);
      if (gone && Platform.OS !== 'web') { try { new File(gone.uri).delete(); } catch { /* already gone */ } }
      rep.portfolio = rep.portfolio.filter((p) => p !== gone);
    });
  },
};

export const reputationApi: ReputationApi = isDemo ? demoRep : supabaseRep;
