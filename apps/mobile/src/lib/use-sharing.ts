import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RecordSectionKey } from '@ofalltradzz/schemas';
import { useAuth } from './auth';
import { sharingApi, type BookingRef, type ShareDuration } from './sharing';

export function useIssueCode() {
  const { user } = useAuth();
  return useMutation({ mutationFn: (v: { sections: RecordSectionKey[]; includePhotos: boolean; duration: ShareDuration }) => sharingApi.issue(user!.id, v.sections, v.includePhotos, v.duration) });
}
/** Send the record along with a booking ("the record goes with you"). */
export function useShareForBooking() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { booking: BookingRef; sections: RecordSectionKey[]; includePhotos?: boolean }) => sharingApi.shareForBooking(user!.id, v.booking, v.sections, v.includePhotos ?? false),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['grants'] }); qc.invalidateQueries({ queryKey: ['access-log'] }); qc.invalidateQueries({ queryKey: ['visit-details'] }); },
  });
}
export function useRedeem() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (code: string) => sharingApi.redeem(user!.id, code), onSuccess: () => qc.invalidateQueries({ queryKey: ['grants'] }) });
}
export function useProviderGrants() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['grants', 'provider', user?.id], enabled: !!user, queryFn: () => sharingApi.providerGrants(user!.id) });
}
export function useClientGrants() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['grants', 'client', user?.id], enabled: !!user, queryFn: () => sharingApi.clientGrants(user!.id) });
}
export function useSharedRecord(grantId: string | undefined) {
  const { user } = useAuth();
  // Every fetch is a logged read, so do not refetch in the background.
  return useQuery({ queryKey: ['shared-record', grantId], enabled: !!user && !!grantId, retry: false, staleTime: 60_000, refetchOnWindowFocus: false, queryFn: () => sharingApi.providerRead(user!.id, grantId!) });
}
export function useRevoke() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (grantId: string) => sharingApi.revoke(user!.id, grantId), onSuccess: () => { qc.invalidateQueries({ queryKey: ['grants'] }); qc.invalidateQueries({ queryKey: ['access-log'] }); } });
}
export function useAccessLog() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['access-log', user?.id], enabled: !!user, queryFn: () => sharingApi.accessLog(user!.id) });
}
