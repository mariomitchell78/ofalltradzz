import * as AppleAuthentication from 'expo-apple-authentication';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from './supabase';

WebBrowser.maybeCompleteAuthSession();

/** Native Sign in with Apple (iOS). Requires the Apple provider to be enabled in Supabase Auth. */
export async function signInWithApple(): Promise<string | null> {
  try {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
    });
    if (!credential.identityToken) return 'Apple did not return a sign-in token.';
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken });
    return error ? 'Apple sign-in failed. Please try again.' : null;
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return null;
    return 'Apple sign-in failed. Please try again.';
  }
}

/** Google via Supabase OAuth (PKCE) in an auth session browser. */
export async function signInWithGoogle(): Promise<string | null> {
  const redirectTo = Linking.createURL('auth/callback');
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
  if (error || !data.url) return 'Google sign-in is unavailable right now.';
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return null;
  const code = new URL(result.url).searchParams.get('code');
  if (!code) return 'Google sign-in did not complete.';
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  return exchangeError ? 'Google sign-in failed. Please try again.' : null;
}
