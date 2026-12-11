import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RecordSectionKey, SectionData } from '@ofalltradzz/schemas';
import { useAuth } from './auth';
import { recordApi } from './record';

export function useRecord() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['record', user?.id], enabled: !!user, queryFn: () => recordApi.list(user!.id) });
}

export function useEntryHistory(entryId: string | undefined) {
  return useQuery({ queryKey: ['record-history', entryId], enabled: !!entryId, queryFn: () => recordApi.history(entryId!) });
}

export function useSaveEntry() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { section: RecordSectionKey; data: SectionData; note?: string | null; entryId?: string }) =>
      recordApi.save(user!.id, v.section, v.data, v.note, v.entryId),
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ['record'] });
      qc.invalidateQueries({ queryKey: ['record-history', id] });
    },
  });
}

export function useArchiveEntry() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => recordApi.archive(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['record'] }) });
}
