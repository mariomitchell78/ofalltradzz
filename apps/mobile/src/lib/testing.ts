import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isDemo } from './backend';
import { buildCommit, isQaBuild, SAMPLE_PROVIDER_IDS } from './build-info';
import { updateDemo, readDemo } from './demo-db';
import { supabase } from './supabase';

/**
 * The testing kit. It only works on the test project, where the database setting
 * testing.enabled is on: sample providers, one-tap sample data and auto-replies.
 * Production refuses all of it. Feedback ("Report a problem") works everywhere.
 */
export const SAMPLE_PROVIDERS = [
  { id: SAMPLE_PROVIDER_IDS[0], name: 'Nafeeza', business: 'The Natural Hair Effect (sample)' },
  { id: SAMPLE_PROVIDER_IDS[1], name: 'Krit', business: 'Braid Bar (sample)' },
  { id: SAMPLE_PROVIDER_IDS[2], name: 'Nami', business: 'Crown Studio (sample)' },
] as const;

export function appVersion(): string {
  const v = Constants.expoConfig?.version ?? '0.0.0';
  if (isQaBuild) return `${v} · qa · ${buildCommit || 'unknown'}`;
  const update = Updates.updateId ? Updates.updateId.slice(0, 8) : 'dev';
  const channel = Updates.channel || (isDemo ? 'demo' : 'local');
  return `${v} · ${channel} · ${update}`;
}

export function testingErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (m.includes('testing_off')) return 'Sample data is only on the test version of the app.';
  if (m.includes('sample providers are missing')) return 'The sample providers aren’t set up on this server yet.';
  if (m.includes('rate_limited')) return 'That’s a lot of reports today. Try again tomorrow.';
  return `Something went wrong. Please try again. (${m})`;
}

export function useTestingEnabled() {
  return useQuery({
    queryKey: ['testing-enabled'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      // The QA build tests real accounts only, so the kit stays hidden there.
      if (isDemo || isQaBuild) return false;
      const { data, error } = await supabase.rpc('testing_enabled');
      return !error && !!data;
    },
  });
}

export function useLoadSample() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('test_load_sample_data');
      if (error) throw new Error(error.message);
      // New roles: refresh the session so the app sees both.
      await supabase.auth.refreshSession();
    },
    onSuccess: () => qc.invalidateQueries(),
  });
}
export function useResetSample() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('test_reset_sample_data');
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries(),
  });
}
export function useSampleScan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { code: string; providerId: string }) => {
      const { data, error } = await supabase.rpc('test_sample_scan', { p_code: v.code, p_provider: v.providerId });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: () => qc.invalidateQueries(),
  });
}

export async function submitFeedback(note: string, screen: string | null): Promise<void> {
  const platform = Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'web' ? Platform.OS : null;
  if (isDemo) {
    await updateDemo((d) => {
      const list = ((d.feedback as unknown[]) ??= []) as { note: string; screen: string | null; at: string }[];
      list.push({ note: note.trim(), screen, at: new Date().toISOString() });
    });
    return;
  }
  const { error } = await supabase.rpc('submit_feedback', { p_note: note.trim(), p_screen: screen, p_app_version: appVersion(), p_platform: platform });
  if (error) throw new Error(error.message);
}
export async function demoFeedback() {
  return ((await readDemo()).feedback as { note: string; screen: string | null; at: string }[] | undefined) ?? [];
}

// ---------- Test tour progress, kept on this phone ----------
const TOUR_KEY = 'ofalltradzz-test-tour.v1';
export async function readTour(): Promise<string[]> {
  const d = await readDemo();
  return (d[TOUR_KEY] as string[] | undefined) ?? [];
}
export async function toggleTour(id: string): Promise<string[]> {
  return updateDemo((d) => {
    const cur = new Set((d[TOUR_KEY] as string[] | undefined) ?? []);
    if (cur.has(id)) cur.delete(id); else cur.add(id);
    d[TOUR_KEY] = [...cur];
    return [...cur];
  });
}
