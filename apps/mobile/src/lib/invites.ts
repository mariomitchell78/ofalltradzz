import { getRandomBytes } from 'expo-crypto';
import type { ImportRow } from '@ofalltradzz/schemas';
import { demoDisplayName, isDemo } from './backend';
import { demoId, readDemo, updateDemo } from './demo-db';
import { normalizeCode } from './sharing';
import { supabase } from './supabase';
import { fetchAllPages } from './paging';

export type ProviderClient = { id: string; name: string; email: string | null; phone: string | null; source: 'import' | 'manual' | 'invite' | 'booking'; clientId: string | null; invited: boolean };
export type Accepted = { kind: 'claim' | 'stylist'; inviterName: string | null };
export type Connection = { providerId: string; providerName: string | null; since: string };

export type InvitesApi = {
  list(providerId: string): Promise<ProviderClient[]>;
  importRows(providerId: string, rows: ImportRow[]): Promise<{ inserted: number; skipped: number }>;
  remove(providerId: string, id: string): Promise<void>;
  create(userId: string, kind: 'claim' | 'stylist', providerClientId?: string): Promise<{ code: string; expiresAt: string }>;
  accept(userId: string, code: string, as: 'client' | 'provider'): Promise<Accepted | null>;
  connections(clientId: string): Promise<Connection[]>;
};

const supabaseInvites: InvitesApi = {
  async list(providerId) {
    const [data, inv] = await Promise.all([
      fetchAllPages((a, b) => supabase.from('provider_clients').select('*').eq('provider_id', providerId).order('display_name').order('id').range(a, b)),
      fetchAllPages((a, b) => supabase.from('invites').select('provider_client_id').eq('inviter_id', providerId).eq('kind', 'claim').order('created_at').range(a, b)),
    ]);
    const invited = new Set(inv.map((i) => i.provider_client_id));
    return data.map((r) => ({ id: r.id, name: r.display_name, email: r.email, phone: r.phone, source: r.source, clientId: r.client_id, invited: invited.has(r.id) }));
  },
  async importRows(_p, rows) {
    const { data, error } = await supabase.rpc('provider_import_clients', { p_rows: rows });
    if (error) throw error;
    return data?.[0] ?? { inserted: 0, skipped: rows.length };
  },
  async remove(_p, id) {
    const { error } = await supabase.from('provider_clients').delete().eq('id', id);
    if (error) throw error;
  },
  async create(_u, kind, providerClientId) {
    const { data, error } = await supabase.rpc('create_invite', { p_kind: kind, p_provider_client: providerClientId ?? null });
    if (error || !data?.[0]) throw error ?? new Error('no invite');
    return { code: data[0].code, expiresAt: data[0].expires_at };
  },
  async accept(_u, code) {
    const { data, error } = await supabase.rpc('accept_invite', { p_code: code });
    if (error) throw error;
    return data?.[0] ? { kind: data[0].kind, inviterName: data[0].inviter_name } : null;
  },
  async connections() {
    const { data, error } = await supabase.rpc('client_list_connections');
    if (error) throw error;
    return (data ?? []).map((c) => ({ providerId: c.provider_id, providerName: c.provider_name, since: c.since }));
  },
};

// ---------- Demo ----------
type DemoPC = ProviderClient & { providerId: string; createdAt: string };
type DemoInvite = { code: string; kind: 'claim' | 'stylist'; inviterId: string; providerClientId: string | null; expiresAt: string; acceptedBy: string | null };
type DemoInv = { clients: DemoPC[]; invites: DemoInvite[] };
const getI = (d: Record<string, unknown>) => ((d.invites ??= { clients: [], invites: [] }) as DemoInv);
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const code10 = () => Array.from(getRandomBytes(10), (b) => ALPHABET[b % 32]).join('');

