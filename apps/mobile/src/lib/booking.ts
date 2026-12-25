import { deviceTimeZone, generateSlots, type HoursBlock, type RecordSectionKey } from '@ofalltradzz/schemas';
import type { AppointmentStatus } from '@ofalltradzz/api';
import { demoDisplayName, isDemo } from './backend';
import { isQaBuild, SAMPLE_PROVIDER_IDS } from './build-info';
import { demoId, readDemo, updateDemo, type DemoData } from './demo-db';
import { supabase } from './supabase';
import { demoRewardReferral } from './growth';
import { demoSyncBookingShare } from './sharing';
import { fetchAllPages } from './paging';

export type { AppointmentStatus };
export type ProviderProfile = {
  userId: string;
  businessName: string | null;
  bio: string | null;
  city: string | null;
  region: string | null;
  specialties: RecordSectionKey[];
  cancellationPolicy: string | null;
  timezone: string;
  instantBook: boolean;
  minNoticeMinutes: number;
  bookingWindowDays: number;
  isPublic: boolean;
  verified: boolean;
  handle: string | null;
  startedYear: number | null;
  /** Instagram username for the portfolio link (no @, no URL). */
  instagramHandle?: string | null;
  /** Provider theme key for their profile and booking page (see @ofalltradzz/tokens providerThemes). */
  theme?: string | null;
};
export type ProfilePatch = Partial<Omit<ProviderProfile, 'userId' | 'verified'>>;
export type Service = {
  id: string;
  providerId: string;
  name: string;
  description: string | null;
  category: RecordSectionKey | null;
  durationMinutes: number;
  bufferMinutes: number;
  priceCents: number | null;
  priceFrom: boolean;
  /** Top of a price range, when the price varies. */
  priceMaxCents?: number | null;
  /** The time is a minimum (shown as "2 hr+"). */
  durationVaries?: boolean;
  active: boolean;
  sort: number;
  /** Shown to booked clients under "Before you go". */
  prepNote?: string | null;
};
export type ServiceDraft = Omit<Service, 'id' | 'providerId' | 'sort' | 'active'> & { id?: string; active?: boolean };
export type TimeOff = { id: string; startsAt: string; endsAt: string; note: string | null };
export type Slot = { start: string; end: string };
export type Appointment = {
  id: string;
  providerId: string;
  providerName: string;
  clientId: string | null;
  providerClientId: string | null;
  clientName: string;
  serviceId: string | null;
  serviceName: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  clientNote: string | null;
  cancelReason: string | null;
  cancelledBy: string | null;
  priceCents: number | null;
  /** Set while the client has not answered a new time from the provider: the time they last agreed to. */
  movedFrom?: string | null;
  /** The business time zone. Visit days and times are shown in it. */
  timezone: string;
};
export type HistoryItem = { status: AppointmentStatus; startsAt: string; at: string; byMe: boolean; note: string | null };
export type DirectoryEntry = ProviderProfile & { name: string; serviceCount: number; minPriceCents: number | null };

export type BookingApi = {
  getProfile(providerId: string): Promise<ProviderProfile | null>;
  findByHandle(handle: string): Promise<ProviderProfile | null>;
  saveProfile(providerId: string, patch: ProfilePatch): Promise<void>;
  listServices(providerId: string, includeInactive?: boolean): Promise<Service[]>;
  saveService(providerId: string, s: ServiceDraft): Promise<void>;
  deleteService(providerId: string, id: string): Promise<void>;
  getHours(providerId: string): Promise<HoursBlock[]>;
  /** Hours belong to a time zone the provider chose, never to the phone they are saved from. */
  setHours(providerId: string, blocks: HoursBlock[], timezone: string): Promise<void>;
  listTimeOff(providerId: string): Promise<TimeOff[]>;
  addTimeOff(providerId: string, startsAt: string, endsAt: string, note: string | null): Promise<void>;
  removeTimeOff(providerId: string, id: string): Promise<void>;
  slots(serviceId: string, from: Date, days: number, ignore?: string): Promise<Slot[]>;
  directory(): Promise<DirectoryEntry[]>;
  request(userId: string, serviceId: string, startsAt: string, note: string | null): Promise<Appointment>;
  providerBook(providerId: string, providerClientId: string, serviceId: string, startsAt: string, note: string | null): Promise<Appointment>;
  respond(userId: string, id: string, accept: boolean): Promise<void>;
  cancel(userId: string, id: string, reason: string | null): Promise<void>;
  reschedule(userId: string, id: string, startsAt: string): Promise<void>;
  /** The client says a time the provider moved the visit to works. `startsAt` is the time they saw. */
  acceptNewTime(userId: string, id: string, startsAt: string): Promise<void>;
  finish(userId: string, id: string, status: 'completed' | 'no_show'): Promise<void>;
  list(userId: string, as: 'client' | 'provider'): Promise<Appointment[]>;
  /** One visit. Null when it does not exist or belongs to other people: the database does not say which. */
  get(userId: string, id: string): Promise<Appointment | null>;
  /** Lifetime totals per client key (provider_client_id, else client_id, else appointment id). */
  clientStats(providerId: string): Promise<Record<string, ClientStats>>;
  history(userId: string, id: string): Promise<HistoryItem[]>;
};

