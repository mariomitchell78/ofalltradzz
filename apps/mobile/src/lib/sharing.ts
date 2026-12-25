import { getRandomBytes } from 'expo-crypto';
import type { RecordSectionKey } from '@ofalltradzz/schemas';
import { isDemo, demoDisplayName } from './backend';
import { demoId, readDemo, updateDemo } from './demo-db';
import { demoCurrentEntries, type RecordEntry } from './record';
import { supabase } from './supabase';

export type ShareDuration = 'visit' | '30d' | 'until_revoked';
export const durationLabel: Record<ShareDuration, string> = { visit: 'This visit (12 hours)', '30d': '30 days', until_revoked: 'Until I turn it off' };

export type IssuedCode = { code: string; expiresAt: string };
export type Redeemed = { grantId: string; clientName: string | null; sections: RecordSectionKey[]; expiresAt: string | null };
export type Grant = {
  id: string;
  otherId: string;
  otherName: string | null;
  sections: RecordSectionKey[];
  includePhotos: boolean;
  duration: ShareDuration;
  startsAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  isActive: boolean;
  viewCount?: number;
  lastViewedAt?: string | null;
  /** Client lists only: the booking this share was made for. Null for a share code. */
  appointmentId?: string | null;
  visit?: { service: string; startsAt: string } | null;
};
/** 'revoke' is the client turning access off. The 'revoke_visit_*' actions are automatic, and 'revoke_replaced' closed an extra copy of a share. */
export type AccessAction = 'redeem' | 'share_booking' | 'view_record' | 'view_photos' | 'add_note' | 'revoke' | 'revoke_visit_cancelled' | 'revoke_visit_declined' | 'revoke_replaced';
export type AccessLogItem = { id: string; grantId: string | null; providerName: string | null; action: AccessAction; sections: RecordSectionKey[]; at: string };

/**
 * What a provider can see right now, split by where the permission came from: shared for
 * this appointment, or already allowed by a share code or another visit.
 */
export function providerAccess(grants: Grant[], providerId: string, appointmentId?: string) {
  const live = grants.filter((g) => g.isActive && g.otherId === providerId);
  const forVisit = appointmentId ? live.find((g) => g.appointmentId === appointmentId) : undefined;
  return { forVisit, earlier: live.filter((g) => g !== forVisit) };
}

/** The booking a record share rides on (see public.share_record_for_booking). */
export type BookingRef = { id: string; providerId: string; endsAt: string };
/** A booking's share lasts until 12 hours after the visit. */
export const BOOKING_SHARE_HOURS = 12;

export type SharingApi = {
  shareForBooking(clientId: string, booking: BookingRef, sections: RecordSectionKey[], includePhotos: boolean): Promise<string>;
  issue(clientId: string, sections: RecordSectionKey[], includePhotos: boolean, duration: ShareDuration): Promise<IssuedCode>;
  redeem(providerId: string, code: string): Promise<Redeemed | null>;
  providerGrants(providerId: string): Promise<Grant[]>;
  providerRead(providerId: string, grantId: string): Promise<RecordEntry[]>;
  clientGrants(clientId: string): Promise<Grant[]>;
  revoke(clientId: string, grantId: string): Promise<void>;
  accessLog(clientId: string): Promise<AccessLogItem[]>;
};

