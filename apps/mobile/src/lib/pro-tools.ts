import type { Allergen, FormulaInput, ProductCategoryKey, ProductInput, RevenueEntryInput, RevenueKindKey } from '@ofalltradzz/schemas';
import { isDemo } from './backend';
import { demoId, readDemo, updateDemo, type DemoData } from './demo-db';
import { supabase } from './supabase';
import { fetchAllPages } from './paging';

export type ClientExtras = { privateNote: string | null; tags: string[]; rebookDueOn: string | null };
export type Product = { id: string; brand: string; name: string; category: ProductCategoryKey; contains: Allergen[]; mine: boolean };
export type FormulaItem = { productId?: string | null; label: string; amount?: string; contains?: string[] };
export type Formula = { id: string; providerClientId: string; appointmentId: string | null; items: FormulaItem[]; processingMinutes: number | null; notes: string | null; createdAt: string };
export type WaitlistEntry = { id: string; providerId: string; clientId: string; serviceId: string; fromDate: string; toDate: string; note: string | null; openedAt: string | null; createdAt: string };
export type RevenueRow = { id: string; kind: RevenueKindKey; amountCents: number; occurredOn: string; note: string | null; appointmentId: string | null };
export type ProPlan = 'pro' | 'studio';

export type ProToolsApi = {
  clientExtras(providerId: string): Promise<Record<string, ClientExtras>>;
  saveClientExtras(providerId: string, pcId: string, patch: Partial<ClientExtras>): Promise<void>;
  searchProducts(q: string): Promise<Product[]>;
  addProduct(userId: string, p: ProductInput): Promise<Product>;
  formulas(providerId: string, pcId: string): Promise<Formula[]>;
  saveFormula(providerId: string, pcId: string, appointmentId: string | null, f: Omit<FormulaInput, 'items'> & { items: FormulaItem[] }): Promise<void>;
  deleteFormula(providerId: string, id: string): Promise<void>;
  waitlist(userId: string, as: 'client' | 'provider'): Promise<WaitlistEntry[]>;
  joinWaitlist(userId: string, serviceId: string, from: string, to: string, note: string | null): Promise<void>;
  leaveWaitlist(userId: string, id: string): Promise<void>;
  revenue(providerId: string, sinceYmd: string): Promise<RevenueRow[]>;
  addRevenue(providerId: string, e: RevenueEntryInput & { appointmentId?: string | null }): Promise<void>;
  deleteRevenue(providerId: string, id: string): Promise<void>;
  proInterest(userId: string): Promise<{ plan: ProPlan; createdAt: string } | null>;
  setProInterest(userId: string, plan: ProPlan | null): Promise<void>;
};

export function toolsErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (m.includes('rate_limited')) return 'You have added a lot of products today. Try again tomorrow.';
  if (m.includes('5 waitlists')) return 'You can be on 5 waitlists at a time. Leave one first.';
  if (m.includes('60 days')) return 'Pick dates from today, up to 60 days apart.';
  if (m.includes('not taking bookings')) return 'This provider is not taking bookings right now.';
  if (m.includes('sign in as a client')) return 'Switch to your client account to join a waitlist.';
  return `Something went wrong. Please try again. (${m})`;
}

