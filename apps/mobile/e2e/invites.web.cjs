const { chromium } = require('playwright');
const shot = async (p, n) => { await p.waitForTimeout(600); await p.screenshot({ path: `./e2e-shots/${n}.png` }); };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('pageerror', (e) => errors.push(String(e)));
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n')[0]); await shot(p, 'fail'); console.log((await p.locator('body').innerText()).slice(0, 900)); await b.close(); process.exit(1); } };
  const signIn = async (email, role) => {
    await p.getByLabel('Email').last().fill(email);
    await p.getByLabel('Password').last().fill('password123');
    await p.getByRole('button', { name: 'Sign in' }).click();
    if (role) { await p.getByText(role).click(); await p.getByRole('button', { name: 'Continue' }).click(); }
    await p.waitForTimeout(800);
  };
  const signOut = async (tab) => { await p.getByText(tab, { exact: true }).last().click(); await p.getByRole('button', { name: 'Sign out' }).click(); await p.getByRole('button', { name: 'Sign in' }).waitFor(); };
  let claim, stylist;
  await p.goto('http://localhost:8123/');
  await step('provider imports a CSV', async () => {
    await signIn('nafeeza@example.com', 'I provide beauty services');
    await p.getByText('Clients', { exact: true }).last().click();
    await p.getByRole('button', { name: 'Import CSV' }).click();
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Choose a CSV file' }).click()]);
    await fc.setFiles('./e2e/fixtures/clients.csv');
    await p.getByText(/2 clients found, 1 row skipped/).waitFor();
    await p.getByRole('button', { name: 'Import 2 clients' }).click();
    await p.getByText('Imported 2.').waitFor();
    await p.getByRole('button', { name: 'Done' }).click();
    await p.getByText('Your clients (2)').waitFor();
  });
  await step('provider invites a client to claim their record', async () => {
    await p.getByRole('button', { name: 'Invite', exact: true }).first().click();
    const t = await p.getByText(/^Invite code [0-9A-Z]{5}-[0-9A-Z]{5}/).innerText();
    claim = t.match(/[0-9A-Z]{5}-[0-9A-Z]{5}/)[0];
    await p.getByText('Invited').first().waitFor();
  });
  await shot(p, 'provider-roster');
  await step('client accepts the claim invite', async () => {
    await signOut('Studio');
    await signIn('ana@example.com', 'I get beauty services');
    await p.getByText('My Beauty').last().click();
    await p.getByRole('button', { name: 'Invites' }).click();
    await p.getByRole('textbox', { name: 'Invite code' }).last().fill(claim);
    await p.getByRole('button', { name: 'Accept invite' }).click();
    await p.getByText(/You're connected with nafeeza/).waitFor();
    await p.getByText('Providers who have you on their list').waitFor();
  });
  await step('client invites a stylist', async () => {
    await p.getByRole('button', { name: 'Invite my stylist' }).click();
    stylist = await p.getByText(/^[0-9A-Z]{5}-[0-9A-Z]{5}$/).innerText();
  });
  await shot(p, 'client-invites');
  await step('another provider accepts the stylist invite', async () => {
    await p.goBack();
    await signOut('Home');
    await signIn('barber@example.com', 'I provide beauty services');
    await p.getByText('Clients', { exact: true }).last().click();
    await p.getByRole('button', { name: 'Enter an invite code' }).click();
    await p.getByRole('textbox', { name: 'Invite code' }).last().fill(stylist);
    await p.getByRole('button', { name: 'Accept invite' }).click();
    await p.getByText(/ana is now on your client list/).waitFor();
    await p.goBack();
    await p.getByText('On OFALLTRADZZ').waitFor();
  });
  await step('first provider sees the client joined', async () => {
    await signOut('Studio');
    await signIn('nafeeza@example.com');
    await p.getByText('Clients', { exact: true }).last().click();
    await p.getByText('On OFALLTRADZZ').waitFor();
  });
  await b.close();
  console.log('errors', errors);
  if (errors.length) process.exit(1);
})();