/** Turns database errors into words people can act on. */
export function bookingErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (m.includes('slot_taken')) return 'That time was just taken. Pick another time.';
  if (m.includes('rate_limited') && m.includes('waiting')) return 'You already have 3 requests waiting with this provider. Wait for an answer first.';
  if (m.includes('rate_limited')) return 'That’s a lot of booking requests today. Try again tomorrow.';
  if (m.includes('not taking bookings') || m.includes('not available')) return 'This provider is not taking bookings right now.';
  if (m.includes('time_changed')) return 'This visit changed again. Check the time shown now.';
  if (m.includes('cannot be cancelled') || m.includes('cannot be moved')) return 'This appointment can no longer be changed.';
  if (m.includes('cannot book yourself')) return 'You cannot book yourself.';
  if (m.includes('sign in as a client')) return 'Switch to your client account to book.';
  if (m.includes('provider_profiles_handle') || m.includes('handle_taken')) return 'That link name is taken. Try another.';
  return `Something went wrong. Please try again. (${m})`;
}

// ---------- Supabase ----------
type ProfileRow = { user_id: string; business_name: string | null; bio: string | null; city: string | null; region: string | null; specialties: RecordSectionKey[]; cancellation_policy: string | null; timezone: string; instant_book: boolean; min_notice_minutes: number; booking_window_days: number; is_public: boolean; verified_at: string | null; handle: string | null; started_year?: number | null; instagram_handle?: string | null; theme?: string | null };
/** Public profile columns. The studio address is not readable directly (see appointment_details). */
export type ClientStats = { visits: number; noShows: number; firstAt: string | null; lastCompletedAt: string | null };
export const apptClientKey = (a: { providerClientId: string | null; clientId: string | null; id: string }) => a.providerClientId ?? a.clientId ?? a.id;

/** How far back appointment lists reach. Older visits still count in provider_client_stats. */
export const APPT_HISTORY_DAYS = 550;

const PROFILE_COLS = 'user_id, business_name, bio, city, region, specialties, cancellation_policy, timezone, instant_book, min_notice_minutes, booking_window_days, is_public, verified_at, handle, started_year, instagram_handle, theme';
const fromProfile = (r: ProfileRow): ProviderProfile => ({
  userId: r.user_id, businessName: r.business_name, bio: r.bio, city: r.city, region: r.region, specialties: r.specialties ?? [],
  cancellationPolicy: r.cancellation_policy, timezone: r.timezone, instantBook: r.instant_book, minNoticeMinutes: r.min_notice_minutes,
  bookingWindowDays: r.booking_window_days, isPublic: r.is_public, verified: !!r.verified_at, handle: r.handle ?? null, startedYear: r.started_year ?? null,
  instagramHandle: r.instagram_handle ?? null, theme: r.theme ?? 'teal',
});
type ServiceRow = { id: string; provider_id: string; name: string; description: string | null; category: RecordSectionKey | null; duration_minutes: number; buffer_minutes: number; price_cents: number | null; price_from: boolean; active: boolean; sort: number; prep_note?: string | null; price_max_cents?: number | null; duration_varies?: boolean };
const fromService = (r: ServiceRow): Service => ({
  id: r.id, providerId: r.provider_id, name: r.name, description: r.description, category: r.category, durationMinutes: r.duration_minutes,
  bufferMinutes: r.buffer_minutes, priceCents: r.price_cents, priceFrom: r.price_from, active: r.active, sort: r.sort, prepNote: r.prep_note ?? null,
  priceMaxCents: r.price_max_cents ?? null, durationVaries: !!r.duration_varies,
});
type ApptRow = { id: string; provider_id: string; client_id: string | null; provider_client_id: string | null; client_name: string; service_id: string | null; service_name: string; starts_at: string; ends_at: string; status: AppointmentStatus; client_note: string | null; cancel_reason: string | null; cancelled_by: string | null; price_cents?: number | null; moved_from?: string | null };
const fromAppt = (r: ApptRow, person?: { provider_name: string; provider_timezone: string }): Appointment => ({
  id: r.id, providerId: r.provider_id, providerName: person?.provider_name ?? 'Provider', clientId: r.client_id, providerClientId: r.provider_client_id, clientName: r.client_name,
  serviceId: r.service_id, serviceName: r.service_name, startsAt: r.starts_at, endsAt: r.ends_at, status: r.status,
  clientNote: r.client_note, cancelReason: r.cancel_reason, cancelledBy: r.cancelled_by, priceCents: r.price_cents ?? null, movedFrom: r.moved_from ?? null, timezone: person?.provider_timezone ?? deviceTimeZone(),
});
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

