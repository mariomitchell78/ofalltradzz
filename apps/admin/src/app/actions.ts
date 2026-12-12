'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { featureFlagUpdateSchema, signInSchema } from '@ofalltradzz/schemas';
import { createClient } from '@/lib/supabase/server';

export type FormState = { error?: string; message?: string; qr?: string; factorId?: string };

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse({ email: form.get('email'), password: form.get('password') });
  if (!parsed.success) return { error: 'Enter your email and password.' };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: 'Sign-in failed.' };
  redirect('/mfa');
}

/** Starts TOTP enrolment when the admin has no verified factor yet. */
export async function startEnrollment(): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Admin authenticator' });
  if (error || !data) return { error: 'Could not start authenticator setup.' };
  return { qr: data.totp.qr_code, factorId: data.id };
}

export async function verifyTotp(_: FormState, form: FormData): Promise<FormState> {
  const code = String(form.get('code') ?? '').replace(/\s/g, '');
  const factorId = String(form.get('factorId') ?? '');
  if (!/^\d{6}$/.test(code) || !factorId) return { error: 'Enter the 6-digit code.', factorId };
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { error: 'That code did not work. Try the next one.', factorId };
  redirect('/');
}

export async function setFlag(form: FormData) {
  const parsed = featureFlagUpdateSchema.safeParse({
    key: form.get('key'),
    enabled: form.get('enabled') === 'true',
    rolloutPercent: Number(form.get('rolloutPercent') ?? 0),
  });
  if (!parsed.success) return;
  const supabase = await createClient();
  // RLS allows this only for admins; the audit trigger records who changed it.
  await supabase
    .from('feature_flags')
    .update({ enabled: parsed.data.enabled, rollout_percent: parsed.data.rolloutPercent })
    .eq('key', parsed.data.key);
  revalidatePath('/');
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/sign-in');
}

/** Staff resolve a report. The database checks the role, requires a note and writes the audit log. */
export async function resolveReport(form: FormData) {
  const id = String(form.get('id') ?? '');
  const status = form.get('status') === 'actioned' ? 'actioned' : 'dismissed';
  const note = String(form.get('note') ?? '').trim();
  if (!id || note.length < 3) return;
  const supabase = await createClient();
  await supabase.rpc('admin_resolve_report', { p_report: id, p_status: status, p_note: note });
  revalidatePath('/moderation');
}

/** Admins mark a provider verified (or remove it). The database checks the role and audits it. */
export async function setVerified(form: FormData) {
  const id = String(form.get('id') ?? '');
  const verified = form.get('verified') === 'true';
  const reason = String(form.get('reason') ?? '').trim();
  if (!id || reason.length < 3) return;
  const supabase = await createClient();
  await supabase.rpc('admin_set_verified', { p_provider: id, p_verified: verified, p_reason: reason });
  revalidatePath('/providers');
}