/** Same normalization as public.normalize_share_code. */
export const normalizeCode = (s: string) => s.replace(/[^0-9A-Za-z]/g, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
export const formatCode = (c: string) => `${c.slice(0, 5)}-${c.slice(5)}`;
/** Codes arrive from the QR as ofalltradzz://share/<code> or as the bare code. */
export const codeFromScan = (data: string) => normalizeCode(data.replace(/^ofalltradzz:\/\/share\//i, ''));
export const shareUrl = (code: string) => `ofalltradzz://share/${code}`;

// ---------- Supabase ----------
const supabaseSharing: SharingApi = {
  async shareForBooking(_c, booking, sections, includePhotos) {
    const { data, error } = await supabase.rpc('share_record_for_booking', { p_appointment: booking.id, p_sections: sections, p_include_photos: includePhotos });
    if (error) throw error;
    return data;
  },
  async issue(_c, sections, includePhotos, duration) {
    const { data, error } = await supabase.rpc('issue_share_code', { p_sections: sections, p_include_photos: includePhotos, p_duration: duration });
    if (error || !data?.[0]) throw error ?? new Error('no code');
    return { code: data[0].code, expiresAt: data[0].expires_at };
  },
  async redeem(_p, code) {
    const { data, error } = await supabase.rpc('redeem_share_code', { p_code: code });
    if (error) throw error;
    const r = data?.[0];
    return r ? { grantId: r.grant_id, clientName: r.client_name, sections: r.sections, expiresAt: r.expires_at } : null;
  },
  async providerGrants() {
    const { data, error } = await supabase.rpc('provider_list_grants');
    if (error) throw error;
    return (data ?? []).map((g) => ({ id: g.grant_id, otherId: g.client_id, otherName: g.client_name, sections: g.sections ?? [], includePhotos: g.include_photos, duration: g.duration, startsAt: g.starts_at, expiresAt: g.expires_at, revokedAt: g.revoked_at, isActive: g.is_active }));
  },
  async providerRead(providerId, grantId) {
    const { data, error } = await supabase.rpc('provider_read_record', { p_grant: grantId });
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.entry_id, clientId: '', section: r.section_key, kind: r.kind, authorRole: r.author_role, source: r.source, version: r.version, data: r.data as RecordEntry['data'], note: r.note, updatedAt: r.updated_at, authorId: r.is_mine ? providerId : null }));
  },
  async clientGrants() {
    const { data, error } = await supabase.rpc('client_list_grants');
    if (error) throw error;
    return (data ?? []).map((g) => ({ id: g.grant_id, otherId: g.provider_id, otherName: g.business_name ?? g.provider_name, sections: g.sections ?? [], includePhotos: g.include_photos, duration: g.duration, startsAt: g.starts_at, expiresAt: g.expires_at, revokedAt: g.revoked_at, isActive: g.is_active, viewCount: Number(g.view_count), lastViewedAt: g.last_viewed_at, appointmentId: g.appointment_id, visit: g.visit_service && g.visit_starts_at ? { service: g.visit_service, startsAt: g.visit_starts_at } : null }));
  },
  async revoke(_c, grantId) {
    const { error } = await supabase.rpc('revoke_share_grant', { p_grant: grantId });
    if (error) throw error;
  },
  async accessLog(clientId) {
    const { data, error } = await supabase.rpc('client_access_log');
    if (error) throw error;
    const grants = await this.clientGrants(clientId);
    const names = new Map(grants.map((g) => [g.otherId, g.otherName]));
    return (data ?? []).map((l) => ({ id: String(l.id), grantId: l.grant_id, providerName: l.provider_id ? names.get(l.provider_id) ?? null : null, action: l.action, sections: l.sections, at: l.created_at }));
  },
};

// ---------- Demo: same rules, on the phone ----------
type DemoCode = { code: string; clientId: string; sections: RecordSectionKey[]; includePhotos: boolean; duration: ShareDuration; expiresAt: string; usedAt: string | null };
type DemoGrant = { id: string; clientId: string; providerId: string; sections: RecordSectionKey[]; includePhotos: boolean; duration: ShareDuration; startsAt: string; expiresAt: string | null; revokedAt: string | null; appointmentId?: string | null };
type DemoLog = { id: string; grantId: string; clientId: string; providerId: string; action: AccessLogItem['action']; sections: RecordSectionKey[]; at: string };
type DemoSharing = { codes: DemoCode[]; grants: DemoGrant[]; logs: DemoLog[] };
const getS = (d: Record<string, unknown>) => ((d.sharing ??= { codes: [], grants: [], logs: [] }) as DemoSharing);
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const active = (g: DemoGrant) => !g.revokedAt && (!g.expiresAt || g.expiresAt > new Date().toISOString());
const newCode = () => {
  const bytes = getRandomBytes(10);
  return Array.from(bytes, (b) => ALPHABET[b % 32]).join('');
};

/**
 * Demo twin of the appointments_sync_booking_share trigger: a booking's share ends
 * when the visit is cancelled or declined, and follows the visit when it moves.
 */
export function demoSyncBookingShare(d: Record<string, unknown>, a: { id: string; status: string; endsAt: string }) {
  const s = getS(d);
  const now = new Date().toISOString();
  for (const g of s.grants) {
    if (g.appointmentId !== a.id || g.revokedAt) continue;
    if (a.status === 'cancelled' || a.status === 'declined') {
      g.revokedAt = now;
      s.logs.push({ id: demoId(), grantId: g.id, clientId: g.clientId, providerId: g.providerId, action: a.status === 'cancelled' ? 'revoke_visit_cancelled' : 'revoke_visit_declined', sections: [], at: now });
    } else {
      g.expiresAt = new Date(Date.parse(a.endsAt) + BOOKING_SHARE_HOURS * 3600_000).toISOString();
    }
  }
}

