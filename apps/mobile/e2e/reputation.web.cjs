// Phase 6 slice B in demo mode: reviews after a finished visit, ratings on Discover and the
// provider profile, provider replies, and the portfolio screen.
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

  await step('a provider goes live and finds Portfolio and Reviews in Studio', async () => {
    await signIn('nia@example.com', 'I provide beauty services');
    await goLive('Nia Studio');
    await p.getByRole('button', { name: /^Portfolio\./ }).click();
    await p.getByText(/No photos yet/).waitFor();
    await vis(p.getByRole('button', { name: 'Choose photo' })).waitFor();
    await p.goBack();
    await p.getByRole('button', { name: /^Reviews\./ }).click();
    await p.getByText('No reviews yet').waitFor();
    await p.goBack();
    await signOut('Studio');
  });

  await step('a client reviews a finished visit with stars and chips', async () => {
    await signIn('cara@example.com', 'I get beauty services');
    await p.evaluate(() => {
      const acc = JSON.parse(localStorage.getItem('ofalltradzz.demo.v1')).accounts;
      const nia = acc.find((a) => a.email === 'nia@example.com').id;
      const cara = acc.find((a) => a.email === 'cara@example.com').id;
      const key = 'ofalltradzz-demo-data.v1.json';
      const d = JSON.parse(localStorage.getItem(key) || '{}');
      const start = new Date(Date.now() - 3 * 86400000).toISOString();
      const end = new Date(Date.now() - 3 * 86400000 + 3600000).toISOString();
      d.booking.appts.push({ id: 'appt-review-1', providerId: nia, providerName: 'Nia Studio', clientId: cara, providerClientId: null, clientName: 'cara', serviceId: null, serviceName: 'Fade', startsAt: start, endsAt: end, status: 'completed', clientNote: null, cancelReason: null, cancelledBy: null, priceCents: 4000, blockedUntil: end, createdAt: start });
      localStorage.setItem(key, JSON.stringify(d));
    });
    await p.goto('http://localhost:8123/visits');
    await p.getByText('How did your last visit go?').waitFor();
    await p.getByRole('button', { name: 'Review a visit' }).click();
    await p.getByRole('button', { name: 'Write a review' }).click();
    await p.getByText('Rate your fade with Nia Studio').waitFor();
    await p.getByRole('button', { name: 'Post review' }).click();
    await p.getByText('Pick 1 to 5 stars.').waitFor();
    await p.getByRole('radio', { name: '5 stars' }).click();
    await p.getByText('Excellent').waitFor();
    await p.getByRole('button', { name: 'On time' }).click();
    await p.getByRole('textbox', { name: 'Tell others about it (optional)' }).fill('Clean fade, quick and friendly.');
    await p.getByRole('button', { name: 'Post review' }).click();
    await p.getByText(/Your review is posted with your first name only/).waitFor();
  });
  await shot(p, 'p6-review');

  await step('the rating shows on Discover and the review on the provider profile', async () => {
    await p.goto('http://localhost:8123/discover');
    await vis(p.getByText('Nia Studio')).waitFor();
    await vis(p.getByText('(1 review)')).waitFor();
    await vis(p.getByText('Nia Studio')).click();
    await p.getByText('“Clean fade, quick and friendly.”').waitFor();
    await p.getByText('On time').waitFor();
    await p.getByText(/cara · Fade · Verified visit/).waitFor();
  });
  await shot(p, 'p6-provider-reviews');

  await step('the provider replies in public', async () => {
    await p.goto('http://localhost:8123/');
    await p.waitForTimeout(800);
    await signOut('Home');
    await signIn('nia@example.com');
    await tab('Studio');
    await p.getByRole('button', { name: /^Reviews\./ }).click();
    await vis(p.getByRole('button', { name: 'Reply', exact: true })).click();
    await p.getByRole('textbox', { name: 'Your public reply' }).fill('Thanks Cara, see you in 3 weeks!');
    await p.getByRole('button', { name: 'Post reply' }).click();
    await p.getByText('Reply from the provider').waitFor();
    await p.getByText('Thanks Cara, see you in 3 weeks!').waitFor();
  });

  if (errors.length) console.log('errors', errors);
  await b.close();
})();
