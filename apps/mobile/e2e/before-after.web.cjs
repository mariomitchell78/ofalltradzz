// Phase 6 slice B in demo mode: before and after with the client's OK, published to the
// provider's portfolio only after approval, and taken down when the client withdraws.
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
    await p.getByText('1 hr · $40').waitFor();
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
  const ids = async () => p.evaluate(() => {
    const acc = JSON.parse(localStorage.getItem('ofalltradzz.demo.v1')).accounts;
    return Object.fromEntries(acc.map((a) => [a.email, a.id]));
  });

  await step('a client and a provider with a finished visit', async () => {
    await signIn('bao@example.com', 'I get beauty services');
    await signOut('Home');
    await signIn('pia@example.com', 'I provide beauty services');
    await goLive('Pia Studio');
    const id = await ids();
    await p.evaluate(({ pia, bao }) => {
      const key = 'ofalltradzz-demo-data.v1.json';
      const d = JSON.parse(localStorage.getItem(key) || '{}');
      const start = new Date(Date.now() - 2 * 86400000).toISOString();
      const end = new Date(Date.now() - 2 * 86400000 + 3600000).toISOString();
      d.booking.appts.push({ id: 'appt-ba-1', providerId: pia, providerName: 'Pia Studio', clientId: bao, providerClientId: null, clientName: 'bao', serviceId: null, serviceName: 'Fade', startsAt: start, endsAt: end, status: 'completed', clientNote: null, cancelReason: null, cancelledBy: null, priceCents: 4000, blockedUntil: end, createdAt: start });
      localStorage.setItem(key, JSON.stringify(d));
    }, { pia: id['pia@example.com'], bao: id['bao@example.com'] });
  });

  await step('the provider takes a before and after and asks for the OK', async () => {
    await p.goto('http://localhost:8123/appointment/appt-ba-1?as=provider');
    await vis(p.getByRole('button', { name: 'Before and after' })).click();
    await p.getByRole('button', { name: 'Ask bao for OK' }).click();
    await p.getByText('Add a before and an after photo.').waitFor();
    for (const which of ['Before', 'After']) {
      const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: `Add ${which} photo` }).click()]);
      await fc.setFiles('./e2e/fixtures/photo.jpg');
      await p.getByRole('button', { name: `Retake ${which} photo` }).waitFor();
    }
    await p.getByRole('textbox', { name: 'Caption (optional)' }).fill('Fresh fade');
    await p.getByRole('button', { name: 'Ask bao for OK' }).click();
    await p.getByText(/Sent\. bao will see it/).waitFor();
    await p.getByText('Waiting for their OK').waitFor();
    if (await p.getByRole('button', { name: 'Add to portfolio' }).count()) throw new Error('could publish before the OK');
  });
  await shot(p, 'p6-ba-request');

  await step('the client says yes', async () => {
    await p.goto('http://localhost:8123/');
    await p.waitForTimeout(800);
    await signOut('Studio');
    await signIn('bao@example.com');
    await tab('Visits');
    await p.getByText('A provider asked to show your before and after').waitFor();
    await p.getByRole('button', { name: 'Review the request' }).click();
    await p.getByText('Pia Studio asks to show this').waitFor();
    await p.getByText('Fresh fade').waitFor();
    await p.getByRole('button', { name: 'Yes, they can show it' }).click();
    await p.getByText('You said yes.').waitFor();
  });
  await shot(p, 'p6-ba-client');

  await step('the provider adds it to the portfolio, and it shows as B/A', async () => {
    await p.goto('http://localhost:8123/');
    await p.waitForTimeout(800);
    await signOut('Home');
    await signIn('pia@example.com');
    await p.goto('http://localhost:8123/business/before-after');
    await p.getByRole('button', { name: 'Add to portfolio' }).click();
    await p.getByText('Added to your portfolio.').waitFor();
    await p.getByText('On your portfolio').waitFor();
    const id = await ids();
    await p.goto(`http://localhost:8123/provider/${id['pia@example.com']}`);
    await p.getByText('B/A').first().waitFor();
  });

  await step('the client withdraws and it comes down', async () => {
    await p.goto('http://localhost:8123/');
    await p.waitForTimeout(800);
    await signOut('Studio');
    await signIn('bao@example.com');
    await p.goto('http://localhost:8123/before-after');
    await p.getByRole('button', { name: 'Withdraw my OK' }).click();
    await p.getByText('You withdrew your OK. It is off their portfolio.').waitFor();
    const id = await ids();
    await p.goto(`http://localhost:8123/provider/${id['pia@example.com']}`);
    await p.getByText('Pia Studio').first().waitFor();
    await p.waitForTimeout(800);
    if (await p.getByText('B/A').count()) throw new Error('still on the portfolio');
  });

  if (errors.length) console.log('errors', errors);
  await b.close();
})();
