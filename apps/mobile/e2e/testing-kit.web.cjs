// Phase 6 slice A in demo mode: "Report a problem", the version label, the test tour checklist,
// and that sample-data buttons and the test bar stay hidden when the testing kit is off
// (demo mode and production). The sample data itself is database-only and covered by pgTAP.
const { chromium } = require('playwright');
const shot = async (p, n) => { await p.waitForTimeout(600); await p.screenshot({ path: `./e2e-shots/${n}.png` }); };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
  const errors = [];
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('pageerror', (e) => errors.push(String(e)));
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n').slice(0, 12).join('\n')); await shot(p, 'fail'); console.log((await p.locator('body').innerText()).slice(0, 1500)); await b.close(); process.exit(1); } };
  const vis = (l) => l.filter({ visible: true }).first();
  await p.goto('http://localhost:8123/');

  await step('a client sees the version and can report a problem', async () => {
    await p.getByLabel('Email').last().fill('tess@example.com');
    await p.getByLabel('Password').last().fill('password123');
    await p.getByRole('button', { name: 'Sign in' }).click();
    await p.getByText('I get beauty services').click();
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForTimeout(800);
    await vis(p.getByText(/^Version /)).waitFor();
    if (await p.getByRole('button', { name: 'Open the test tour' }).count()) throw new Error('tour shown with testing off');
    if (await p.getByRole('button', { name: 'Provider view' }).count()) throw new Error('test bar shown with testing off');
    await vis(p.getByRole('button', { name: 'Report a problem' })).click();
    await p.getByRole('button', { name: 'Send' }).click();
    await p.getByText('Write a few words about what happened.').waitFor();
    await p.getByRole('textbox', { name: 'What happened' }).fill('The share code screen was slow');
    await p.getByRole('button', { name: 'Send' }).click();
    await p.getByText(/Thanks\. It's been sent/).waitFor();
  });
  await shot(p, 'p6-feedback');

  await step('the test tour lists tasks, ticks persist, and sample data is hidden when off', async () => {
    await p.goto('http://localhost:8123/test-tour');
    await p.getByText('Look at your beauty record').waitFor();
    if (await p.getByRole('button', { name: 'Load sample data' }).count()) throw new Error('sample data offered with testing off');
    await p.getByRole('checkbox', { name: 'Done: Look at your beauty record' }).click();
    await p.getByText(/^1 of \d+ done/).waitFor();
    await p.reload();
    await p.getByText(/^1 of \d+ done/).waitFor();
  });
  await shot(p, 'p6-tour');

  if (errors.length) { console.log('errors', errors); }
  await b.close();
})();