const demoSharing: SharingApi = {
  shareForBooking(clientId, booking, sections, includePhotos) {
    return updateDemo((d) => {
      const picked = [...new Set(sections)];
      if (picked.length === 0) throw new Error('pick at least one section to share');
      if (Date.parse(booking.endsAt) <= Date.now()) throw new Error('only an upcoming booking can carry your record');
      const s = getS(d);
      const expiresAt = new Date(Date.parse(booking.endsAt) + BOOKING_SHARE_HOURS * 3600_000).toISOString();
      let g = s.grants.find((x) => x.appointmentId === booking.id && x.clientId === clientId && !x.revokedAt);
      if (g) Object.assign(g, { sections: picked, includePhotos, expiresAt });
      else {
        g = { id: demoId(), clientId, providerId: booking.providerId, sections: picked, includePhotos, duration: 'visit', startsAt: new Date().toISOString(), expiresAt, revokedAt: null, appointmentId: booking.id };
        s.grants.push(g);
      }
      s.logs.push({ id: demoId(), grantId: g.id, clientId, providerId: booking.providerId, action: 'share_booking', sections: picked, at: new Date().toISOString() });
      return g.id;
    });
  },
  issue(clientId, sections, includePhotos, duration) {
    return updateDemo((d) => {
      const s = getS(d);
      const code = newCode();
      const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
      s.codes = s.codes.filter((c) => c.expiresAt > new Date().toISOString()); // keep the file small
      s.codes.push({ code, clientId, sections, includePhotos, duration, expiresAt, usedAt: null });
      return { code, expiresAt };
    });
  },
  async redeem(providerId, raw) {
    const code = normalizeCode(raw);
    const r = await updateDemo((d) => {
      const s = getS(d);
      const c = s.codes.find((x) => x.code === code);
      if (!c || c.usedAt || c.expiresAt <= new Date().toISOString()) return null;
      c.usedAt = new Date().toISOString();
      const hours = c.duration === 'visit' ? 12 : c.duration === '30d' ? 24 * 30 : null;
      const g: DemoGrant = { id: demoId(), clientId: c.clientId, providerId, sections: c.sections, includePhotos: c.includePhotos, duration: c.duration, startsAt: c.usedAt, expiresAt: hours ? new Date(Date.now() + hours * 3600_000).toISOString() : null, revokedAt: null };
      s.grants.push(g);
      s.logs.push({ id: demoId(), grantId: g.id, clientId: g.clientId, providerId, action: 'redeem', sections: g.sections, at: c.usedAt });
      return g;
    });
    return r ? { grantId: r.id, clientName: await demoDisplayName(r.clientId), sections: r.sections, expiresAt: r.expiresAt } : null;
  },
  async providerGrants(providerId) {
    const s = getS(structuredClone(await readDemo()));
    const mine = s.grants.filter((g) => g.providerId === providerId).reverse();
    return Promise.all(mine.map(async (g) => ({ id: g.id, otherId: g.clientId, otherName: await demoDisplayName(g.clientId), sections: g.sections, includePhotos: g.includePhotos, duration: g.duration, startsAt: g.startsAt, expiresAt: g.expiresAt, revokedAt: g.revokedAt, isActive: active(g) })));
  },
  async providerRead(providerId, grantId) {
    const g = await updateDemo((d) => {
      const s = getS(d);
      const g = s.grants.find((x) => x.id === grantId && x.providerId === providerId);
      if (!g || !active(g)) return null;
      s.logs.push({ id: demoId(), grantId, clientId: g.clientId, providerId, action: 'view_record', sections: g.sections, at: new Date().toISOString() });
      return g;
    });
    if (!g) throw new Error('this record is no longer shared with you');
    const entries = await demoCurrentEntries(g.clientId);
    return entries.filter((e) => g.sections.includes(e.section)).sort((a, b) => Number(b.section === 'sensitivities') - Number(a.section === 'sensitivities'));
  },
  async clientGrants(clientId) {
    const d = structuredClone(await readDemo());
    const s = getS(d);
    const appts = (d.booking as { appts?: { id: string; serviceName: string; startsAt: string }[] } | undefined)?.appts ?? [];
    const mine = s.grants.filter((g) => g.clientId === clientId).reverse();
    return Promise.all(mine.map(async (g) => {
      const views = s.logs.filter((l) => l.grantId === g.id && l.action === 'view_record');
      const visit = appts.find((a) => a.id === g.appointmentId);
      return { id: g.id, otherId: g.providerId, otherName: await demoDisplayName(g.providerId), sections: g.sections, includePhotos: g.includePhotos, duration: g.duration, startsAt: g.startsAt, expiresAt: g.expiresAt, revokedAt: g.revokedAt, isActive: active(g), viewCount: views.length, lastViewedAt: views.at(-1)?.at ?? null, appointmentId: g.appointmentId ?? null, visit: visit ? { service: visit.serviceName, startsAt: visit.startsAt } : null };
    }));
  },
  revoke(clientId, grantId) {
    return updateDemo((d) => {
      const s = getS(d);
      const g = s.grants.find((x) => x.id === grantId && x.clientId === clientId && !x.revokedAt);
      if (!g) throw new Error('grant not found');
      g.revokedAt = new Date().toISOString();
      s.logs.push({ id: demoId(), grantId, clientId, providerId: g.providerId, action: 'revoke', sections: [], at: g.revokedAt });
    });
  },
  async accessLog(clientId) {
    const s = getS(structuredClone(await readDemo()));
    const logs = s.logs.filter((l) => l.clientId === clientId).reverse();
    return Promise.all(logs.map(async (l) => ({ id: l.id, grantId: l.grantId, providerName: await demoDisplayName(l.providerId), action: l.action, sections: l.sections, at: l.at })));
  },
};

export const sharingApi: SharingApi = isDemo ? demoSharing : supabaseSharing;
