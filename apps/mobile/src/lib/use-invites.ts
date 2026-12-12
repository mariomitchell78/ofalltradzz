import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ImportRow } from '@ofalltradzz/schemas';
import { useAuth } from './auth';
import { invitesApi } from './invites';

export function useProviderClients() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['provider-clients', user?.id], enabled: !!user, queryFn: () => invitesApi.list(user!.id) });
}
export function useImportClients() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (rows: ImportRow[]) => invitesApi.importRows(user!.id, rows), onSuccess: () => qc.invalidateQueries({ queryKey: ['provider-clients'] }) });
}
export function useCreateInvite() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { kind: 'claim' | 'stylist'; providerClientId?: string }) => invitesApi.create(user!.id, v.kind, v.providerClientId), onSuccess: () => qc.invalidateQueries({ queryKey: ['provider-clients'] }) });
}
export function useAcceptInvite() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { code: string; as: 'client' | 'provider' }) => invitesApi.accept(user!.id, v.code, v.as), onSuccess: () => { qc.invalidateQueries({ queryKey: ['provider-clients'] }); qc.invalidateQueries({ queryKey: ['connections'] }); } });
}
export function useConnections() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['connections', user?.id], enabled: !!user, queryFn: () => invitesApi.connections(user!.id) });
}
