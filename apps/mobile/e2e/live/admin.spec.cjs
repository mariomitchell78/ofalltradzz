// The QA staff login on the admin dashboard: second factor required, synthetic accounts only.
// ADMIN_URL: where the dashboard is served.
module.exports = async ({ step, open, api, creds, totp, tag, context }) => {
  const base = (process.env.ADMIN_URL ?? '').replace(/\/$/, '');
  if (!base) throw new Error('ADMIN_URL is required');
  const { email, password, totpSecret } = creds.admin;
  const wide = await context({ viewport: { width: 1280, height: 900 } });
  let p;

  await step('a client reports a problem, and another reports a provider', async () => {
    const c1 = await api('client1');
    const f = await c1.rpc('submit_feedback', { p_note: `Feedback from ${tag}`, p_screen: '/home', p_app_version: 'e2e', p_platform: 'web' });
    if (f.error) throw f.error;
    const { data: { user } } = await (await api('provider1')).auth.getUser();
    const r = await c1.rpc('report_user', { p_reported: user.id, p_reason: 'spam', p_details: `Report from ${tag}` });
    if (r.error) throw r.error;
  });
  await step('the password alone opens nothing', async () => {
    p = await open(`${base}/sign-in`, wide);
    await p.getByLabel('Email').fill(email);
    await p.getByLabel('Password').fill(password);
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL('**/mfa');
    await p.goto(`${base}/users`);
    await p.waitForURL('**/mfa');
  });
  await step('the 6-digit code opens the dashboard, marked as QA access', async () => {
    for (let i = 0; ; i++) {
      await p.getByLabel('6-digit code').fill(totp(totpSecret));
      await p.getByRole('button', { name: 'Verify' }).click();
      const opened = await p.getByRole('heading', { name: 'QA access' }).waitFor({ timeout: 10_000 }).then(() => true, () => false);
      if (opened) break;
      if (!(await p.getByLabel('6-digit code').count())) throw new Error('signed in, but without the QA limits: is 20261225000200_qa_staff_scope applied to the test project?');
      if (i === 3) throw new Error('the code was not accepted');
      await p.waitForTimeout(10_000); // a code works once, so wait for the next one
    }
    if (await p.getByRole('heading', { name: 'Platform settings' }).count()) throw new Error('settings are showing');
  });
  await step('Users lists synthetic accounts and nobody else', async () => {
    await p.goto(`${base}/users`);
    await p.getByText(creds.client1.email).waitFor();
    const emails = (await p.locator('table').innerText()).match(/\S+@\S+/g) ?? [];
    const real = emails.filter((e) => !e.endsWith('@ofalltradzz.invalid') || e.includes('.sample@'));
    if (real.length) throw new Error(`${real.length} accounts that are not synthetic are listed`);
  });
  // Closing a report writes to the audit log, which can't be deleted afterwards, so that is
  // covered by the database tests (24_qa_staff_scope) and not here.
  await step('Feedback and Reports show the synthetic entries', async () => {
    await p.goto(`${base}/feedback`);
    await p.getByText(`Feedback from ${tag}`).waitFor();
    await p.goto(`${base}/moderation`);
    await p.getByText(`Report from ${tag}`).waitFor();
  });
  // OFT-008. Every staff role is covered on a local stack by e2e/staff/roles.cjs.
  await step('no page offers an action the role is refused', async () => {
    for (const page of ['users', 'providers', 'licenses', 'moderation', 'reviews', 'feedback', '']) {
      await p.goto(`${base}/${page}`);
      await p.getByRole(page ? 'link' : 'heading', { name: page ? 'Back' : 'QA access' }).waitFor();
      for (const name of ['Verify', 'Remove', 'Suspend', 'Restore', 'Give free days', 'Approve', 'Reject', 'Turn on', 'Turn off']) {
        if (await p.getByRole('button', { name, exact: true }).count()) throw new Error(`/${page} shows ${name}`);
      }
    }
  });
  await step('restricted pages are refused by direct link', async () => {
    for (const page of ['metrics', 'errors', 'preflight', 'metrics/', 'errors?days=30']) {
      await p.goto(`${base}/${page}`);
      await p.getByRole('heading', { name: 'Not available for your role' }).waitFor();
    }
  });
  // The same limits without the dashboard: the QA login calls the hosted database itself. If a limit
  // is ever missing, only this run's own provider can change; the other ids and keys don't exist.
  await step('the database refuses the same actions when called directly', async () => {
    const c = await api('admin');
    const { data: { user: self } } = await c.auth.getUser();
    const { data: { user: pro } } = await (await api('provider1')).auth.getUser();
    const none = '00000000-0000-4000-8000-000000000000';
    const p_reason = `Refusal test ${tag}`;
    const restricted = {
      admin_set_verified: { p_provider: pro.id, p_verified: true, p_reason },
      admin_review_license: { p_id: none, p_approve: true, p_note: p_reason },
      admin_suspend_user: { p_user: pro.id, p_reason },
      admin_restore_user: { p_user: pro.id, p_reason },
      admin_grant_plan: { p_user: pro.id, p_plan: 'pro', p_days: 30, p_reason },
      admin_set_setting: { p_key: 'no.such.setting', p_value: 1, p_reason },
      admin_set_flag: { p_key: 'no_such_flag', p_enabled: true, p_reason },
      admin_grant_role: { p_user: self.id, p_role: 'admin', p_reason },
      admin_revoke_role: { p_user: self.id, p_role: 'admin', p_reason },
      admin_pilot_metrics: { p_days: 30 },
      admin_survey_summary: {},
      admin_referral_summary: {},
      admin_pro_interest: {},
      admin_list_client_errors: { p_days: 7 },
      admin_scheduler_status: {},
      launch_preflight: {},
    };
    const allowed = ['admin_list_users', 'admin_list_providers', 'admin_list_reports', 'admin_list_reviews', 'admin_list_license_submissions', 'admin_list_feedback'];
    // 42501 is the database's "not allowed". Any other answer means the call got past the check.
    const refuseAll = async (calls, who) => {
      for (const [fn, args] of calls) {
        const { error } = await c.rpc(fn, args);
        if (error?.code !== '42501') throw new Error(`${who}: ${fn} was not refused (${error ? `${error.code} ${error.message}` : 'it ran'})`);
      }
      console.log(`     ${who}: ${calls.length} calls refused`);
    };
    await refuseAll([...Object.entries(restricted), ...allowed.map((fn) => [fn, {}])], 'password only');

    const { data: factors, error: listError } = await c.auth.mfa.listFactors();
    if (listError) throw listError;
    for (let i = 0; ; i++) {
      const { error } = await c.auth.mfa.challengeAndVerify({ factorId: factors.totp[0].id, code: totp(totpSecret) });
      if (!error) break;
      if (i === 3) throw error;
      await new Promise((r) => setTimeout(r, 10_000)); // a code works once, so wait for the next one
    }
    await refuseAll(Object.entries(restricted), 'with the 6-digit code');
    for (const fn of allowed) {
      const { error } = await c.rpc(fn, {});
      if (error) throw new Error(`${fn} should work for the QA role: ${error.message}`);
    }
    console.log(`     with the 6-digit code: ${allowed.length} permitted lists work, so the refusals mean something`);
  });
};
