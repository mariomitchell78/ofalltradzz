// Phase 4 provider tools in demo mode: booking link, client profile, rebook, formula with an
// allergy warning, earnings, dashboard, waitlist and the free Pro trial.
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
  const signOut = async (name) => { await tab(name); await vis(p.getByRole('button', { name: 'Sign out' })).click(); await p.getByRole('button', { name: 'Sign in' }).waitFor(); };
  const tab = async (name) => {
    const t = p.getByText(name, { exact: true }).last();
    if (!(await t.isVisible())) { await p.goto('http://localhost:8123/'); await p.waitForTimeout(1000); }
    await p.getByText(name, { exact: true }).last().click();
  };
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const today = new Date();
  const dayLabel = (d) => new RegExp(`^${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}, ${d.toLocaleDateString('en-US', { month: 'long' })}`);
  const timeChip = /^\d{1,2}:\d{2}\s?(AM|PM)$/;
  await p.goto('http://localhost:8123/');

  await step('provider sets up, then saves a booking link with a QR code', async () => {
    await signIn('crown@example.com', 'I provide beauty services');
    await tab('Studio');
    await p.getByRole('button', { name: /^Services\./ }).click();
    await p.getByRole('button', { name: 'Add a service' }).click();
    await p.getByRole('textbox', { name: 'Service name' }).fill('Gloss');
    await p.getByRole('textbox', { name: 'Price ($)' }).fill('85');
    await p.getByRole('button', { name: 'Save service' }).click();
    await p.getByText('$85 · 1 hr').waitFor();
    await p.goBack();
    await p.getByRole('button', { name: /^Hours and time off\./ }).click();
    await vis(p.getByRole('button', { name: 'Closed' })).click();
    await vis(p.getByRole('button', { name: 'Closed' })).click();
    await p.getByRole('button', { name: 'Add a second block' }).first().click();
    await p.getByRole('button', { name: 'Save hours' }).click();
    await p.getByText('Hours saved.').waitFor();
    await p.goBack();
    await p.getByRole('button', { name: /^Profile\./ }).click();
    await p.getByRole('textbox', { name: 'Business name' }).fill('Crown Studio');
    await p.getByRole('textbox', { name: 'City' }).fill('Las Vegas');
    await p.getByRole('button', { name: 'Live: take bookings' }).click();
    await p.getByRole('button', { name: 'Save profile' }).click();
    await p.getByText('Saved. Your profile is live.').waitFor();
    await p.goBack();
    await p.getByRole('button', { name: /^Booking link and QR code\./ }).click();
    const field = p.getByRole('textbox', { name: 'Link name' });
    if ((await field.inputValue()) !== 'crown-studio') throw new Error(`suggested ${await field.inputValue()}`);
    await field.fill('Bad Name');
    await p.getByRole('button', { name: 'Save link' }).click();
    await p.getByText(/Use 3 to 30 letters/).waitFor();
    await field.fill('crown-studio');
    await p.getByRole('button', { name: 'Save link' }).click();
    await p.getByText('Your booking link is saved.').waitFor();
    await p.getByLabel('QR code for https://mariomitchell78.github.io/ofalltradzz/p/#crown-studio').waitFor();
    await p.goBack();
  });
  await shot(p, 'p4-link');

  await step('a second shift on a day adds more open times', async () => {
    await p.getByRole('button', { name: /^Hours and time off\./ }).click();
    await vis(p.getByRole('textbox', { name: /opens again/ })).waitFor();
    await p.goBack();
  });

  await step('clients open the booking link in the app, join a waitlist and request a time', async () => {
    await signOut('Studio');
    await signIn('jo@example.com', 'I get beauty services');
    await p.goto('http://localhost:8123/p/crown-studio');
    await p.getByRole('button', { name: 'Book Gloss' }).click();
    await p.getByRole('button', { name: 'No time works? Join the waitlist' }).click();
    await p.getByRole('button', { name: 'Join the waitlist', exact: true }).click();
    await p.getByText('Waiting for a time to open.').waitFor();
    await signOut('Home');
    await signIn('maya@example.com', 'I get beauty services');
    await p.goto('http://localhost:8123/p/crown-studio');
    await p.getByRole('button', { name: 'Book Gloss' }).click();
    await p.getByRole('button', { name: dayLabel(tomorrow) }).click();
    await vis(p.getByRole('button', { name: timeChip })).click();
    await p.getByRole('button', { name: 'Request appointment' }).click();
    await p.getByText('Request sent. You will see here when it is confirmed.').waitFor();
  });

  await step('provider completes a visit today and sets the next visit', async () => {
    await p.goto('http://localhost:8123/');
    await signOut('Home');
    await signIn('crown@example.com');
    await tab('Calendar');
    await p.getByRole('button', { name: 'New appointment' }).click();
    await p.getByRole('button', { name: 'maya', exact: true }).click();
    await p.getByRole('button', { name: /^Gloss · 1 hr$/ }).click();
    await p.getByRole('button', { name: dayLabel(today) }).click();
    await p.getByRole('textbox', { name: 'Or another time (HH:MM)' }).fill('00:05');
    await p.getByRole('button', { name: 'Book client' }).click();
    await p.getByRole('button', { name: 'Mark completed' }).click();
    await p.getByText(/Marked completed/).waitFor();
    await p.getByText('When should they come back?').waitFor();
    await p.getByRole('button', { name: '6 wks' }).click();
    await p.getByText(/^Due back /).waitFor();
    await p.getByRole('button', { name: 'Book their next visit' }).waitFor();
  });

  await step('provider saves a formula and is warned about a shared allergy only when shared', async () => {
    await p.getByRole('button', { name: 'Add formula' }).click();
    await p.getByText(/has not shared their sensitivities/).waitFor();
    await p.getByRole('button', { name: 'Add a product to the catalog' }).click();
    await p.getByRole('textbox', { name: 'Brand' }).fill('Acme');
    await p.getByRole('textbox', { name: 'Product name' }).fill('Gloss 7N');
    await p.getByRole('button', { name: 'Ammonia' }).click();
    await p.getByRole('button', { name: 'Add product' }).click();
    await p.getByText('Contains Ammonia').waitFor();
    await p.getByRole('textbox', { name: 'Amount' }).fill('30 g');
    await p.getByRole('textbox', { name: 'Processing time (minutes)' }).fill('25');
    await p.getByRole('button', { name: 'Save formula' }).click();
    await p.getByRole('button', { name: 'Client profile' }).click();
    await p.getByText('Acme Gloss 7N, 30 g').waitFor();
    await p.getByText('25 min').waitFor();
    await p.getByRole('button', { name: 'Reuse' }).click();
    if ((await p.getByRole('textbox', { name: 'Amount' }).inputValue()) !== '30 g') throw new Error('reuse did not copy the amount');
    await p.goBack();
  });
  await shot(p, 'p4-client');

  await step('provider keeps a private note and tags, and finds the client by tag', async () => {
    await p.getByRole('textbox', { name: 'Only you see this' }).fill('Prefers low heat');
    await p.getByRole('button', { name: 'Save note' }).click();
    await p.getByText('Note saved.').waitFor();
    await p.getByRole('textbox', { name: 'New tag' }).fill('VIP');
    await p.getByRole('button', { name: 'Add', exact: true }).click();
    await p.getByText('Tag added.').waitFor();
    await p.getByText(/^Next visit due /).waitFor();
    await tab('Clients');
    await p.getByRole('textbox', { name: 'Search clients' }).fill('vip');
    await vis(p.getByRole('button', { name: 'maya, open client' })).waitFor();
    await p.getByRole('textbox', { name: 'Search clients' }).fill('nobody');
    await p.getByText('No clients match.').waitFor();
  });

  await step('provider records a tip and sees estimated earnings', async () => {
    await tab('Studio');
    await p.getByRole('button', { name: /^Earnings \(estimated\)\./ }).click();
    await p.getByText('This is an estimate from your listed prices and what you record. OFALLTRADZZ does not take payments yet.').waitFor();
    await p.getByLabel('This week: $85', { exact: false }).waitFor();
    await p.getByRole('button', { name: 'Record an amount' }).click();
    await p.getByRole('button', { name: 'Tip', exact: true }).click();
    await p.getByRole('textbox', { name: 'Amount' }).fill('15');
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText('Tip of $15 recorded.').waitFor();
    await p.getByLabel(/^This week: \$100/).waitFor();
    await p.goBack();
  });

  await step('Today shows the week dashboard', async () => {
    await tab('Today');
    await vis(p.getByLabel(/^Bookings: [12], 1 completed/)).waitFor();
    await vis(p.getByLabel(/^Chair use: /)).waitFor();
    await vis(p.getByLabel(/^New clients: /)).waitFor();
  });
  await shot(p, 'p4-today');

  await step('week view lists the booking, and a cancellation tells the waitlist', async () => {
    await tab('Calendar');
    await vis(p.getByRole('button', { name: 'Week', exact: true })).click();
    await vis(p.getByText(/Waitlist \(1\)/)).waitFor();
    await vis(p.getByRole('button', { name: /1 booked/ })).waitFor();
    await tab('Today');
    await vis(p.getByRole('button', { name: /Gloss with maya, .*Waiting for approval/ })).click();
    await p.getByRole('button', { name: 'Decline' }).click();
    await p.getByText('Declined.').waitFor();
    await p.goBack();
  });

  await step('a free Pro trial starts without any charge', async () => {
    await tab('Studio');
    await p.getByRole('button', { name: /^OFALLTRADZZ Pro\./ }).click();
    await p.getByRole('button', { name: 'Start 30-day free trial of Pro' }).click();
    await p.getByText(/You're on Pro \(free trial\)\. 30 days left\. Nothing will be charged\./).waitFor();
    await p.goBack();
  });

  await step('the waiting client sees that a time opened', async () => {
    await signOut('Studio');
    await signIn('jo@example.com');
    await tab('Visits');
    await p.getByText('A time opened up. Book it before someone else does.').waitFor();
  });
  await shot(p, 'p4-waitlist');

  console.log('errors', errors);
  await b.close();
  process.exit(errors.length ? 1 : 0);
})();
