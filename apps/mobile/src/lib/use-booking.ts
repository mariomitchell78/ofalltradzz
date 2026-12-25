import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { HoursBlock } from '@ofalltradzz/schemas';
import { useAuth } from './auth';
import { bookingApi, type ClientStats, type ProfilePatch, type ServiceDraft } from './booking';

// Shares made for a booking follow it, so moving or cancelling a visit changes grants too.
const invalidateBooking = (qc: ReturnType<typeof useQueryClient>) => {
  for (const k of ['appointments', 'slots', 'appointment-history', 'provider-clients', 'client-stats', 'grants', 'access-log']) qc.invalidateQueries({ queryKey: [k] });
};

export function useProviderProfile(providerId?: string) {
  const { user } = useAuth();
  const id = providerId ?? user?.id;
  return useQuery({ queryKey: ['provider-profile', id], enabled: !!id, queryFn: () => bookingApi.getProfile(id!) });
}
export function useSaveProfile() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (p: ProfilePatch) => bookingApi.saveProfile(user!.id, p), onSuccess: () => { qc.invalidateQueries({ queryKey: ['provider-profile'] }); qc.invalidateQueries({ queryKey: ['directory'] }); qc.invalidateQueries({ queryKey: ['my-plan'] }); qc.invalidateQueries({ queryKey: ['referrals'] }); } });
}
export function useServices(providerId?: string, includeInactive = false) {
  const { user } = useAuth();
  const id = providerId ?? user?.id;
  return useQuery({ queryKey: ['services', id, includeInactive], enabled: !!id, queryFn: () => bookingApi.listServices(id!, includeInactive) });
}
export function useSaveService() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (s: ServiceDraft) => bookingApi.saveService(user!.id, s), onSuccess: () => { qc.invalidateQueries({ queryKey: ['services'] }); qc.invalidateQueries({ queryKey: ['directory'] }); } });
}
export function useDeleteService() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => bookingApi.deleteService(user!.id, id), onSuccess: () => qc.invalidateQueries({ queryKey: ['services'] }) });
}
export function useHours() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['hours', user?.id], enabled: !!user, queryFn: () => bookingApi.getHours(user!.id) });
}
export function useSetHours() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (b: HoursBlock[]) => bookingApi.setHours(user!.id, b), onSuccess: () => { qc.invalidateQueries({ queryKey: ['hours'] }); qc.invalidateQueries({ queryKey: ['slots'] }); } });
}
export function useTimeOff() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['time-off', user?.id], enabled: !!user, queryFn: () => bookingApi.listTimeOff(user!.id) });
}
export function useAddTimeOff() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { startsAt: string; endsAt: string; note: string | null }) => bookingApi.addTimeOff(user!.id, v.startsAt, v.endsAt, v.note), onSuccess: () => { qc.invalidateQueries({ queryKey: ['time-off'] }); qc.invalidateQueries({ queryKey: ['slots'] }); } });
}
export function useRemoveTimeOff() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => bookingApi.removeTimeOff(user!.id, id), onSuccess: () => qc.invalidateQueries({ queryKey: ['time-off'] }) });
}
export function useSlots(serviceId: string | undefined, from: Date, days: number, ignore?: string) {
  const key = from.toDateString();
  return useQuery({ queryKey: ['slots', serviceId, key, days, ignore], enabled: !!serviceId, queryFn: () => bookingApi.slots(serviceId!, from, days, ignore), staleTime: 10_000 });
}
export function useDirectory() {
  return useQuery({ queryKey: ['directory'], queryFn: () => bookingApi.directory() });
}
export function useAppointments(as: 'client' | 'provider') {
  const { user } = useAuth();
  return useQuery({ queryKey: ['appointments', as, user?.id], enabled: !!user, queryFn: () => bookingApi.list(user!.id, as) });
}
export function useClientStats() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['client-stats', user?.id], enabled: !!user, queryFn: () => bookingApi.clientStats(user!.id) });
}
/** First visit per client key, for "new client" counts that reach past the list window. */
export function firstSeenMap(stats: Record<string, ClientStats> | undefined): Map<string, number> | undefined {
  if (!stats) return undefined;
  return new Map(Object.entries(stats).filter(([, s]) => s.firstAt).map(([k, s]) => [k, new Date(s.firstAt!).getTime()]));
}
export function useAppointmentHistory(id: string | undefined) {
  const { user } = useAuth();
  return useQuery({ queryKey: ['appointment-history', id], enabled: !!user && !!id, queryFn: () => bookingApi.history(user!.id, id!) });
}
export function useBookingActions() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const done = { onSuccess: () => invalidateBooking(qc) };
  return {
    request: useMutation({ mutationFn: (v: { serviceId: string; startsAt: string; note: string | null }) => bookingApi.request(user!.id, v.serviceId, v.startsAt, v.note), ...done }),
    providerBook: useMutation({ mutationFn: (v: { providerClientId: string; serviceId: string; startsAt: string; note: string | null }) => bookingApi.providerBook(user!.id, v.providerClientId, v.serviceId, v.startsAt, v.note), ...done }),
    respond: useMutation({ mutationFn: (v: { id: string; accept: boolean }) => bookingApi.respond(user!.id, v.id, v.accept), ...done }),
    cancel: useMutation({ mutationFn: (v: { id: string; reason: string | null }) => bookingApi.cancel(user!.id, v.id, v.reason), ...done }),
    reschedule: useMutation({ mutationFn: (v: { id: string; startsAt: string }) => bookingApi.reschedule(user!.id, v.id, v.startsAt), ...done }),
    finish: useMutation({ mutationFn: (v: { id: string; status: 'completed' | 'no_show' }) => bookingApi.finish(user!.id, v.id, v.status), ...done }),
  };
}
