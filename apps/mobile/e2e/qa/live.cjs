// Runs against the published QA site and the hosted test project (not demo mode).
// QA_URL, QA_CREDENTIALS_FILE (from accounts.mjs) and optionally QA_COMMIT.
const { chromium } = require('playwright');
const creds = JSON.parse(require('node:fs').readFileSync(process.env.QA_CREDENTIALS_FILE, 'utf8'));
const URL_ = process.env.QA_URL.replace(/\/$/, '');
const API = 'https://krrspwqgaodqeewmivgr.supabase.co';
const commit = (process.env.QA_COMMIT ?? '').slice(0, 7);
const timeChip = /^\d{1,2}:\d{2}\s?(AM|PM)$/;

(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const errors = [];
  let apiCalls = 0;
  const open = async (who) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', timezoneId: 'America/Los_Angeles' });
    const p = await ctx.newPage();
    p.setDefaultTimeout(30_000);
    p.on('pageerror', (e) => errors.push(`${who}: ${e}`));
    p.on('request', (r) => {
      const u = r.url();
      if (u.startsWith(API)) apiCalls++;
      else if (/^https?:/.test(u) && !u.startsWith(URL_)) errors.push(`${who}: unexpected host ${new URL(u).host}`);
    });
    p.on('response', (r) => { if (r.url().startsWith(API) && r.status() >= 500) errors.push(`${who}: ${r.status()} ${new URL(r.url()).pathname}`); });
    await p.goto(`${URL_}/sign-in`);
    return p;
  };
  const fill = async (p, email, password) => {
    await p.getByLabel('Email').last().fill(email);
    await p.getByLabel('Password').last().fill(password);
    await p.getByRole('button', { name: 'Sign in' }).click();
  };
  const enter = async (who, landing) => {
    const p = await open(who);
    await fill(p, creds[who].email, creds[who].password);
    await p.waitForURL(landing);
    return p;
  };
  let current;
  const step = async (name, fn) => {
    try { await fn(); console.log('ok  ', name); }
    catch (e) {
      console.log('FAIL', name, String(e).split('\n').slice(0, 12).join('\n'));
      if (current) console.log((await current.locator('body').innerText()).slice(0, 1500));
      await b.close();
      process.exit(1);
    }
  };

  await step('sign-in shows the build, no demo mode, and refuses a wrong password', async () => {
    const p = (current = await open('anonymous'));
    await p.getByText(commit ? `qa · ${commit}` : /qa · /).waitFor();
    if (await p.getByText('Demo mode').count()) throw new Error('demo mode is on');
    await fill(p, creds.client1.email, 'wrong-password-123');
    await p.getByText('That email and password did not match').waitFor();
    await p.context().close();
  });

  let c1, p1;
  await step('client 1 signs in; no testing kit, and the record comes from the database', async () => {
    c1 = current = await enter('client1', '**/home');
    await c1.waitForTimeout(2000);
    for (const t of ['Open the test tour', 'Tests', 'Demo mode']) if (await c1.getByText(t, { exact: t === 'Tests' }).count()) throw new Error(`"${t}" is showing`);
    await c1.goto(`${URL_}/record/hair`); // a direct link, so it also checks page refreshes
    await c1.getByRole('button', { name: '4C', exact: true }).waitFor();
  });
  await step('Discover lists the QA providers and no sample providers', async () => {
    await c1.goto(`${URL_}/discover`);
    await c1.getByRole('button', { name: /QA Loc Studio/ }).first().waitFor();
    await c1.getByRole('button', { name: /QA Color Bar/ }).first().waitFor();
    if (await c1.getByText('(sample)').count()) throw new Error('sample providers are listed');
  });
  await step('client 1 requests a booking', async () => {
    await c1.getByRole('button', { name: /QA Loc Studio/ }).first().click();
    await c1.getByRole('button', { name: 'Book QA Retwist' }).click();
    const d = new Date(Date.now() + 2 * 86_400_000);
    const part = (o) => d.toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', ...o });
    await c1.getByRole('button', { name: new RegExp(`^${part({ weekday: 'short' })} ${part({ day: 'numeric' })}, ${part({ month: 'long' })}`) }).click();
    await c1.getByRole('button', { name: timeChip }).first().click();
    await c1.getByRole('button', { name: 'Request appointment' }).click();
    await c1.getByText('Request sent. You will see here when it is confirmed.').waitFor();
  });
  await step('provider 1 sees it (nothing confirmed it automatically) and approves', async () => {
    p1 = current = await enter('provider1', '**/pro/today');
    await p1.getByText(/Requests waiting for you/).waitFor();
    await p1.getByRole('button', { name: /QA Retwist with Avery/ }).filter({ visible: true }).first().click();
    await p1.getByRole('button', { name: 'Approve request' }).click();
    await p1.getByText('Approved. The client sees it as confirmed.').waitFor();
  });
  await step('client 1 sees it confirmed after a refresh', async () => {
    current = c1;
    await c1.reload();
    await c1.getByText('Confirmed').filter({ visible: true }).first().waitFor();
  });
  await step('client 2 and provider 2 sign in', async () => {
    current = await enter('client2', '**/home');
    current = await enter('provider2', '**/pro/today');
  });
  if (!apiCalls) errors.push('no calls reached the test project');
  if (errors.length) { console.log('FAIL errors:\n' + [...new Set(errors)].join('\n')); await b.close(); process.exit(1); }
  console.log(`ok   ${apiCalls} calls, all to the test project`);
  await b.close();
})();