const check = <T,>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};
type ProductRow = { id: string; brand: string; name: string; category: ProductCategoryKey; contains: string[]; created_by: string | null };
const fromProduct = (r: ProductRow, me?: string): Product => ({ id: r.id, brand: r.brand, name: r.name, category: r.category, contains: r.contains as Allergen[], mine: !!me && r.created_by === me });
type WaitRow = { id: string; provider_id: string; client_id: string; service_id: string; from_date: string; to_date: string; note: string | null; opened_at: string | null; created_at: string };
const fromWait = (r: WaitRow): WaitlistEntry => ({ id: r.id, providerId: r.provider_id, clientId: r.client_id, serviceId: r.service_id, fromDate: r.from_date, toDate: r.to_date, note: r.note, openedAt: r.opened_at, createdAt: r.created_at });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const supabaseTools: ProToolsApi = {
  async clientExtras(providerId) {
    const rows = await fetchAllPages((a, b) => supabase.from('provider_clients').select('id, private_note, tags, rebook_due_on').eq('provider_id', providerId).order('id').range(a, b));
    return Object.fromEntries(rows.map((r) => [r.id, { privateNote: r.private_note, tags: r.tags ?? [], rebookDueOn: r.rebook_due_on }]));
  },
  async saveClientExtras(_p, pcId, patch) {
    const row = { private_note: patch.privateNote, tags: patch.tags, rebook_due_on: patch.rebookDueOn };
    check(await supabase.from('provider_clients').update(Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined)) as typeof row).eq('id', pcId));
  },
  async searchProducts(q) {
    const { data: u } = await supabase.auth.getUser();
    let query = supabase.from('products').select('*').order('brand').order('name').limit(30);
    const s = q.trim().replace(/[%,()]/g, ' ');
    if (s) query = query.or(`brand.ilike.%${s}%,name.ilike.%${s}%`);
    return (check(await query) ?? []).map((r) => fromProduct(r as ProductRow, u.user?.id));
  },
  async addProduct(userId, p) {
    const r = check(await supabase.rpc('add_product', { p_brand: p.brand, p_name: p.name, p_category: p.category, p_contains: p.contains }));
    return fromProduct(r as ProductRow, userId);
  },
  async formulas(_p, pcId) {
    const rows = check(await supabase.from('formulas').select('*').eq('provider_client_id', pcId).order('created_at', { ascending: false })) ?? [];
    return rows.map((r) => ({ id: r.id, providerClientId: r.provider_client_id, appointmentId: r.appointment_id, items: r.items as FormulaItem[], processingMinutes: r.processing_minutes, notes: r.notes, createdAt: r.created_at }));
  },
  async saveFormula(providerId, pcId, appointmentId, f) {
    const items = f.items.map((i) => ({ product_id: i.productId ?? null, label: i.label, amount: i.amount || undefined, contains: i.contains?.length ? i.contains : undefined }));
    check(await supabase.from('formulas').insert({ provider_id: providerId, provider_client_id: pcId, appointment_id: appointmentId, items, processing_minutes: f.processingMinutes ?? null, notes: f.notes || null }));
  },
  async deleteFormula(_p, id) {
    check(await supabase.from('formulas').delete().eq('id', id));
  },
  async waitlist(userId, as) {
    const rows = check(await supabase.from('waitlist').select('*').eq(as === 'client' ? 'client_id' : 'provider_id', userId).gte('to_date', today()).order('from_date')) ?? [];
    return rows.map((r) => fromWait(r as WaitRow));
  },
  async joinWaitlist(_u, serviceId, from, to, note) {
    check(await supabase.rpc('join_waitlist', { p_service: serviceId, p_from: from, p_to: to, p_note: note }));
  },
  async leaveWaitlist(_u, id) {
    check(await supabase.from('waitlist').delete().eq('id', id));
  },
  async revenue(providerId, since) {
    const rows = check(await supabase.from('revenue_entries').select('*').eq('provider_id', providerId).gte('occurred_on', since).order('occurred_on', { ascending: false })) ?? [];
    return rows.map((r) => ({ id: r.id, kind: r.kind, amountCents: r.amount_cents, occurredOn: r.occurred_on, note: r.note, appointmentId: r.appointment_id }));
  },
  async addRevenue(providerId, e) {
    check(await supabase.from('revenue_entries').insert({ provider_id: providerId, kind: e.kind, amount_cents: e.amountCents, occurred_on: e.occurredOn, note: e.note || null, appointment_id: e.appointmentId ?? null }));
  },
  async deleteRevenue(_p, id) {
    check(await supabase.from('revenue_entries').delete().eq('id', id));
  },
  async proInterest(userId) {
    const r = check(await supabase.from('pro_interest').select('*').eq('user_id', userId).maybeSingle());
    return r ? { plan: r.plan, createdAt: r.created_at } : null;
  },
  async setProInterest(userId, plan) {
    check(await supabase.from('pro_interest').delete().eq('user_id', userId));
    if (plan) check(await supabase.from('pro_interest').insert({ user_id: userId, plan }));
  },
};

