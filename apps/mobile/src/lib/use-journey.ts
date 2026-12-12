import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './auth';
import { journeyApi, type NewJourneyEntry } from './journey';

export function useJourney() {
  const { user } = useAuth();
  // Signed URLs last 5 minutes; refresh before they expire.
  return useQuery({ queryKey: ['journey', user?.id], enabled: !!user, staleTime: 4 * 60_000, queryFn: () => journeyApi.list(user!.id) });
}
export function useAddJourney() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (e: NewJourneyEntry) => journeyApi.add(user!.id, e), onSuccess: () => qc.invalidateQueries({ queryKey: ['journey'] }) });
}
export function useRemoveJourney() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => journeyApi.remove(user!.id, id), onSuccess: () => qc.invalidateQueries({ queryKey: ['journey'] }) });
}
export function useSharedJourney(grantId: string | undefined, enabled: boolean) {
  const { user } = useAuth();
  return useQuery({ queryKey: ['shared-journey', grantId], enabled: !!user && !!grantId && enabled, retry: false, staleTime: 4 * 60_000, refetchOnWindowFocus: false, queryFn: () => journeyApi.providerList(user!.id, grantId!) });
}
