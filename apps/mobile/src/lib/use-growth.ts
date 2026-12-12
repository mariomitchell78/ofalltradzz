import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PaidPlanKey, SurveyAnswers } from '@ofalltradzz/schemas';
import { useAuth } from './auth';
import { growthApi, type NotificationPrefs } from './growth';

export function useMyPlan() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['my-plan', user?.id], enabled: !!user, queryFn: () => growthApi.myPlan(user!.id) });
}
export function useStartTrial() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (plan: PaidPlanKey) => {
      await growthApi.startTrial(user!.id, plan);
      void growthApi.track(user!.id, 'trial_started', { plan });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['my-plan'] }),
  });
}
export function useNotificationPrefs() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['notification-prefs', user?.id], enabled: !!user, queryFn: () => growthApi.prefs(user!.id) });
}
export function useSaveNotificationPrefs() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (p: NotificationPrefs) => growthApi.savePrefs(user!.id, p), onSuccess: () => qc.invalidateQueries({ queryKey: ['notification-prefs'] }) });
}
export function useReferrals() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['referrals', user?.id], enabled: !!user, queryFn: () => growthApi.referrals(user!.id) });
}
export function useReferralCode() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['referral-code', user?.id], enabled: !!user, queryFn: () => growthApi.referralCode(user!.id), staleTime: Infinity });
}
export function useRedeemReferral() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (code: string) => growthApi.redeemReferral(user!.id, code), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['referrals'] }); void qc.invalidateQueries({ queryKey: ['my-plan'] }); } });
}
export function useSurvey() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['survey', user?.id], enabled: !!user, queryFn: () => growthApi.survey(user!.id) });
}
export function useSubmitSurvey() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: SurveyAnswers) => {
      await growthApi.submitSurvey(user!.id, a);
      void growthApi.track(user!.id, 'survey_done');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['survey'] }),
  });
}
export function useAnalyticsOptOut() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['analytics-opt-out', user?.id], enabled: !!user, queryFn: () => growthApi.analyticsOptOut(user!.id) });
}
export function useSetAnalyticsOptOut() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: boolean) => growthApi.setAnalyticsOptOut(user!.id, v), onSuccess: () => qc.invalidateQueries({ queryKey: ['analytics-opt-out'] }) });
}
export function useSuspension() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['suspension', user?.id], enabled: !!user, queryFn: () => growthApi.suspension(user!.id), staleTime: 5 * 60_000 });
}
