import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RecordSectionKey } from '@ofalltradzz/schemas';
import { useAuth } from './auth';
import { reputationApi, type ReviewTag } from './reputation';

const KEYS = ['ratings', 'reviews', 'reviewable', 'portfolio'];
function useInvalidate() {
  const qc = useQueryClient();
  return () => { for (const k of KEYS) qc.invalidateQueries({ queryKey: [k] }); };
}

export function useRatings(ids: string[]) {
  const key = [...ids].sort().join(',');
  return useQuery({ queryKey: ['ratings', key], enabled: ids.length > 0, queryFn: () => reputationApi.ratings(ids) });
}
export function useReviews(providerId?: string) {
  const { user } = useAuth();
  return useQuery({ queryKey: ['reviews', providerId, user?.id], enabled: !!providerId, queryFn: () => reputationApi.reviews(providerId!, user?.id ?? null) });
}
export function useReviewable() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['reviewable', user?.id], enabled: !!user, queryFn: () => reputationApi.reviewable(user!.id) });
}
export function usePortfolio(ids: string[]) {
  const key = [...ids].sort().join(',');
  return useQuery({ queryKey: ['portfolio', key], enabled: ids.length > 0, queryFn: () => reputationApi.portfolio(ids) });
}
export function useReviewActions() {
  const { user } = useAuth();
  const done = useInvalidate();
  return {
    submit: useMutation({ mutationFn: (v: { appointmentId: string; rating: number; body: string | null; tags: ReviewTag[] }) => reputationApi.submit(user!.id, v.appointmentId, v.rating, v.body, v.tags), onSuccess: done }),
    remove: useMutation({ mutationFn: (id: string) => reputationApi.remove(user!.id, id), onSuccess: done }),
    reply: useMutation({ mutationFn: (v: { id: string; reply: string }) => reputationApi.reply(user!.id, v.id, v.reply), onSuccess: done }),
  };
}
export function usePortfolioActions() {
  const { user } = useAuth();
  const done = useInvalidate();
  return {
    add: useMutation({ mutationFn: (v: { uri: string; caption: string | null; category: RecordSectionKey | null }) => reputationApi.addPhoto(user!.id, v.uri, v.caption, v.category), onSuccess: done }),
    remove: useMutation({ mutationFn: (id: string) => reputationApi.removePhoto(user!.id, id), onSuccess: done }),
  };
}