const supabaseBooking: BookingApi = {
  async findByHandle(handle) {
    const r = check(await supabase.from('provider_profiles').select(PROFILE_COLS).eq('handle', handle.toLowerCase()).maybeSingle());
    return r ? fromProfile(r as ProfileRow) : null;
  },
  async getProfile(providerId) {
    const r = check(await supabase.from('provider_profiles').select(PROFILE_COLS).eq('user_id', providerId).maybeSingle());
    return r ? fromProfile(r as ProfileRow) : null;
  },
  async saveProfile(providerId, p) {
    const row = {
      business_name: p.businessName, bio: p.bio, city: p.city, region: p.region, specialties: p.specialties,
      cancellation_policy: p.cancellationPolicy, timezone: p.timezone, instant_book: p.instantBook,
      min_notice_minutes: p.minNoticeMinutes, booking_window_days: p.bookingWindowDays, is_public: p.isPublic, handle: p.handle, started_year: p.startedYear, instagram_handle: p.instagramHandle, theme: p.theme ?? undefined,
    };
    const clean = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined)) as typeof row;
    check(await supabase.from('provider_profiles').update(clean).eq('user_id', providerId));
  },
  async listServices(providerId, includeInactive) {
    let q = supabase.from('services').select('*').eq('provider_id', providerId).order('sort').order('created_at');
    if (!includeInactive) q = q.eq('active', true);
    return (check(await q) ?? []).map((r) => fromService(r as ServiceRow));
  },
  async saveService(providerId, s) {
    const row = { name: s.name, description: s.description, category: s.category, duration_minutes: s.durationMinutes, buffer_minutes: s.bufferMinutes, price_cents: s.priceCents, price_from: s.priceFrom, price_max_cents: s.priceMaxCents ?? null, duration_varies: s.durationVaries ?? false, active: s.active ?? true, ...(s.prepNote !== undefined ? { prep_note: s.prepNote } : {}) };
    if (s.id) check(await supabase.from('services').update({ ...row, updated_at: new Date().toISOString() }).eq('id', s.id));
    else check(await supabase.from('services').insert({ ...row, provider_id: providerId }));
  },
  async deleteService(_p, id) {
    check(await supabase.from('services').delete().eq('id', id));
  },
  async getHours(providerId) {
    const rows = check(await supabase.from('availability_rules').select('*').eq('provider_id', providerId).order('weekday').order('start_time')) ?? [];
    return rows.map((r) => ({ weekday: r.weekday, start: r.start_time.slice(0, 5), end: r.end_time.slice(0, 5) }));
  },
  async setHours(providerId, blocks, timezone) {
    check(await supabase.from('provider_profiles').update({ timezone }).eq('user_id', providerId));
    check(await supabase.rpc('set_weekly_hours', { p_rules: blocks }));
  },
  async listTimeOff(providerId) {
    const rows = check(await supabase.from('time_off').select('*').eq('provider_id', providerId).gte('ends_at', new Date().toISOString()).order('starts_at')) ?? [];
    return rows.map((r) => ({ id: r.id, startsAt: r.starts_at, endsAt: r.ends_at, note: r.note }));
  },
  async addTimeOff(providerId, startsAt, endsAt, note) {
    check(await supabase.from('time_off').insert({ provider_id: providerId, starts_at: startsAt, ends_at: endsAt, note }));
  },
  async removeTimeOff(_p, id) {
    check(await supabase.from('time_off').delete().eq('id', id));
  },
  async slots(serviceId, from, days, ignore) {
    const rows = check(await supabase.rpc('bookable_slots', { p_service: serviceId, p_from: ymd(from), p_days: days, p_ignore: ignore ?? null })) ?? [];
    return rows.map((r) => ({ start: r.starts_at, end: r.ends_at }));
  },
  async directory() {
    let q = supabase.from('provider_profiles').select(PROFILE_COLS).eq('is_public', true);
    // Sample providers answer by themselves, so the QA build leaves them out of Discover.
    if (isQaBuild) q = q.not('user_id', 'in', `(${SAMPLE_PROVIDER_IDS.join(',')})`);
    const profiles = (check(await q.limit(200)) ?? []) as ProfileRow[];
    const svc = profiles.length
      ? check(await supabase.from('services').select('provider_id, price_cents').eq('active', true).in('provider_id', profiles.map((r) => r.user_id)).limit(1000)) ?? []
      : [];
    return profiles.map((r) => {
      const p = fromProfile(r as ProfileRow);
      const mine = svc.filter((s) => s.provider_id === p.userId);
      const prices = mine.map((s) => s.price_cents).filter((x): x is number => x != null);
      return { ...p, name: p.businessName ?? 'Provider', serviceCount: mine.length, minPriceCents: prices.length ? Math.min(...prices) : null };
    });
  },
  async request(_u, serviceId, startsAt, note) {
    return fromAppt(check(await supabase.rpc('request_booking', { p_service: serviceId, p_starts_at: startsAt, p_note: note })) as ApptRow);
  },
  async providerBook(_p, pcId, serviceId, startsAt, note) {
    return fromAppt(check(await supabase.rpc('provider_book', { p_provider_client: pcId, p_service: serviceId, p_starts_at: startsAt, p_note: note })) as ApptRow);
  },
  async respond(_u, id, accept) {
    check(await supabase.rpc('respond_booking', { p_id: id, p_accept: accept }));
  },
  async cancel(_u, id, reason) {
    check(await supabase.rpc('cancel_booking', { p_id: id, p_reason: reason }));
  },
  async reschedule(_u, id, startsAt) {
    check(await supabase.rpc('reschedule_booking', { p_id: id, p_starts_at: startsAt }));
  },
  async acceptNewTime(_u, id, startsAt) {
    check(await supabase.rpc('accept_new_time', { p_appointment: id, p_starts_at: startsAt }));
  },
  async finish(_u, id, status) {
    check(await supabase.rpc('finish_booking', { p_id: id, p_status: status }));
  },
  async list(userId, as) {
    // Recent history plus everything ahead. Lifetime counts per client come from provider_client_stats.
    const since = new Date(Date.now() - APPT_HISTORY_DAYS * 86_400_000).toISOString();
    const rows = (await fetchAllPages((a, b) => supabase.from('appointments').select('*')
      .eq(as === 'client' ? 'client_id' : 'provider_id', userId).gte('starts_at', since).order('starts_at').order('id').range(a, b))) as ApptRow[];
    if (!rows.length) return [];
    const people = [];
    for (let i = 0; i < rows.length; i += 1000) {
      people.push(...(check(await supabase.rpc('appointment_people', { p_ids: rows.slice(i, i + 1000).map((r) => r.id) })) ?? []));
    }
    const byId = new Map(people.map((p) => [p.appointment_id, p]));
    return rows.map((r) => fromAppt(r, byId.get(r.id)));
  },
  async get(_u, id) {
    const r = await supabase.from('appointments').select('*').eq('id', id).maybeSingle();
    if (r.error?.code === '22P02') return null; // the link holds something that is not an id
    const row = check(r) as ApptRow | null;
    if (!row) return null;
    return fromAppt(row, (check(await supabase.rpc('appointment_people', { p_ids: [id] })) ?? [])[0]);
  },
  async clientStats() {
    const rows = await fetchAllPages((a, b) => supabase.rpc('provider_client_stats').order('client_key').range(a, b));
    return Object.fromEntries(rows.map((r) => [r.client_key, { visits: r.visits, noShows: r.no_shows, firstAt: r.first_at, lastCompletedAt: r.last_completed_at }]));
  },
  async history(userId, id) {
    const rows = check(await supabase.from('appointment_status_history').select('*').eq('appointment_id', id).order('id')) ?? [];
    return rows.map((r) => ({ status: r.status, startsAt: r.starts_at, at: r.created_at, byMe: r.changed_by === userId, note: r.note }));
  },
};

