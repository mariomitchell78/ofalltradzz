'use server';

import { redirect } from 'next/navigation';
import { recoverSchema, roleSelectionSchema, signInSchema, signUpSchema } from '@ofalltradzz/schemas';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured, siteUrl } from '@/lib/env';
import { safeNext } from '@/lib/safe-redirect';

export type FormState = { error?: string; fieldErrors?: Record<string, string>; message?: string };

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0])] ??= i.message;
  return out;
}

// Generic messages avoid revealing whether an email is registered.
const SIGN_IN_FAILED = 'That email and password did not match. Try again or reset your password.';

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  if (!isSupabaseConfigured) return { error: 'Sign-in is not configured yet.' };
  const parsed = signInSchema.safeParse({ email: form.get('email'), password: form.get('password') });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues) };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: SIGN_IN_FAILED };
  redirect(safeNext(form.get('next') as string | null));
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  if (!isSupabaseConfigured) return { error: 'Sign-up is not configured yet.' };
  const parsed = signUpSchema.safeParse({
    displayName: form.get('displayName'),
    email: form.get('email'),
    password: form.get('password'),
    acceptTerms: form.get('acceptTerms') === 'on',
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues) };
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.displayName },
      emailRedirectTo: `${siteUrl}/auth/confirm?next=/onboarding`,
    },
  });
  if (error && error.status !== 422) return { error: 'We could not create your account. Please try again.' };
  return { message: 'Check your email to confirm your address, then come back to finish setting up.' };
}

export async function requestRecovery(_: FormState, form: FormData): Promise<FormState> {
  if (!isSupabaseConfigured) return { error: 'Account recovery is not configured yet.' };
  const parsed = recoverSchema.safeParse({ email: form.get('email') });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues) };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo: `${siteUrl}/auth/confirm?next=/account` });
  return { message: 'If that email has an account, a reset link is on its way.' };
}

export async function chooseRole(_: FormState, form: FormData): Promise<FormState> {
  const parsed = roleSelectionSchema.safeParse({ role: form.get('role') });
  if (!parsed.success) return { error: 'Choose how you will use OFALLTRADZZ.' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('select_role', { p_role: parsed.data.role });
  if (error) return { error: 'We could not save that. Please try again.' };
  // Refresh so the new role lands in the access token claims.
  await supabase.auth.refreshSession();
  redirect('/account');
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/');
}
