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
};
