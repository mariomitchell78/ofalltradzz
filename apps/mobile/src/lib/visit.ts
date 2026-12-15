import { File } from 'expo-file-system';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './auth';
import { isDemo } from './backend';
import { demoId, readDemo, updateDemo, type DemoData } from './demo-db';
import { supabase } from './supabase';

/**
 * Visit reminder details (studio address for booked clients, what to do before, "I'll be
 * there") and license submission for the verified badge.
 */
export type VisitDetails = { addressLine: string | null; arrivalNote: string | null; prepNote: string | null; clientConfirmedAt: string | null; recordShared: boolean };
export type StudioDetails = { addressLine: string | null; arrivalNote: string | null };
export type LicenseStatus = 'pending' | 'approved' | 'rejected';
export type LicenseSubmission = { id: string; state: string; licenseType: string; licenseNumber: string; insured: boolean; status: LicenseStatus; staffNote: string | null; createdAt: string };
export type LicenseDraft = { state: string; licenseType: string; licenseNumber: string; photoUri: string | null; insured: boolean };

type VisitApi = {
  details(apptId: string): Promise<VisitDetails>;
  confirm(userId: string, apptId: string): Promise<void>;
  studio(userId: string): Promise<StudioDetails>;
  saveStudio(userId: string, s: StudioDetails): Promise<void>;
  licenses(userId: string): Promise<LicenseSubmission[]>;
  submitLicense(userId: string, l: LicenseDraft): Promise<void>;
};

export function visitErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (m.includes('license_pending')) return "We're already checking your license. You'll see the result here.";
  if (m.includes('not_confirmable')) return 'Only an upcoming confirmed visit can be confirmed.';
  return 'Something went wrong. Try again.';
}
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

const supabaseVisit: VisitApi = {
  async details(apptId) {
    const r = (check(await supabase.rpc('appointment_details', { p_appointment: apptId })) ?? [])[0];
    return { addressLine: r?.address_line ?? null, arrivalNote: r?.arrival_note ?? null, prepNote: r?.prep_note ?? null, clientConfirmedAt: r?.client_confirmed_at ?? null, recordShared: !!r?.record_shared };
  },
  async confirm(_u, apptId) {
    check(await supabase.rpc('confirm_attendance', { p_appointment: apptId }));
  },
  async studio() {
    const r = (check(await supabase.rpc('my_studio_details')) ?? [])[0];
    return { addressLine: r?.address_line ?? null, arrivalNote: r?.arrival_note ?? null };
  },
  async saveStudio(userId, s) {
    check(await supabase.from('provider_profiles').update({ address_line: s.addressLine, arrival_note: s.arrivalNote }).eq('user_id', userId));
  },
  async licenses(userId) {
    const rows = check(await supabase.from('license_submissions').select('*').eq('provider_id', userId).order('created_at', { ascending: false })) ?? [];
    return rows.map((r) => ({ id: r.id, state: r.state, licenseType: r.license_type, licenseNumber: r.license_number, insured: r.insured, status: r.status, staffNote: r.staff_note, createdAt: r.created_at }));
  },
  async submitLicense(userId, l) {
    let path: string | null = null;
    if (l.photoUri) {
      path = `${userId}/${Date.now()}.jpg`;
      const up = await supabase.storage.from('licenses').upload(path, await new File(l.photoUri).arrayBuffer(), { contentType: 'image/jpeg', upsert: false });
      if (up.error) throw up.error;
    }
    check(await supabase.rpc('submit_license', { p_state: l.state, p_type: l.licenseType, p_number: l.licenseNumber, p_photo_path: path, p_insured: l.insured }));
  },
};

