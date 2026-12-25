import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './auth';
import { isDemo } from './backend';
import { messagingApi, type MessageKind, type ReportReason, type Side } from './messaging';

export function useConversations() {
  const { user } = useAuth();
  // Live threads update through Realtime; the list refreshes every 30 seconds as a fallback.
  return useQuery({ queryKey: ['conversations', user?.id], enabled: !!user, queryFn: () => messagingApi.list(user!.id), refetchInterval: 30_000 });
}
/** One conversation, or null when this account is not part of it. Asks the server, never the cached list, which can miss a new one. */
export function useConversation(id: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['conversations', user?.id, id], enabled: !!user && !!id, refetchInterval: 30_000,
    queryFn: async () => (await messagingApi.list(user!.id)).find((c) => c.id === id) ?? null,
  });
}
export function useMessages(conversationId: string | undefined) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['messages', conversationId], enabled: !!user && !!conversationId, queryFn: () => messagingApi.messages(user!.id, conversationId!), refetchInterval: isDemo ? 3_000 : 60_000 });
  useEffect(() => {
    if (!conversationId) return;
    return messagingApi.subscribe(conversationId, () => {
      qc.invalidateQueries({ queryKey: ['messages', conversationId] });
      qc.invalidateQueries({ queryKey: ['conversations'] });
    });
  }, [conversationId, qc]);
  return q;
}
export function useOpenConversation() {
  const { user } = useAuth();
  return useMutation({ mutationFn: (v: { otherId: string; as: Side }) => messagingApi.open(user!.id, v.otherId, v.as) });
}
export function useSendMessage(conversationId: string | undefined) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (m: { body?: string; kind?: MessageKind; appointmentId?: string; photoUri?: string }) => messagingApi.send(user!.id, conversationId!, m),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['messages', conversationId] }); qc.invalidateQueries({ queryKey: ['conversations'] }); },
  });
}
export function useMarkRead() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (conversationId: string) => messagingApi.markRead(user!.id, conversationId), onSuccess: () => qc.invalidateQueries({ queryKey: ['conversations'] }) });
}
export function useBlocks() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['blocks', user?.id], enabled: !!user, queryFn: () => messagingApi.blockedByMe(user!.id) });
}
export function useBlockActions() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const done = { onSuccess: () => { qc.invalidateQueries({ queryKey: ['blocks'] }); qc.invalidateQueries({ queryKey: ['conversations'] }); } };
  return {
    block: useMutation({ mutationFn: (otherId: string) => messagingApi.block(user!.id, otherId), ...done }),
    unblock: useMutation({ mutationFn: (otherId: string) => messagingApi.unblock(user!.id, otherId), ...done }),
    report: useMutation({ mutationFn: (v: { otherId: string; reason: ReportReason; details: string | null; conversationId?: string; messageId?: string }) => messagingApi.report(user!.id, v.otherId, v.reason, v.details, v.conversationId, v.messageId) }),
  };
}
