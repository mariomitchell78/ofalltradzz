import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { rolesFromAccessToken } from '@ofalltradzz/api';
import { appRoles, type AppRole } from '@ofalltradzz/schemas';
import { isQaBuild } from './build-info';
import { isSupabaseConfigured, supabase } from './supabase';

/**
 * The app talks to the backend only through this interface.
 * - "supabase": the real backend, used when EXPO_PUBLIC_SUPABASE_URL and key are set.
 * - "demo": no server at all. Accounts and roles live only on this phone, so the app
 *   can be tried in Expo Go before any accounts exist. Nothing is sent anywhere.
 */
export type AppUser = { id: string; email: string; displayName: string | null; roles: AppRole[] };
export type Backend = {
  mode: 'supabase' | 'demo';
  getUser(): Promise<AppUser | null>;
  onChange(cb: (user: AppUser | null) => void): () => void;
  signIn(email: string, password: string): Promise<string | null>;
  signUp(displayName: string, email: string, password: string): Promise<{ error?: string; needsConfirmation: boolean }>;
  recover(email: string): Promise<void>;
  selectRole(role: 'client' | 'provider'): Promise<string | null>;
  signOut(): Promise<void>;
};

const supabaseBackend: Backend = {
  mode: 'supabase',
  async getUser() {
    const { data } = await supabase.auth.getSession();
    return withRoles(toUser(data.session));
  },
  onChange(cb) {
    let latest = 0;
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      // Supabase calls made inside this callback can deadlock, so look up roles after it returns.
      const n = ++latest;
      setTimeout(() => {
        void withRoles(toUser(session)).then((u) => {
          if (n === latest) cb(u);
        });
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  },
  async signIn(email, password) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error ? 'That email and password did not match. Try again or reset your password.' : null;
  },
  async signUp(displayName, email, password) {
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name: displayName } } });
    if (error && error.status !== 422) return { error: 'We could not create your account. Please try again.', needsConfirmation: false };
    return { needsConfirmation: !data.session };
  },
  async recover(email) {
    await supabase.auth.resetPasswordForEmail(email);
  },
  async selectRole(role) {
    const { error } = await supabase.rpc('select_role', { p_role: role });
    if (error) return `We could not save that. Please try again. (${error.message})`;
    // Fires an auth change, which reloads the roles and moves the app on.
    const { error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError) return `Saved, but we could not refresh your session. Sign out and back in. (${refreshError.message})`;
    return null;
  },
  async signOut() {
    await supabase.auth.signOut();
  },
};

/**
 * Roles come from the JWT's app_roles claim when the access-token hook is on.
 * When the claim is missing (hook off, or not refreshed yet) read them from
 * user_roles, which RLS lets each person read for themselves.
 */
async function withRoles(user: AppUser | null): Promise<AppUser | null> {
  if (!user || user.roles.length > 0) return user;
  const { data, error } = await supabase.from('user_roles').select('role').eq('user_id', user.id);
  if (error || !data) return user;
  return { ...user, roles: data.map((r) => r.role as AppRole).filter((r) => (appRoles as readonly string[]).includes(r)) };
}

function toUser(session: Awaited<ReturnType<typeof supabase.auth.getSession>>['data']['session']): AppUser | null {
  if (!session) return null;
  return {
    id: session.user.id,
    email: session.user.email ?? '',
    displayName: (session.user.user_metadata?.display_name as string | undefined) ?? null,
    // UX hint only; the database enforces access with RLS.
    roles: rolesFromAccessToken(session.access_token),
  };
}

// ---------- demo mode ----------
const DEMO_KEY = 'ofalltradzz.demo.v1';
type DemoStore = { accounts: AppUser[]; currentId: string | null };
const listeners = new Set<(u: AppUser | null) => void>();

// Web (used only for quick previews) has no SecureStore; fall back to localStorage there.
const demoStorage = {
  get: (k: string) => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(k) ?? null) : SecureStore.getItemAsync(k)),
  set: (k: string, v: string) => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.setItem(k, v)) : SecureStore.setItemAsync(k, v)),
};

async function load(): Promise<DemoStore> {
  const raw = await demoStorage.get(DEMO_KEY);
  return raw ? (JSON.parse(raw) as DemoStore) : { accounts: [], currentId: null };
}
async function save(store: DemoStore) {
  await demoStorage.set(DEMO_KEY, JSON.stringify(store));
  const user = store.accounts.find((a) => a.id === store.currentId) ?? null;
  listeners.forEach((l) => l(user));
}
const newId = () => `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const demoBackend: Backend = {
  mode: 'demo',
  async getUser() {
    const s = await load();
    return s.accounts.find((a) => a.id === s.currentId) ?? null;
  },
  onChange(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
  async signIn(email) {
    const s = await load();
    let account = s.accounts.find((a) => a.email === email);
    if (!account) {
      account = { id: newId(), email, displayName: email.split('@')[0] ?? null, roles: [] };
      s.accounts.push(account);
    }
    s.currentId = account.id;
    await save(s);
    return null;
  },
  async signUp(displayName, email) {
    const s = await load();
    let account = s.accounts.find((a) => a.email === email);
    if (!account) {
      account = { id: newId(), email, displayName, roles: [] };
      s.accounts.push(account);
    }
    s.currentId = account.id;
    await save(s);
    return { needsConfirmation: false };
  },
  async recover() {},
  async selectRole(role) {
    const s = await load();
    const account = s.accounts.find((a) => a.id === s.currentId);
    if (!account) return 'Please sign in again.';
    if (!account.roles.includes(role)) account.roles.push(role);
    await save(s);
    return null;
  },
  async signOut() {
    const s = await load();
    s.currentId = null;
    await save(s);
  },
};

// A QA build without a backend must fail loudly, never fall back to made-up data.
if (isQaBuild && !isSupabaseConfigured) throw new Error('This QA build has no Supabase connection. Demo mode is turned off here.');

export const backend: Backend = isSupabaseConfigured ? supabaseBackend : demoBackend;
export const isDemo = backend.mode === 'demo';

/** Demo mode only: display name of another demo account on this phone. */
export async function demoDisplayName(id: string): Promise<string | null> {
  const s = await load();
  const a = s.accounts.find((x) => x.id === id);
  return a ? a.displayName ?? a.email : null;
}

/** Demo mode only: remove an account from this phone and sign out. */
export async function demoRemoveAccount(id: string): Promise<void> {
  const s = await load();
  s.accounts = s.accounts.filter((a) => a.id !== id);
  if (s.currentId === id) s.currentId = null;
  await save(s);
}
