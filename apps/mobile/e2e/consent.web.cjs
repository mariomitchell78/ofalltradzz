// Round 1 QA regressions in demo mode: sharing is off until chosen (OFT-001), a visit's share is
// told apart from earlier access (OFT-002), the log says who ended it (OFT-003), and the
// sharing controls say what they are and whether they are on (OFT-004).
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
  const signIn = async (email, role) => {
    await p.getByLabel('Email').last().fill(email);
    await p.getByLabel('Password').last().fill('password123');
    await p.getByRole('button', { name: 'Sign in' }).click();
    if (role) { await p.getByText(role).click(); await p.getByRole('button', { name: 'Continue' }).click(); }
    await p.waitForTimeout(800);
  };
  const tab = async (name) => {
    const t = p.getByText(name, { exact: true }).last();
    if (!(await t.isVisible())) { await p.goto('http://localhost:8123/'); await p.waitForTimeout(1000); }
    await p.getByText(name, { exact: true }).last().click();
  };
  const signOut = async (name) => { await tab(name); await vis(p.getByRole('button', { name: 'Sign out' })).click(); await p.getByRole('button', { name: 'Sign in' }).waitFor(); };
  const goLive = async (name) => {
    await tab('Studio');
    await p.getByRole('button', { name: /^Services\./ }).click();
    await p.getByRole('button', { name: 'Add a service' }).click();
    await p.getByRole('textbox', { name: 'Service name' }).fill('Fade');
    await p.getByRole('textbox', { name: 'Price ($)' }).fill('40');
    await p.getByRole('button', { name: 'Save service' }).click();
    await p.getByText('$40 · 1 hr').waitFor();
    await p.goBack();
    await p.getByRole('button', { name: /^Hours and time off\./ }).click();
    await vis(p.getByRole('button', { name: 'Closed' })).click();
    await p.getByRole('button', { name: 'Save hours' }).click();
    await p.getByText('Hours saved.').waitFor();
    await p.goBack();
    await p.getByRole('button', { name: /^Profile\./ }).click();
    await p.getByRole('textbox', { name: 'Business name' }).fill(name);
    await p.getByRole('button', { name: 'Live: take bookings' }).click();
    await p.getByRole('button', { name: 'Save profile' }).click();
    await p.getByText('Saved. Your profile is live.').waitFor();
    await p.goBack();
  };
  const KEY = 'ofalltradzz-demo-data.v1.json';
  const grants = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}').sharing?.grants ?? [], KEY);
  const equal = (what, got, want) => { if (got !== want) throw new Error(`${what}: expected ${want}, got ${got}`); };
  const sharing = () => p.getByRole('switch', { name: 'Share my record with Vee Studio for this visit' });
  // Books Fade three or more days ahead and returns the appointment id.
  const book = async (days, share) => {
    const d = new Date(); d.setDate(d.getDate() + days);
    const { svc, pro } = await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)).booking.services[0]; return { svc: s.id, pro: s.providerId }; }, KEY);
    await p.goto(`http://localhost:8123/book?service=${svc}&provider=${pro}`);
    await p.getByRole('button', { name: new RegExp(`^${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}, `) }).click();
    await p.getByRole('button', { name: /^\d{1,2}:\d{2}\s?(AM|PM)$/ }).first().click();
    equal('sharing switch before any tap', await sharing().getAttribute('aria-checked'), 'false');
    if (share) { await sharing().click(); equal('sharing switch after a tap', await sharing().getAttribute('aria-checked'), 'true'); }
    await p.getByRole('button', { name: 'Request appointment' }).click();
    await p.getByText('Request sent. You will see here when it is confirmed.').waitFor();
    return new URL(p.url()).pathname.split('/').pop();
  };
  await p.goto('http://localhost:8123/');

  await step('set up: a provider open every day, and a client with a hair record', async () => {
    await signIn('vee@example.com', 'I provide beauty services');
    await goLive('Vee Studio');
    await p.evaluate((k) => {
      const d = JSON.parse(localStorage.getItem(k));
      const h = d.booking.hours;
      const pro = Object.keys(h).find((x) => h[x].length) ?? null;
      if (!pro) throw new Error('no hours saved');
      h[pro] = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ ...h[pro][0], weekday }));
      localStorage.setItem(k, JSON.stringify(d));
    }, KEY);
    await p.goto('http://localhost:8123/'); // the app keeps its data in memory until a reload
    await p.waitForTimeout(800);
    await signOut('Studio');
    await signIn('dee@example.com', 'I get beauty services');
    await p.goto('http://localhost:8123/record/hair');
    await p.getByRole('button', { name: '4C', exact: true }).click();
    await p.getByRole('button', { name: 'Save' }).click();
    await p.waitForTimeout(500);
  });

  let shared = '', plain = '';
  await step('OFT-001: booking without touching the switch shares nothing', async () => {
    plain = await book(3, false);
    await p.getByText(/^Not shared for this visit\./).waitFor();
    equal('shares', (await grants()).length, 0);
  });
  await step('OFT-001: turning the switch on shares for that booking only', async () => {
    shared = await book(4, true);
    await p.getByText(/^Shared with Vee Studio for this visit: Hair\./).waitFor();
    const g = await grants();
    equal('shares', g.length, 1);
    equal('share belongs to', g[0].appointmentId, shared);
  });
  await shot(p, 'consent-shared-visit');
  await step('OFT-002: another visit says it is not shared, and names the earlier access', async () => {
    await p.goto(`http://localhost:8123/appointment/${plain}`);
    await p.getByText(/^Not shared for this visit\./).waitFor();
    await p.getByText(/^Vee Studio already has access you gave earlier\./).waitFor();
    await p.getByText(/^Shared for your Fade visit on .*: Hair, until /).waitFor();
    equal('visit-specific message', await p.getByText(/^Shared with Vee Studio for this visit/).count(), 0);
  });
  await shot(p, 'consent-earlier-access');
  await step('OFT-004: Privacy says which access each button turns off', async () => {
    await p.goto('http://localhost:8123/privacy');
    await p.getByRole('button', { name: /^Turn off access for vee, shared for your Fade visit on / }).waitFor();
  });
  await step('OFT-003: stopping it yourself is logged as yours', async () => {
    await p.goto(`http://localhost:8123/appointment/${shared}`);
    await p.getByRole('button', { name: 'Stop sharing for this visit' }).click();
    await p.getByText(/^Not shared for this visit\./).waitFor();
    await p.goto('http://localhost:8123/privacy');
    await p.getByText('vee lost access (you turned it off)').waitFor();
    equal('automatic endings', await p.getByText(/lost access automatically/).count(), 0);
  });
  await step('OFT-003: cancelling the visit is logged as automatic', async () => {
    await p.goto(`http://localhost:8123/appointment/${shared}`);
    await p.getByRole('button', { name: 'Share my record with this visit' }).click();
    await p.getByText(/^Shared with Vee Studio for this visit/).waitFor();
    await p.getByRole('button', { name: 'Cancel appointment' }).click();
    await p.getByRole('button', { name: 'Confirm cancellation' }).click();
    await p.getByText('Cancelled.').waitFor();
    await p.goto('http://localhost:8123/privacy');
    await p.getByText(/lost access automatically \(the visit was cancelled\)/).waitFor();
    equal('manual endings', await p.getByText(/lost access \(you turned it off\)/).count(), 1);
  });
  await shot(p, 'consent-access-log');
  await step('OFT-004: Share controls have roles, group names and states', async () => {
    await p.goto('http://localhost:8123/share');
    const box = p.getByRole('group', { name: 'Sections to share' }).getByRole('checkbox', { name: 'Hair', exact: true });
    equal('Hair', await box.getAttribute('aria-checked'), 'true');
    await box.click();
    equal('Hair after a tap', await box.getAttribute('aria-checked'), 'false');
    const time = p.getByRole('radiogroup', { name: 'How long to share' });
    equal('visit', await time.getByRole('radio', { name: 'This visit (12 hours)' }).getAttribute('aria-checked'), 'true');
    await time.getByRole('radio', { name: '30 days' }).click();
    equal('30 days', await time.getByRole('radio', { name: '30 days' }).getAttribute('aria-checked'), 'true');
    equal('radios on', await time.locator('[aria-checked="true"]').count(), 1);
    const photos = p.getByRole('switch', { name: 'Include progress photos' });
    equal('photos', await photos.getAttribute('aria-checked'), 'false');
    equal('photos description', await photos.evaluate((el) => document.getElementById(el.getAttribute('aria-describedby'))?.textContent), 'Off by default.');
  });
  await step('OFT-004: other pills announce whether they are pressed', async () => {
    await p.goto('http://localhost:8123/record/hair');
    equal('4C', await p.getByRole('button', { name: '4C', exact: true }).getAttribute('aria-pressed'), 'true');
    equal('4A', await p.getByRole('button', { name: '4A', exact: true }).getAttribute('aria-pressed'), 'false');
  });

  await b.close();
  if (errors.length) { console.log('errors', errors); process.exit(1); }
})();