// ---------- Demo ----------
type DemoAppt = Omit<Appointment, 'timezone'> & { blockedUntil: string; createdAt: string; createdBy?: string };
type DemoHist = { appointmentId: string; status: AppointmentStatus; startsAt: string; at: string; by: string; note: string | null };
type DemoBooking = { profiles: Record<string, ProviderProfile>; services: Service[]; hours: Record<string, HoursBlock[]>; timeOff: (TimeOff & { providerId: string })[]; appts: DemoAppt[]; history: DemoHist[] };
const getB = (d: DemoData) => ((d.booking ??= { profiles: {}, services: [], hours: {}, timeOff: [], appts: [], history: [] }) as DemoBooking);
const defaultProfile = (userId: string): ProviderProfile => ({
  userId, businessName: null, bio: null, city: null, region: null, specialties: [], cancellationPolicy: null,
  timezone: deviceTimeZone(), instantBook: false,
  minNoticeMinutes: 120, bookingWindowDays: 60, isPublic: false, verified: false, handle: null, startedYear: null,
});
const live = (a: DemoAppt) => a.status === 'pending' || a.status === 'confirmed';
const overlaps = (b: DemoBooking, providerId: string, start: number, block: number, ignore?: string) =>
  b.appts.some((a) => a.providerId === providerId && live(a) && a.id !== ignore && new Date(a.startsAt).getTime() < block && start < new Date(a.blockedUntil).getTime());