const demoInvites: InvitesApi = {
  async list(providerId) {
    const i = getI(structuredClone(await readDemo()));
    return i.clients.filter((c) => c.providerId === providerId).sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ ...c, invited: i.invites.some((x) => x.providerClientId === c.id) }));
  },
  importRows(providerId, rows) {
    return updateDemo((d) => {
      const i = getI(d);
      const emails = new Set(i.clients.filter((c) => c.providerId === providerId && c.email).map((c) => c.email));
      let inserted = 0;
      for (const r of rows.slice(0, 2000)) {
        if (r.email && emails.has(r.email)) continue;
        if (r.email) emails.add(r.email);
        i.clients.push({ id: demoId(), providerId, name: r.name, email: r.email ?? null, phone: r.phone ?? null, source: 'import', clientId: null, invited: false, createdAt: new Date().toISOString() });
        inserted++;
      }
      return { inserted, skipped: rows.length - inserted };
    });
  },
  remove(providerId, id) {
    return updateDemo((d) => { const i = getI(d); i.clients = i.clients.filter((c) => !(c.id === id && c.providerId === providerId)); });
  },
  create(userId, kind, providerClientId) {
    return updateDemo((d) => {
      const i = getI(d);
      if (kind === 'claim' && !i.clients.some((c) => c.id === providerClientId && c.providerId === userId)) throw new Error('client not found');
      const code = code10();
      const expiresAt = new Date(Date.now() + 30 * 24 * 3600_000).toISOString();
      i.invites.push({ code, kind, inviterId: userId, providerClientId: providerClientId ?? null, expiresAt, acceptedBy: null });
      return { code, expiresAt };
    });
  },
  async accept(userId, raw, as) {
    const code = normalizeCode(raw);
    const r = await updateDemo((d) => {
      const i = getI(d);
      const inv = i.invites.find((x) => x.code === code);
      if (!inv || inv.acceptedBy || inv.expiresAt <= new Date().toISOString() || inv.inviterId === userId) return null;
      if (inv.kind === 'claim' && as !== 'client') throw new Error('sign in as a client to accept this invite');
      if (inv.kind === 'stylist' && as !== 'provider') throw new Error('sign in as a provider to accept this invite');
      if (inv.kind === 'claim') {
        const pc = i.clients.find((c) => c.id === inv.providerClientId);
        if (pc && !i.clients.some((c) => c.providerId === inv.inviterId && c.clientId === userId)) pc.clientId = userId;
      } else if (!i.clients.some((c) => c.providerId === userId && c.clientId === inv.inviterId)) {
        i.clients.push({ id: demoId(), providerId: userId, name: 'Client', email: null, phone: null, source: 'invite', clientId: inv.inviterId, invited: false, createdAt: new Date().toISOString() });
      }
      inv.acceptedBy = userId;
      return inv;
    });
    if (!r) return null;
    const name = await demoDisplayName(r.inviterId);
    if (r.kind === 'stylist') {
      await updateDemo((d) => { const c = getI(d).clients.find((x) => x.providerId === userId && x.clientId === r.inviterId && x.name === 'Client'); if (c) c.name = name ?? 'Client'; });
    }
    return { kind: r.kind, inviterName: name };
  },
  async connections(clientId) {
    const i = getI(structuredClone(await readDemo()));
    const mine = i.clients.filter((c) => c.clientId === clientId);
    return Promise.all(mine.map(async (c) => ({ providerId: c.providerId, providerName: await demoDisplayName(c.providerId), since: c.createdAt })));
  },
};

export const invitesApi: InvitesApi = isDemo ? demoInvites : supabaseInvites;

export function inviteMessage(kind: 'claim' | 'stylist', from: string, code: string) {
  const pretty = `${code.slice(0, 5)}-${code.slice(5)}`;
  return kind === 'claim'
    ? `${from} invited you to OFALLTRADZZ, the beauty record that follows you. Open the app, choose "I have an invite code" and enter ${pretty}. The code works for 30 days.`
    : `${from} wants you as their stylist on OFALLTRADZZ. In the provider app, go to Clients, "Enter an invite code" and type ${pretty}. The code works for 30 days.`;
}