// ---------- Demo ----------
type DemoProduct = Omit<Product, 'mine'> & { createdBy: string; createdAt: string };
type DemoTools = {
  extras: Record<string, ClientExtras & { providerId: string }>;
  products: DemoProduct[];
  formulas: (Formula & { providerId: string })[];
  waitlist: WaitlistEntry[];
  revenue: (RevenueRow & { providerId: string })[];
  pro: Record<string, { plan: ProPlan; createdAt: string }>;
};
const getT = (d: DemoData) => {
  const t = (d.tools ??= {}) as Partial<DemoTools>;
  t.extras ??= {}; t.products ??= []; t.formulas ??= []; t.waitlist ??= []; t.revenue ??= []; t.pro ??= {};
  return t as DemoTools;
};
const snap = async () => getT(structuredClone(await readDemo()));
const norm = (s: string) => s.trim().toLowerCase();

const demoTools: ProToolsApi = {
  async clientExtras(providerId) {
    const t = await snap();
    return Object.fromEntries(Object.entries(t.extras).filter(([, v]) => v.providerId === providerId).map(([k, v]) => [k, { privateNote: v.privateNote, tags: v.tags, rebookDueOn: v.rebookDueOn }]));
  },
  async saveClientExtras(providerId, pcId, patch) {
    await updateDemo((d) => {
      const pcs = ((d.invites as { clients?: { id: string; providerId: string }[] } | undefined)?.clients ?? []);
      if (!pcs.some((c) => c.id === pcId && c.providerId === providerId)) throw new Error('client not found');
      const t = getT(d);
      const cur = t.extras[pcId] ?? { providerId, privateNote: null, tags: [], rebookDueOn: null };
      const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
      t.extras[pcId] = { ...cur, ...clean, providerId };
    });
  },
  async searchProducts(q) {
    const t = await snap();
    const s = norm(q);
    return t.products
      .filter((p) => !s || norm(p.brand).includes(s) || norm(p.name).includes(s))
      .sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name))
      .slice(0, 30)
      .map(({ createdBy: _c, createdAt: _a, ...p }) => ({ ...p, mine: true }));
  },
  async addProduct(userId, p) {
    return updateDemo((d) => {
      const t = getT(d);
      const found = t.products.find((x) => norm(x.brand) === norm(p.brand) && norm(x.name) === norm(p.name));
      if (found) return { id: found.id, brand: found.brand, name: found.name, category: found.category, contains: found.contains, mine: found.createdBy === userId };
      const row: DemoProduct = { id: demoId(), brand: p.brand.trim(), name: p.name.trim(), category: p.category, contains: p.contains as Allergen[], createdBy: userId, createdAt: new Date().toISOString() };
      t.products.push(row);
      return { id: row.id, brand: row.brand, name: row.name, category: row.category, contains: row.contains, mine: true };
    });
  },
  async formulas(providerId, pcId) {
    const t = await snap();
    return t.formulas.filter((f) => f.providerId === providerId && f.providerClientId === pcId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async saveFormula(providerId, pcId, appointmentId, f) {
    await updateDemo((d) => {
      getT(d).formulas.push({ id: demoId(), providerId, providerClientId: pcId, appointmentId, items: f.items, processingMinutes: f.processingMinutes ?? null, notes: f.notes || null, createdAt: new Date().toISOString() });
    });
  },
  async deleteFormula(providerId, id) {
    await updateDemo((d) => { const t = getT(d); t.formulas = t.formulas.filter((f) => !(f.id === id && f.providerId === providerId)); });
  },
  async waitlist(userId, as) {
    const t = await snap();
    const now = today();
    return t.waitlist.filter((w) => (as === 'client' ? w.clientId === userId : w.providerId === userId) && w.toDate >= now).sort((a, b) => a.fromDate.localeCompare(b.fromDate));
  },
  async joinWaitlist(userId, serviceId, from, to, note) {
    await updateDemo((d) => {
      const b = (d.booking ?? { services: [], profiles: {} }) as { services: { id: string; providerId: string; active: boolean }[]; profiles: Record<string, { isPublic: boolean }> };
      const s = b.services.find((x) => x.id === serviceId && x.active);
      if (!s || !b.profiles[s.providerId]?.isPublic || s.providerId === userId) throw new Error('that provider is not taking bookings');
      const t0 = today();
      const max = new Date(from); max.setDate(max.getDate() + 60);
      if (from < t0 || to < from || new Date(to) > max) throw new Error('pick dates from today, up to 60 days apart');
      const t = getT(d);
      const existing = t.waitlist.find((w) => w.clientId === userId && w.serviceId === serviceId);
      if (existing) Object.assign(existing, { fromDate: from, toDate: to, note: note?.trim() || null, openedAt: null });
      else {
        if (t.waitlist.filter((w) => w.clientId === userId && w.toDate >= t0).length >= 5) throw new Error('you can be on 5 waitlists at a time');
        t.waitlist.push({ id: demoId(), providerId: s.providerId, clientId: userId, serviceId, fromDate: from, toDate: to, note: note?.trim() || null, openedAt: null, createdAt: new Date().toISOString() });
      }
    });
  },
  async leaveWaitlist(userId, id) {
    await updateDemo((d) => { const t = getT(d); t.waitlist = t.waitlist.filter((w) => !(w.id === id && (w.clientId === userId || w.providerId === userId))); });
  },
  async revenue(providerId, since) {
    const t = await snap();
    return t.revenue.filter((r) => r.providerId === providerId && r.occurredOn >= since).sort((a, b) => b.occurredOn.localeCompare(a.occurredOn));
  },
  async addRevenue(providerId, e) {
    await updateDemo((d) => {
      getT(d).revenue.push({ id: demoId(), providerId, kind: e.kind, amountCents: e.amountCents, occurredOn: e.occurredOn, note: e.note || null, appointmentId: e.appointmentId ?? null });
    });
  },
  async deleteRevenue(providerId, id) {
    await updateDemo((d) => { const t = getT(d); t.revenue = t.revenue.filter((r) => !(r.id === id && r.providerId === providerId)); });
  },
  async proInterest(userId) {
    return (await snap()).pro[userId] ?? null;
  },
  async setProInterest(userId, plan) {
    await updateDemo((d) => {
      const t = getT(d);
      if (plan) t.pro[userId] = { plan, createdAt: new Date().toISOString() };
      else delete t.pro[userId];
    });
  },
};

export const toolsApi: ProToolsApi = isDemo ? demoTools : supabaseTools;

/** Removes a demo account's provider-tools data (account deletion in demo mode). */
export function deleteDemoTools(d: DemoData, userId: string) {
  const t = getT(d);
  for (const [k, v] of Object.entries(t.extras)) if (v.providerId === userId) delete t.extras[k];
  t.formulas = t.formulas.filter((f) => f.providerId !== userId);
  t.waitlist = t.waitlist.filter((w) => w.clientId !== userId && w.providerId !== userId);
  t.revenue = t.revenue.filter((r) => r.providerId !== userId);
  delete t.pro[userId];
  // Products stay in the shared catalog, as on the server, without the creator.
  for (const p of t.products) if (p.createdBy === userId) p.createdBy = '';
}
export async function demoToolsExport(userId: string) {
  const t = await snap();
  return {
    client_notes: Object.entries(t.extras).filter(([, v]) => v.providerId === userId).map(([id, v]) => ({ provider_client_id: id, private_note: v.privateNote, tags: v.tags, rebook_due_on: v.rebookDueOn })),
    products_added: t.products.filter((p) => p.createdBy === userId),
    formulas: t.formulas.filter((f) => f.providerId === userId),
    waitlists: t.waitlist.filter((w) => w.clientId === userId),
    revenue_entries: t.revenue.filter((r) => r.providerId === userId),
    pro_interest: t.pro[userId] ?? null,
  };
}