function demoSlots(b: DemoBooking, s: Service, from: Date, days: number, ignore?: string, now = new Date()) {
  const p = b.profiles[s.providerId] ?? defaultProfile(s.providerId);
  const busy = [
    ...b.appts.filter((a) => a.providerId === s.providerId && live(a) && a.id !== ignore).map((a) => ({ start: new Date(a.startsAt), end: new Date(a.blockedUntil) })),
    // Time off blocks the service time itself; widen by the buffer so generateSlots' buffer check doesn't skip valid ends.
    ...b.timeOff.filter((t) => t.providerId === s.providerId).map((t) => ({ start: new Date(new Date(t.startsAt).getTime() - s.bufferMinutes * 60_000), end: new Date(t.endsAt) })),
  ];
  return generateSlots({ hours: b.hours[s.providerId] ?? [], durationMinutes: s.durationMinutes, bufferMinutes: s.bufferMinutes, busy, from, days, timeZone: p.timezone, minNoticeMinutes: p.minNoticeMinutes, windowDays: p.bookingWindowDays, now });
}
const withName = async (a: DemoAppt, profiles: Record<string, ProviderProfile>): Promise<Appointment> => {
  const { blockedUntil: _b, createdAt: _c, ...rest } = a;
  return { ...rest, providerName: profiles[a.providerId]?.businessName ?? (await demoDisplayName(a.providerId)) ?? 'Provider', timezone: profiles[a.providerId]?.timezone ?? deviceTimeZone() };
};
const err = (m: string) => new Error(m);
function pushHist(b: DemoBooking, a: DemoAppt, by: string) {
  b.history.push({ appointmentId: a.id, status: a.status, startsAt: a.startsAt, at: new Date().toISOString(), by, note: a.cancelReason });
}
function addToClientList(d: DemoData, providerId: string, clientId: string, name: string): string {
  const inv = (d.invites ??= { clients: [], invites: [] }) as { clients: { id: string; providerId: string; clientId: string | null; name: string; email: string | null; phone: string | null; source: string; invited: boolean; createdAt: string }[] };
  const found = inv.clients.find((c) => c.providerId === providerId && c.clientId === clientId);
  if (found) return found.id;
  const id = demoId();
  inv.clients.push({ id, providerId, clientId, name, email: null, phone: null, source: 'booking', invited: false, createdAt: new Date().toISOString() });
  return id;
}

/** Mirrors the appointments_waitlist trigger: a freed time tells waiting clients. */
function openWaitlist(d: DemoData, a: DemoAppt) {
  const tools = d.tools as { waitlist?: { providerId: string; clientId: string; fromDate: string; toDate: string; openedAt: string | null }[] } | undefined;
  const day = ymd(new Date(a.startsAt));
  for (const w of tools?.waitlist ?? []) if (w.providerId === a.providerId && w.clientId !== a.clientId && day >= w.fromDate && day <= w.toDate) w.openedAt = new Date().toISOString();
}

