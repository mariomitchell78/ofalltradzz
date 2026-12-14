// Phase 3 messaging in demo mode: a booking connects the pair, they message, then report and block.
const { chromium } = require('playwright');
const shot = async (p, n) => { await p.waitForTimeout(600); await p.screenshot({ path: `./e2e-shots/${n}.png` }); };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
  const errors = [];
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('pageerror', (e) => errors.push(String(e)));
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n').slice(0, 8).join('\n')); await shot(p, 'fail'); console.log((await p.locator('body').innerText()).slice(0, 1200)); await b.close(); process.exit(1); } };
  const signIn = async (email, role) => {
    await p.getByLabel('Email').last().fill(email);
    await p.getByLabel('Password').last().fill('password123');
    await p.getByRole('button', { name: 'Sign in' }).click();
    if (role) { await p.getByText(role).click(); await p.getByRole('button', { name: 'Continue' }).click(); }
    await p.waitForTimeout(800);
  };
  const signOut = async (tab) => { await p.getByText(tab, { exact: true }).last().click(); await p.getByRole('button', { name: 'Sign out' }).click(); await p.getByRole('button', { name: 'Sign in' }).waitFor(); };
  const visible = (loc) => loc.filter({ visible: true }).first();
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const dayLabel = (d) => new RegExp(`^${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}, ${d.toLocaleDateString('en-US', { month: 'long' })}`);
  await p.goto('http://localhost:8123/');

  await step('provider goes live with one service', async () => {
    await signIn('glow@example.com', 'I provide beauty services');
    await p.getByText('Studio', { exact: true }).last().click();
    await p.getByRole('button', { name: /^Services\./ }).click();
    await p.getByRole('button', { name: 'Add a service' }).click();
    await p.getByRole('textbox', { name: 'Service name' }).fill('Lash fill');
    await p.getByRole('button', { name: 'Save service' }).click();
    await p.getByText(/^Price on request · 1 hr$/).waitFor();
    await p.goBack();
    await p.getByRole('button', { name: /^Hours and time off\./ }).click();
    await p.getByRole('button', { name: 'Closed' }).first().click();
    await p.getByRole('button', { name: 'Closed' }).first().click();
    await p.getByRole('button', { name: 'Save hours' }).click();
    await p.getByText('Hours saved.').waitFor();
    await p.goBack();
    await p.getByRole('button', { name: /^Profile\./ }).click();
    await p.getByRole('textbox', { name: 'Business name' }).fill('Glow Lash Bar');
    await p.getByRole('button', { name: 'Live: take bookings' }).click();
    await p.getByRole('button', { name: 'Save profile' }).click();
    await p.getByText('Saved. Your profile is live.').waitFor();
    await p.goBack();
  });

  await step('client books and messages the provider', async () => {
    await signOut('Studio');
    await signIn('rina@example.com', 'I get beauty services');
    await p.getByText('Discover', { exact: true }).last().click();
    await p.getByRole('button', { name: 'Glow Lash Bar' }).click();
    await p.getByRole('button', { name: 'Book Lash fill' }).click();
    await p.getByRole('button', { name: dayLabel(tomorrow) }).click();
    await visible(p.getByRole('button', { name: /^\d{1,2}:\d{2}\s?(AM|PM)$/ })).click();
    await p.getByRole('button', { name: 'Request appointment' }).click();
    await p.getByRole('button', { name: 'Message Glow Lash Bar' }).click();
    await p.getByText(/Say hello\. Messages are private/).waitFor();
    await p.getByRole('textbox', { name: 'Message' }).fill('Hi! Can I bring my own lash glue?');
    await p.getByRole('button', { name: 'Send', exact: true }).click();
    await visible(p.getByText('Hi! Can I bring my own lash glue?')).waitFor();
  });
  await shot(p, 'client-thread');

  await step('provider sees it unread in the Inbox and replies', async () => {
    await p.goBack();
    await p.goBack();
    await p.goBack();
    await p.goBack();
    await signOut('Home');
    await signIn('glow@example.com');
    await p.getByText('Inbox', { exact: true }).last().click();
    await visible(p.getByRole('button', { name: 'rina, 1 unread' })).click();
    await visible(p.getByText('Hi! Can I bring my own lash glue?')).waitFor();
    await p.getByRole('textbox', { name: 'Message' }).fill('Of course, see you tomorrow.');
    await p.getByRole('button', { name: 'Send', exact: true }).click();
    await visible(p.getByText('Of course, see you tomorrow.')).waitFor();
    await p.goBack();
    await visible(p.getByRole('button', { name: 'rina' })).waitFor();
  });

  await step('client reports and blocks; messaging turns off for both', async () => {
    await signOut('Studio');
    await signIn('rina@example.com');
    await p.getByText('Inbox', { exact: true }).last().click();
    await visible(p.getByRole('button', { name: 'Glow Lash Bar, 1 unread' })).click();
    await visible(p.getByText('Of course, see you tomorrow.')).waitFor();
    await p.getByRole('button', { name: 'Conversation options' }).click();
    await p.getByRole('button', { name: 'Report' }).click();
    await p.getByRole('button', { name: 'Spam' }).click();
    await p.getByRole('button', { name: 'Send report' }).click();
    await p.getByText(/Thanks\. Our team will review this report/).waitFor();
    await p.getByRole('button', { name: 'Conversation options' }).click();
    await p.getByRole('button', { name: 'Block Glow Lash Bar' }).click();
    await visible(p.getByText('Messaging is turned off between you.')).waitFor();
    if (await p.getByRole('textbox', { name: 'Message' }).count()) throw new Error('composer still shown after blocking');
    await p.goBack();
    await signOut('Home');
    await signIn('glow@example.com');
    await p.getByText('Inbox', { exact: true }).last().click();
    await visible(p.getByText('Messaging is off')).waitFor();
  });
  await shot(p, 'provider-inbox-blocked');

  console.log('errors', errors);
  await b.close();
  process.exit(errors.length ? 1 : 0);
})();
