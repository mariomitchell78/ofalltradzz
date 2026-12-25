// OFT-008: what each staff role sees and may do on the admin dashboard, on a LOCAL Supabase
// stack. An admin and a real support account are needed here, and those must never be made on
// the hosted project for a test. The database side, function by function, is
// supabase/tests/28_staff_permissions.test.sql.
//
//   ADMIN_URL, SUPABASE_URL, SUPABASE_KEY (publishable), DB_URL: see .github/workflows/staff-roles.yml
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const totp = require('../live/totp.cjs');

const { ADMIN_URL, SUPABASE_URL, SUPABASE_KEY, DB_URL } = process.env;
for (const u of [ADMIN_URL, SUPABASE_URL, DB_URL]) {
  if (!['localhost', '127.0.0.1'].includes(new URL(u).hostname)) throw new Error('This test runs on a local stack only.');
}
const sql = (q) => execFileSync('psql', [DB_URL, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim();
const PASSWORD = 'local only password';
const ROLES = { admin: 'admin@local.invalid', support: 'support@local.invalid', qa: 'qa-admin@ofalltradzz.invalid', client: 'client@local.invalid' };

// Buttons on each page, and who gets them.
const CONTROLS = [
  ['/users', 'Suspend', ['admin']], ['/users', 'Give free days', ['admin']],
  ['/providers', 'Verify', ['admin']],
  ['/licenses', 'Approve', ['admin']], ['/licenses', 'Reject', ['admin']],
  ['/', 'Turn on', ['admin']], ['/', 'Save', ['admin']],
  ['/moderation', 'Action taken', ['admin', 'support', 'qa']], ['/moderation', 'Dismiss', ['admin', 'support', 'qa']],
  ['/reviews', 'Hide', ['admin', 'support', 'qa']],
  ['/feedback', 'Save', ['admin', 'support', 'qa']],
];
const RESTRICTED_PAGES = { '/metrics': ['admin', 'support'], '/errors': ['admin', 'support'], '/preflight': ['admin', 'support'] };

(async () => {
  // ---------- accounts and data ----------
  for (const [role, email] of Object.entries(ROLES)) {
    sql(`do $$ declare v uuid := gen_random_uuid(); begin
      -- Set an earlier run's account aside. Staff who are in the audit log can't be deleted.
      delete from public.qa_accounts where user_id in (select id from auth.users where email = '${email}');
      update auth.users set email = id || '@old.invalid' where email = '${email}';
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
          created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
        values ('00000000-0000-0000-0000-000000000000', v, 'authenticated', 'authenticated', '${email}', extensions.crypt('${PASSWORD}', extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}', '{"display_name":"Local ${role}"}', now(), now(), '', '', '', '');
      insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
        values (gen_random_uuid(), v, v::text, 'email', jsonb_build_object('sub', v, 'email', '${email}', 'email_verified', true), now(), now(), now());
      insert into public.user_roles (user_id, role) values (v, '${role === 'qa' ? 'support' : role}');
      ${role === 'qa' ? 'insert into public.qa_accounts (user_id) values (v);' : ''}
    end $$`);
  }
  sql(`update public.feature_flags set enabled = false where key = 'discover'`);
  // Twice: the second run has to replace the first one's data.
  const seed = path.join(__dirname, '../../../../supabase/qa/admin_seed.sql');
  for (let i = 0; i < 2; i++) execFileSync('psql', [DB_URL, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', seed], { stdio: 'inherit' });

  const secrets = {}, api = {};
  for (const [role, email] of Object.entries(ROLES)) {
    const c = (api[role] = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }));
    const must = ({ data, error }) => { if (error) throw error; return data; };
    must(await c.auth.signInWithPassword({ email, password: PASSWORD }));
    const f = must(await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'test' }));
    must(await c.auth.mfa.challengeAndVerify({ factorId: f.id, code: totp(f.totp.secret) }));
    secrets[role] = f.totp.secret;
  }

  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  let failed = 0, page;
  const step = async (name, fn) => {
    try { await fn(); console.log('ok  ', name); } catch (e) {
      failed++;
      console.log('FAIL', name, String(e).split('\n').slice(0, 6).join('\n'));
      if (page) { fs.mkdirSync('e2e-shots', { recursive: true }); await page.screenshot({ path: `e2e-shots/staff-${failed}.png`, fullPage: true }).catch(() => undefined); }
    }
  };
  const expect = (ok, message) => { if (!ok) throw new Error(message); };
  const at = () => new URL(page.url()).pathname;
  const pages = {};
  // A code works once, and the ones above are used, so sign-in waits for the next one.
  await new Promise((r) => setTimeout(r, 30_500 - (Date.now() % 30_000)));
  for (const role of Object.keys(ROLES)) {
    page = pages[role] = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    page.setDefaultTimeout(15_000);
    await step(`${role}: signs in with the second factor`, async () => {
      await page.goto(`${ADMIN_URL}/sign-in`);
      await page.getByLabel('Email').fill(ROLES[role]);
      await page.getByLabel('Password').fill(PASSWORD);
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.getByLabel('6-digit code').fill(totp(secrets[role]));
      await page.getByRole('button', { name: 'Verify' }).click();
      if (role === 'client') await page.getByRole('heading', { name: 'No admin access' }).waitFor();
      else await page.getByRole('navigation', { name: 'Staff tools' }).waitFor();
    });
  }

  // ---------- controls and pages ----------
  for (const role of ['admin', 'support', 'qa']) {
    page = pages[role];
    await step(`${role}: sees exactly the controls the role may use`, async () => {
      const wrong = [];
      for (const url of [...new Set(CONTROLS.map(([u]) => u))]) {
        await page.goto(ADMIN_URL + url);
        await page.getByText('OFALLTRADZZ').first().waitFor();
        expect(at() === url, `${url} went to ${at()}`);
        for (const [, name, who] of CONTROLS.filter(([u]) => u === url)) {
          const n = await page.getByRole('button', { name, exact: true }).count();
          if ((n > 0) !== who.includes(role)) wrong.push(`${url} ${name}: ${n} shown`);
        }
      }
      expect(!wrong.length, wrong.join('; '));
    });
    await step(`${role}: restricted pages by link and by address`, async () => {
      for (const [url, who] of Object.entries(RESTRICTED_PAGES)) {
        await page.goto(ADMIN_URL);
        const linked = await page.locator(`nav a[href="${url}"]`).count();
        expect((linked > 0) === who.includes(role), `${url} link: ${linked}`);
        for (const address of [url, `${url}/`, `${url}?days=30`]) {
          await page.goto(ADMIN_URL + address);
          expect(at() === (who.includes(role) ? url : '/forbidden'), `${address} went to ${at()}`);
        }
      }
      await page.goto(ADMIN_URL);
      const audit = await page.getByRole('heading', { name: 'Audit log' }).count();
      expect((audit > 0) === (role === 'admin'), `audit log headings: ${audit}`);
    });
  }
  page = pages.qa;
  await step('qa: synthetic accounts only, also when searching for a real one', async () => {
    await page.goto(`${ADMIN_URL}/users`);
    const emails = (await page.locator('table').innerText()).match(/\S+@\S+/g) ?? [];
    expect(emails.length === 6 && emails.every((e) => e.startsWith('qa-')), emails.join());
    await page.goto(`${ADMIN_URL}/users?q=support@local.invalid`);
    await page.getByText('No accounts match.').waitFor();
  });
  page = pages.client;
  await step('client: every page is refused', async () => {
    for (const url of ['/', '/users', '/providers', '/licenses', '/moderation', '/reviews', '/feedback', ...Object.keys(RESTRICTED_PAGES)]) {
      await page.goto(ADMIN_URL + url);
      expect(at() === '/forbidden', `${url} went to ${at()}`);
    }
  });

  // ---------- the server, without the screen ----------
  // Takes the real form from the admin's page and submits it with another role's session,
  // which is what someone who gets hold of a hidden form could do.
  const providerId = sql(`select id from auth.users where email = 'qa-seed-provider-loc@ofalltradzz.invalid'`);
  const licenseId = sql(`select id from public.license_submissions where license_number = 'SEED-0002'`);
  const FORMS = [
    ['Verify', '/providers', providerId, {}, `select verified_at is not null from public.provider_profiles where user_id = '${providerId}'`],
    ['Give free days', '/users', providerId, { plan: 'pro', days: '30' }, `select count(*) > 0 from public.plan_grants where user_id = '${providerId}'`],
    ['Reject', '/licenses', licenseId, { note: 'Submitted by the roles test' }, `select status <> 'pending' from public.license_submissions where id = '${licenseId}'`],
    ['Suspend', '/users', providerId, {}, `select count(*) > 0 from public.account_suspensions where user_id = '${providerId}'`],
    ['Turn on', '/', 'discover', {}, `select enabled from public.feature_flags where key = 'discover'`],
  ];
  const forms = {};
  await step('admin: the forms to replay are on the page', async () => {
    page = pages.admin;
    for (const [button, url, id] of FORMS) {
      const html = (await (await page.context().request.get(ADMIN_URL + url)).text()).replaceAll('<!-- -->', '');
      const form = html.match(/<form[\s\S]*?<\/form>/g).find((f) => f.includes(`value="${id}"`) && f.includes(`>${button}<`));
      expect(form, `no ${button} form for ${id}`);
      forms[button] = Object.fromEntries([...form.matchAll(/<input type="hidden"[^>]*>/g)].map(([i]) => [i.match(/name="([^"]*)"/)[1], i.match(/value="([^"]*)"/)?.[1] ?? '']));
      expect(Object.keys(forms[button]).some((k) => k.startsWith('$ACTION_ID_')), `${button} has no action id`);
    }
  });
  const submit = (role, button, url, extra) => pages[role].context().request.post(ADMIN_URL + url, {
    multipart: { ...forms[button], reason: 'Submitted by the roles test', ...extra }, headers: { origin: ADMIN_URL }, maxRedirects: 0,
  });
  for (const role of ['support', 'qa', 'client']) {
    await step(`${role}: a replayed admin form changes nothing`, async () => {
      for (const [button, url, , extra, changed] of FORMS) {
        const res = await submit(role, button, url, extra);
        expect(res.status() === 303 || res.status() === 307, `${button}: ${res.status()}`);
        expect(new URL(res.headers().location, ADMIN_URL).pathname === '/forbidden', `${button} went to ${res.headers().location}`);
        expect(sql(changed) === 'f', `${button} went through`);
      }
    });
    await step(`${role}: the database refuses the same calls directly`, async () => {
      for (const [fn, args] of [
        ['admin_set_verified', { p_provider: providerId, p_verified: true, p_reason: 'test' }],
        ['admin_grant_plan', { p_user: providerId, p_plan: 'pro', p_days: 30, p_reason: 'test' }],
        ['admin_review_license', { p_id: licenseId, p_approve: false, p_note: 'test' }],
        ['admin_suspend_user', { p_user: providerId, p_reason: 'test' }],
        ['admin_set_flag', { p_key: 'discover', p_enabled: true, p_reason: 'test' }],
      ]) {
        const { error } = await api[role].rpc(fn, args);
        expect(error?.code === '42501', `${fn}: ${error?.code ?? 'went through'}`);
      }
    });
  }
  await step('admin: the same forms do work, so the refusals above mean something', async () => {
    for (const [button, url, , extra, changed] of FORMS) {
      await submit('admin', button, url, extra);
      expect(sql(changed) === 't', `${button} did nothing`);
    }
  });

  // ---------- the whole triage workflow, as QA support ----------
  page = pages.qa;
  await step('qa: resolves and dismisses reports', async () => {
    await page.goto(`${ADMIN_URL}/moderation`);
    for (const [text, button, status] of [['Seed report 1', 'Action taken', 'actioned'], ['Seed report 3', 'Dismiss', 'dismissed']]) {
      const card = page.locator('.card', { hasText: text });
      await card.getByLabel(/^Note/).fill('Checked by the roles test');
      await card.getByRole('button', { name: button }).click();
      await card.waitFor({ state: 'detached' });
      expect(sql(`select status from public.reports where details like '${text}:%'`) === status, text);
    }
  });
  await step('qa: hides a review and shows another again', async () => {
    await page.goto(`${ADMIN_URL}/reviews`);
    for (const [text, button, after] of [['Seed review 2', 'Hide', 'Show'], ['Seed review 4', 'Show', 'Hide']]) {
      const row = page.locator('tr', { hasText: text });
      await row.getByLabel('Reason').fill('Checked by the roles test');
      await row.getByRole('button', { name: button, exact: true }).click();
      await row.getByRole('button', { name: after, exact: true }).waitFor();
    }
  });
  await step('qa: marks feedback as fixed', async () => {
    await page.goto(`${ADMIN_URL}/feedback?status=new`);
    const row = page.locator('tr', { hasText: 'Seed feedback 1' });
    await row.getByLabel('Status').selectOption('fixed');
    await row.getByRole('button', { name: 'Save' }).click();
    await row.waitFor({ state: 'detached' });
  });
  await step('qa: reads license checks without being able to decide them', async () => {
    await page.goto(`${ADMIN_URL}/licenses`);
    await page.getByText('SEED-0001').waitFor();
    await page.getByText('Approving and rejecting is for admins.').waitFor();
  });

  await browser.close();
  if (failed) console.log(`${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.message ?? e); process.exit(1); });