const demoBooking: BookingApi = {
  async findByHandle(handle) {
    return Object.values(getB(structuredClone(await readDemo())).profiles).find((p) => p.handle === handle.toLowerCase() && p.isPublic) ?? null;
  },
  async getProfile(providerId) {
    return getB(structuredClone(await readDemo())).profiles[providerId] ?? defaultProfile(providerId);
  },
  async saveProfile(providerId, patch) {
    const wentLive = await updateDemo((d) => {
      const b = getB(d);
      const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
      if (patch.handle && Object.values(b.profiles).some((p) => p.userId !== providerId && p.handle === patch.handle)) throw err('handle_taken');
      const was = !!b.profiles[providerId]?.isPublic;
      b.profiles[providerId] = { ...(b.profiles[providerId] ?? defaultProfile(providerId)), ...clean };
      return !was && !!b.profiles[providerId].isPublic;
    });
    // Same as the server trigger: going live rewards a pending referral.
    if (wentLive) await demoRewardReferral(providerId);
  },
  async listServices(providerId, includeInactive) {
    return getB(structuredClone(await readDemo())).services.filter((s) => s.providerId === providerId && (includeInactive || s.active)).sort((a, b) => a.sort - b.sort);
  },
  async saveService(providerId, s) {
    await updateDemo((d) => {
      const b = getB(d);
      if (s.id) {
        const i = b.services.findIndex((x) => x.id === s.id && x.providerId === providerId);
        if (i < 0) throw err('not found');
        b.services[i] = { ...b.services[i]!, ...s, id: s.id, active: s.active ?? b.services[i]!.active };
      } else {
        b.services.push({ ...s, id: demoId(), providerId, active: s.active ?? true, sort: b.services.filter((x) => x.providerId === providerId).length });
      }
    });
  },
  async deleteService(providerId, id) {
    await updateDemo((d) => {
      const b = getB(d);
      b.services = b.services.filter((s) => !(s.id === id && s.providerId === providerId));
    });
  },
  async getHours(providerId) {
    return getB(structuredClone(await readDemo())).hours[providerId] ?? [];
  },
  async setHours(providerId, blocks, timezone) {
    await updateDemo((d) => {
      const b = getB(d);
      b.profiles[providerId] = { ...(b.profiles[providerId] ?? defaultProfile(providerId)), timezone };
      b.hours[providerId] = blocks;
    });
  },
  async listTimeOff(providerId) {
    const now = Date.now();
    return getB(structuredClone(await readDemo())).timeOff.filter((t) => t.providerId === providerId && new Date(t.endsAt).getTime() >= now).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  },
  async addTimeOff(providerId, startsAt, endsAt, note) {
    if (startsAt >= endsAt) throw err('time off must end after it starts');
    await updateDemo((d) => {
      getB(d).timeOff.push({ id: demoId(), providerId, startsAt, endsAt, note });
    });
  },
  async removeTimeOff(providerId, id) {
    await updateDemo((d) => {
      const b = getB(d);
      b.timeOff = b.timeOff.filter((t) => !(t.id === id && t.providerId === providerId));
    });
  },
  async slots(serviceId, from, days, ignore) {
    const b = getB(structuredClone(await readDemo()));
    const s = b.services.find((x) => x.id === serviceId && x.active);
    if (!s) return [];
    return demoSlots(b, s, from, days, ignore).map((x) => ({ start: x.start.toISOString(), end: x.end.toISOString() }));
  },
  async directory() {
    const b = getB(structuredClone(await readDemo()));
    const out: DirectoryEntry[] = [];
    for (const p of Object.values(b.profiles).filter((x) => x.isPublic)) {
      const mine = b.services.filter((s) => s.providerId === p.userId && s.active);
      const prices = mine.map((s) => s.priceCents).filter((x): x is number => x != null);
      out.push({ ...p, name: p.businessName ?? (await demoDisplayName(p.userId)) ?? 'Provider', serviceCount: mine.length, minPriceCents: prices.length ? Math.min(...prices) : null });
    }
    return out;
  },
  async request(userId, serviceId, startsAt, note) {
    const name = (await demoDisplayName(userId)) ?? 'Client';
    const a = await updateDemo((d) => {
      const b = getB(d);
      const s = b.services.find((x) => x.id === serviceId && x.active);
      if (!s) throw err('that service is not available');
      if (s.providerId === userId) throw err('you cannot book yourself');
      const p = b.profiles[s.providerId];
      if (!p?.isPublic) throw err('that provider is not taking bookings');
      const blocks = ((d.messaging as { blocks?: { blocker: string; blocked: string }[] } | undefined)?.blocks ?? []);
      if (blocks.some((x) => x.blocker === s.providerId && x.blocked === userId)) throw err('that provider is not taking bookings');
      const ok = demoSlots(b, s, new Date(new Date(startsAt).getTime() - 86_400_000), 3).some((x) => x.start.toISOString() === startsAt);
      if (!ok) throw err('slot_taken');
      const mine = b.appts.filter((x) => x.clientId === userId && x.createdBy === userId);
      const dayAgo = Date.now() - 86_400_000;
      if (mine.filter((x) => new Date(x.createdAt).getTime() > dayAgo).length >= 10) throw err('rate_limited: too many today');
      if (mine.filter((x) => x.providerId === s.providerId && x.status === 'pending' && new Date(x.startsAt).getTime() > Date.now()).length >= 3) {
        throw err('rate_limited: 3 requests waiting');
      }
      const start = new Date(startsAt).getTime();
      const appt: DemoAppt = {
        id: demoId(), providerId: s.providerId, providerName: '', clientId: userId, providerClientId: addToClientList(d, s.providerId, userId, name), clientName: name,
        serviceId: s.id, serviceName: s.name, startsAt, endsAt: new Date(start + s.durationMinutes * 60_000).toISOString(),
        blockedUntil: new Date(start + (s.durationMinutes + s.bufferMinutes) * 60_000).toISOString(), status: p.instantBook ? 'confirmed' : 'pending',
        clientNote: note?.trim() || null, cancelReason: null, cancelledBy: null, priceCents: s.priceCents, createdAt: new Date().toISOString(), createdBy: userId,
      };
      b.appts.push(appt);
      pushHist(b, appt, userId);
      return { appt, profiles: b.profiles };
    });
    return withName(a.appt, a.profiles);
  },
  async providerBook(providerId, pcId, serviceId, startsAt, note) {
    const a = await updateDemo((d) => {
      const b = getB(d);
      const s = b.services.find((x) => x.id === serviceId && x.providerId === providerId);
      if (!s) throw err('that service is not yours');
      const inv = (d.invites ?? { clients: [] }) as { clients: { id: string; providerId: string; clientId: string | null; name: string }[] };
      const pc = inv.clients.find((c) => c.id === pcId && c.providerId === providerId);
      if (!pc) throw err('that client is not on your list');
      const start = new Date(startsAt).getTime();
      const block = start + (s.durationMinutes + s.bufferMinutes) * 60_000;
      if (overlaps(b, providerId, start, block)) throw err('slot_taken');
      const appt: DemoAppt = {
        id: demoId(), providerId, providerName: '', clientId: pc.clientId, providerClientId: pc.id, clientName: pc.name, serviceId: s.id, serviceName: s.name,
        startsAt, endsAt: new Date(start + s.durationMinutes * 60_000).toISOString(), blockedUntil: new Date(block).toISOString(), status: 'confirmed',
        clientNote: note?.trim() || null, cancelReason: null, cancelledBy: null, priceCents: s.priceCents, createdAt: new Date().toISOString(),
      };
      b.appts.push(appt);
      pushHist(b, appt, providerId);
      return { appt, profiles: b.profiles };
    });
    return withName(a.appt, a.profiles);
  },
  async respond(userId, id, accept) {
    await updateDemo((d) => {
      const b = getB(d);
      const a = b.appts.find((x) => x.id === id && x.providerId === userId && x.status === 'pending');
      if (!a) throw err('that request is not waiting on you');
      a.status = accept ? 'confirmed' : 'declined';
      if (!accept) openWaitlist(d, a);
      demoSyncBookingShare(d, a);
      pushHist(b, a, userId);
    });
  },
  async cancel(userId, id, reason) {
    await updateDemo((d) => {
      const b = getB(d);
      const a = b.appts.find((x) => x.id === id && (x.clientId === userId || x.providerId === userId) && live(x) && new Date(x.startsAt).getTime() > Date.now());
      if (!a) throw err('that appointment cannot be cancelled');
      a.status = 'cancelled';
      a.cancelledBy = userId;
      a.cancelReason = reason?.trim() || null;
      openWaitlist(d, a);
      demoSyncBookingShare(d, a);
      pushHist(b, a, userId);
    });
  },
  async reschedule(userId, id, startsAt) {
    await updateDemo((d) => {
      const b = getB(d);
      const a = b.appts.find((x) => x.id === id && (x.clientId === userId || x.providerId === userId) && live(x) && new Date(x.startsAt).getTime() > Date.now());
      if (!a) throw err('that appointment cannot be moved');
      const dur = new Date(a.endsAt).getTime() - new Date(a.startsAt).getTime();
      const buf = new Date(a.blockedUntil).getTime() - new Date(a.endsAt).getTime();
      const start = new Date(startsAt).getTime();
      const isClient = a.clientId === userId && a.providerId !== userId;
      if (isClient) {
        const s = b.services.find((x) => x.id === a.serviceId);
        if (!s || !demoSlots(b, s, new Date(start - 86_400_000), 3, a.id).some((x) => x.start.toISOString() === startsAt)) throw err('slot_taken');
      } else if (overlaps(b, a.providerId, start, start + dur + buf, a.id)) throw err('slot_taken');
      openWaitlist(d, a);
      const agreed = a.movedFrom ?? a.startsAt;
      a.movedFrom = isClient || !a.clientId || agreed === startsAt ? null : agreed;
      // A new time needs a new "I'll be there", as on the server.
      delete (d.visit as { confirmed?: Record<string, string> } | undefined)?.confirmed?.[a.id];
      a.startsAt = startsAt;
      a.endsAt = new Date(start + dur).toISOString();
      a.blockedUntil = new Date(start + dur + buf).toISOString();
      a.status = isClient && !b.profiles[a.providerId]?.instantBook ? 'pending' : 'confirmed';
      demoSyncBookingShare(d, a);
      pushHist(b, a, userId);
    });
  },
  async acceptNewTime(userId, id, startsAt) {
    await updateDemo((d) => {
      const a = getB(d).appts.find((x) => x.id === id && x.clientId === userId && x.status === 'confirmed' && x.startsAt === startsAt && x.movedFrom);
      if (!a) throw err('time_changed');
      a.movedFrom = null;
    });
  },
  async finish(userId, id, status) {
    await updateDemo((d) => {
      const b = getB(d);
      const a = b.appts.find((x) => x.id === id && x.providerId === userId && x.status === 'confirmed' && new Date(x.startsAt).getTime() < Date.now() + 86_400_000);
      if (!a) throw err('that appointment cannot be finished yet');
      a.status = status;
      pushHist(b, a, userId);
    });
  },
  async list(userId, as) {
    const b = getB(structuredClone(await readDemo()));
    const mine = b.appts.filter((a) => (as === 'client' ? a.clientId === userId : a.providerId === userId)).sort((x, y) => x.startsAt.localeCompare(y.startsAt));
    return Promise.all(mine.map((a) => withName(a, b.profiles)));
  },
  async get(userId, id) {
    const b = getB(structuredClone(await readDemo()));
    const a = b.appts.find((x) => x.id === id && (x.clientId === userId || x.providerId === userId));
    return a ? withName(a, b.profiles) : null;
  },
  async clientStats(providerId) {
    const b = getB(structuredClone(await readDemo()));
    const out: Record<string, ClientStats> = {};
    for (const a of b.appts.filter((x) => x.providerId === providerId)) {
      const k = apptClientKey(a);
      const s = (out[k] ??= { visits: 0, noShows: 0, firstAt: null, lastCompletedAt: null });
      if (a.status === 'completed') { s.visits++; if (!s.lastCompletedAt || a.startsAt > s.lastCompletedAt) s.lastCompletedAt = a.startsAt; }
      if (a.status === 'no_show') s.noShows++;
      if (['pending', 'confirmed', 'completed', 'no_show'].includes(a.status) && (!s.firstAt || a.startsAt < s.firstAt)) s.firstAt = a.startsAt;
    }
    return out;
  },
  async history(userId, id) {
    const b = getB(structuredClone(await readDemo()));
    const a = b.appts.find((x) => x.id === id && (x.clientId === userId || x.providerId === userId));
    if (!a) return [];
    return b.history.filter((h) => h.appointmentId === id).map((h) => ({ status: h.status, startsAt: h.startsAt, at: h.at, byMe: h.by === userId, note: h.note }));
  },
};

export const bookingApi: BookingApi = isDemo ? demoBooking : supabaseBooking;

export const statusLabel: Record<AppointmentStatus, string> = {
  pending: 'Waiting for approval',
  confirmed: 'Confirmed',
  declined: 'Declined',
  cancelled: 'Cancelled',
  completed: 'Completed',
  no_show: 'No-show',
};
export const isUpcoming = (a: Appointment) => (a.status === 'pending' || a.status === 'confirmed') && new Date(a.endsAt).getTime() > Date.now();
