// Phase 6 slice B in demo mode: Studio's month card and the rebook campaign, which messages
// a client who is due and has nothing booked, once.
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
  await p.goto('http://localhost:8123/');

  await step('a provider with a client due for a rebook', async () => {
    await signIn('rue@example.com', 'I get beauty services');
    await signOut('Home');
    await signIn('kai@example.com', 'I provide beauty services');
    await goLive('Kai Studio');
    await p.evaluate(() => {
      const acc = JSON.parse(localStorage.getItem('ofalltradzz.demo.v1')).accounts;
      const kai = acc.find((a) => a.email === 'kai@example.com').id;
      const rue = acc.find((a) => a.email === 'rue@example.com').id;
      const key = 'ofalltradzz-demo-data.v1.json';
      const d = JSON.parse(localStorage.getItem(key) || '{}');
      const start = new Date(Date.now() - 7 * 7 * 86400000).toISOString();
      const end = new Date(Date.now() - 7 * 7 * 86400000 + 3600000).toISOString();
      d.booking.appts.push({ id: 'appt-camp-1', providerId: kai, providerName: 'Kai Studio', clientId: rue, providerClientId: null, clientName: 'rue', serviceId: null, serviceName: 'Fade', startsAt: start, endsAt: end, status: 'completed', clientNote: null, cancelReason: null, cancelledBy: null, priceCents: 4000, blockedUntil: end, createdAt: start });
      localStorage.setItem(key, JSON.stringify(d));
    });
    await p.reload();
    await p.waitForTimeout(1000);
    await tab('Studio');
    await vis(p.getByText(/^Earned in /)).waitFor();
    await vis(p.getByText('Rebook campaign')).waitFor();
  });
  await shot(p, 'p6-studio-month');

  await step('turning the campaign on messages the client who is due, once', async () => {
    await vis(p.getByRole('button', { name: 'Set it up' })).click();
    await p.getByRole('switch', { name: 'Campaign on' }).click();
    await p.getByRole('textbox', { name: 'Message' }).fill('Hi {name}, ready for your next {service}?');
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText(/1 client was due and got it now/).waitFor();
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText(/No one is due right now/).waitFor();
  });

  await step('the client gets the message in Inbox', async () => {
    await p.goto('http://localhost:8123/');
    await p.waitForTimeout(800);
    await signOut('Studio');
    await signIn('rue@example.com');
    await tab('Inbox');
    await vis(p.getByText('Kai Studio')).click();
    await p.getByText('Hi rue, ready for your next fade?').last().waitFor();
  });

  if (errors.length) console.log('errors', errors);
  await b.close();
})();
