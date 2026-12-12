import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FormulaInput, ProductInput, RevenueEntryInput } from '@ofalltradzz/schemas';
import { useAuth } from './auth';
import { toolsApi, type ClientExtras, type FormulaItem, type ProPlan } from './pro-tools';

export function useClientExtras() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['client-extras', user?.id], enabled: !!user, queryFn: () => toolsApi.clientExtras(user!.id) });
}
export function useSaveClientExtras() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { pcId: string; patch: Partial<ClientExtras> }) => toolsApi.saveClientExtras(user!.id, v.pcId, v.patch), onSuccess: () => qc.invalidateQueries({ queryKey: ['client-extras'] }) });
}
export function useProducts(q: string) {
  return useQuery({ queryKey: ['products', q], queryFn: () => toolsApi.searchProducts(q), staleTime: 30_000 });
}
export function useAddProduct() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (p: ProductInput) => toolsApi.addProduct(user!.id, p), onSuccess: () => qc.invalidateQueries({ queryKey: ['products'] }) });
}
export function useFormulas(pcId: string | undefined) {
  const { user } = useAuth();
  return useQuery({ queryKey: ['formulas', pcId], enabled: !!user && !!pcId, queryFn: () => toolsApi.formulas(user!.id, pcId!) });
}
export function useSaveFormula() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { pcId: string; appointmentId: string | null; formula: Omit<FormulaInput, 'items'> & { items: FormulaItem[] } }) => toolsApi.saveFormula(user!.id, v.pcId, v.appointmentId, v.formula),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['formulas'] }),
  });
}
export function useDeleteFormula() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => toolsApi.deleteFormula(user!.id, id), onSuccess: () => qc.invalidateQueries({ queryKey: ['formulas'] }) });
}
export function useWaitlist(as: 'client' | 'provider') {
  const { user } = useAuth();
  return useQuery({ queryKey: ['waitlist', as, user?.id], enabled: !!user, queryFn: () => toolsApi.waitlist(user!.id, as) });
}
export function useWaitlistActions() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const done = { onSuccess: () => qc.invalidateQueries({ queryKey: ['waitlist'] }) };
  return {
    join: useMutation({ mutationFn: (v: { serviceId: string; from: string; to: string; note: string | null }) => toolsApi.joinWaitlist(user!.id, v.serviceId, v.from, v.to, v.note), ...done }),
    leave: useMutation({ mutationFn: (id: string) => toolsApi.leaveWaitlist(user!.id, id), ...done }),
  };
}
export function useRevenue(since: string) {
  const { user } = useAuth();
  return useQuery({ queryKey: ['revenue', user?.id, since], enabled: !!user, queryFn: () => toolsApi.revenue(user!.id, since) });
}
export function useRevenueActions() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const done = { onSuccess: () => qc.invalidateQueries({ queryKey: ['revenue'] }) };
  return {
    add: useMutation({ mutationFn: (e: RevenueEntryInput & { appointmentId?: string | null }) => toolsApi.addRevenue(user!.id, e), ...done }),
    remove: useMutation({ mutationFn: (id: string) => toolsApi.deleteRevenue(user!.id, id), ...done }),
  };
}
export function useProInterest() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['pro-interest', user?.id], enabled: !!user, queryFn: () => toolsApi.proInterest(user!.id) });
}
export function useSetProInterest() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (plan: ProPlan | null) => toolsApi.setProInterest(user!.id, plan), onSuccess: () => qc.invalidateQueries({ queryKey: ['pro-interest'] }) });
}
