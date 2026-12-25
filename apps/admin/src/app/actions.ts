'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { featureFlagUpdateSchema, settingKey, signInSchema } from '@ofalltradzz/schemas';
import { requirePermission } from '@/lib/access';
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

/** Flags change only with a reason. The database checks the role and writes the audit log. */
export async function setFlag(form: FormData) {
  await requirePermission('config.edit');
  const parsed = featureFlagUpdateSchema.safeParse({
    key: form.get('key'),
    enabled: form.get('enabled') === 'true',
    rolloutPercent: Number(form.get('rolloutPercent') ?? 0),
  });
  const reason = String(form.get('reason') ?? '').trim();
  if (!parsed.success || reason.length < 3) return;
  const supabase = await createClient();
  await supabase.rpc('admin_set_flag', { p_key: parsed.data.key, p_enabled: parsed.data.enabled, p_reason: reason });
  revalidatePath('/');
}

/** Settings keep their JSON type (number stays number). Reason required and audited. */
export async function setSetting(form: FormData) {
  await requirePermission('config.edit');
  const key = String(form.get('key') ?? '');
  const raw = String(form.get('value') ?? '').trim();
  const reason = String(form.get('reason') ?? '').trim();
  if (!settingKey.safeParse(key).success || !raw || reason.length < 3) return;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return; }
  const supabase = await createClient();
  await supabase.rpc('admin_set_setting', { p_key: key, p_value: value as never, p_reason: reason });
  revalidatePath('/');
}

/** Suspend or restore an account. Admin only, reason required, audited in the database. */
export async function setSuspended(form: FormData) {
  await requirePermission('users.suspend');
  const id = String(form.get('id') ?? '');
  const suspend = form.get('suspend') === 'true';
  const reason = String(form.get('reason') ?? '').trim();
  if (!id || reason.length < 3) return;
  const supabase = await createClient();
  await supabase.rpc(suspend ? 'admin_suspend_user' : 'admin_restore_user', { p_user: id, p_reason: reason });
  revalidatePath('/users');
}

/** Give free Pro or Studio days (a pilot partner, a support make-good). No billing. */
export async function grantPlan(form: FormData) {
  await requirePermission('users.grantPlan');
  const id = String(form.get('id') ?? '');
  const plan = form.get('plan') === 'studio' ? 'studio' : 'pro';
  const days = Number(form.get('days') ?? 0);
  const reason = String(form.get('reason') ?? '').trim();
  if (!id || !Number.isInteger(days) || days < 1 || days > 366 || reason.length < 3) return;
  const supabase = await createClient();
  await supabase.rpc('admin_grant_plan', { p_user: id, p_plan: plan, p_days: days, p_reason: reason });
  revalidatePath('/users');
}

/** Mark a tester's problem report as new, seen or fixed. Staff only (checked by the database). */
export async function setFeedbackStatus(form: FormData) {
  await requirePermission('feedback.handle');
  const id = String(form.get('id') ?? '');
  const raw = String(form.get('status') ?? '');
  const status = raw === 'new' || raw === 'seen' || raw === 'fixed' ? raw : null;
  if (!id || !status) return;
  const supabase = await createClient();
  await supabase.rpc('admin_set_feedback_status', { p_id: id, p_status: status });
  revalidatePath('/feedback');
}

/** Hide or show a review, with a reason. Staff only; audited by the database. */
export async function setReviewHidden(form: FormData) {
  await requirePermission('reviews.handle');
  const id = String(form.get('id') ?? '');
  const hide = form.get('hide') === 'true';
  const reason = String(form.get('reason') ?? '').trim();
  if (!id || reason.length < 3) return;
  const supabase = await createClient();
  await supabase.rpc('admin_hide_review', { p_id: id, p_hide: hide, p_reason: reason });
  revalidatePath('/reviews');
}

/** Approve or reject a license submission. Admins only; approval sets the verified badge. */
export async function reviewLicense(form: FormData) {
  await requirePermission('licenses.review');
  const id = String(form.get('id') ?? '');
  const approve = form.get('approve') === 'true';
  const note = String(form.get('note') ?? '').trim();
  if (!id || note.length < 3) return;
  const supabase = await createClient();
  await supabase.rpc('admin_review_license', { p_id: id, p_approve: approve, p_note: note });
  revalidatePath('/licenses');
  revalidatePath('/providers');
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/sign-in');
}

/** Staff resolve a report. The database checks the role, requires a note and writes the audit log. */
export async function resolveReport(form: FormData) {
  await requirePermission('reports.handle');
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
  await requirePermission('providers.verify');
  const id = String(form.get('id') ?? '');
  const verified = form.get('verified') === 'true';
  const reason = String(form.get('reason') ?? '').trim();
  if (!id || reason.length < 3) return;
  const supabase = await createClient();
  await supabase.rpc('admin_set_verified', { p_provider: id, p_verified: verified, p_reason: reason });
  revalidatePath('/providers');
}
