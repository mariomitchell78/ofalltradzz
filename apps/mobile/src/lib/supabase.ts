import { AppState, Platform } from 'react-native';
import { createAppClient } from '@ofalltradzz/api';
import { secureStorage } from './secure-storage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
export const isSupabaseConfigured = Boolean(url && key);

export const supabase = createAppClient(url || 'http://127.0.0.1:54321', key || 'not-configured', {
  auth: {
    storage: Platform.OS === 'web' ? undefined : secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    flowType: 'pkce',
  },
});

// Refresh tokens only while the app is in the foreground.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

export const socialAuth = {
  apple: process.env.EXPO_PUBLIC_AUTH_APPLE === '1' && Platform.OS === 'ios',
  google: process.env.EXPO_PUBLIC_AUTH_GOOGLE === '1',
};