// ---------- Demo: nobody reviews licenses on the phone, so they stay "checking". ----------
type DemoVisit = { studio: Record<string, StudioDetails>; confirmed: Record<string, string>; licenses: (LicenseSubmission & { providerId: string })[] };
const getV = (d: DemoData) => ((d.visit ??= { studio: {}, confirmed: {}, licenses: [] }) as DemoVisit);
type DemoAppt = { id: string; providerId: string; clientId: string | null; serviceId: string | null; status: string; startsAt: string; endsAt: string };
const demoVisit: VisitApi = {
  async details(apptId) {
    const d = structuredClone(await readDemo());
    const b = d.booking as { appts?: DemoAppt[]; services?: { id: string; prepNote?: string | null }[] } | undefined;
    const a = b?.appts?.find((x) => x.id === apptId);
    if (!a) throw new Error('not your appointment');
    const v = getV(d);
    const grants = ((d.sharing as { grants?: { clientId: string; providerId: string; revokedAt: string | null; expiresAt: string | null }[] } | undefined)?.grants ?? []);
    // The address shows only once the booking is confirmed (Rio, 2026-12-13).
    const live = a.status === 'confirmed' && Date.parse(a.endsAt) > Date.now() - 86_400_000;
    return {
      addressLine: live ? v.studio[a.providerId]?.addressLine ?? null : null,
      arrivalNote: v.studio[a.providerId]?.arrivalNote ?? null,
      prepNote: b?.services?.find((s) => s.id === a.serviceId)?.prepNote ?? null,
      clientConfirmedAt: v.confirmed[apptId] ?? null,
      recordShared: grants.some((g) => g.clientId === a.clientId && g.providerId === a.providerId && !g.revokedAt && (!g.expiresAt || g.expiresAt > new Date().toISOString())),
    };
  },
  confirm(userId, apptId) {
    return updateDemo((d) => {
      const a = ((d.booking as { appts?: DemoAppt[] } | undefined)?.appts ?? []).find((x) => x.id === apptId);
      if (!a || a.clientId !== userId || a.status !== 'confirmed' || Date.parse(a.startsAt) <= Date.now()) throw new Error('not_confirmable');
      getV(d).confirmed[apptId] = new Date().toISOString();
    });
  },
  async studio(userId) {
    return getV(structuredClone(await readDemo())).studio[userId] ?? { addressLine: null, arrivalNote: null };
  },
  saveStudio(userId, s) {
    return updateDemo((d) => { getV(d).studio[userId] = s; });
  },
  async licenses(userId) {
    return getV(structuredClone(await readDemo())).licenses.filter((l) => l.providerId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  submitLicense(userId, l) {
    return updateDemo((d) => {
      const v = getV(d);
      if (v.licenses.some((x) => x.providerId === userId && x.status === 'pending')) throw new Error('license_pending');
      v.licenses.push({ id: demoId(), providerId: userId, state: l.state.trim(), licenseType: l.licenseType.trim(), licenseNumber: l.licenseNumber.trim().toUpperCase(), insured: l.insured, status: 'pending', staffNote: null, createdAt: new Date().toISOString() });
    });
  },
};

export const visitApi: VisitApi = isDemo ? demoVisit : supabaseVisit;

// ---------- Hooks ----------
export function useVisitDetails(apptId?: string) {
  return useQuery({ queryKey: ['visit-details', apptId], enabled: !!apptId, queryFn: () => visitApi.details(apptId!) });
}
export function useConfirmAttendance() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (apptId: string) => visitApi.confirm(user!.id, apptId), onSuccess: () => qc.invalidateQueries({ queryKey: ['visit-details'] }) });
}
export function useStudioDetails() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['studio-details', user?.id], enabled: !!user, queryFn: () => visitApi.studio(user!.id) });
}
export function useSaveStudioDetails() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (s: StudioDetails) => visitApi.saveStudio(user!.id, s), onSuccess: () => { qc.invalidateQueries({ queryKey: ['studio-details'] }); qc.invalidateQueries({ queryKey: ['visit-details'] }); } });
}
export function useLicenses() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['licenses', user?.id], enabled: !!user, queryFn: () => visitApi.licenses(user!.id) });
}
export function useSubmitLicense() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (l: LicenseDraft) => visitApi.submitLicense(user!.id, l), onSuccess: () => qc.invalidateQueries({ queryKey: ['licenses'] }) });
}
