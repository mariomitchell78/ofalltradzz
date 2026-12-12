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
  let code;
  await p.goto('http://localhost:8123/');
  await step('client shares hair', async () => {
    await signIn('kim@example.com', 'I get beauty services');
    await p.getByText('My Beauty').last().click();
    await p.getByRole('button', { name: 'Share my record' }).click();
    await p.getByRole('button', { name: 'Show my code' }).click();
    code = await p.getByText(/^[0-9A-Z]{5}-[0-9A-Z]{5}$/).innerText();
    await p.getByRole('button', { name: 'Done' }).click();
    await signOut('Home');
  });
  await step('provider adds a visit note with products', async () => {
    await signIn('nafeeza@example.com', 'I provide beauty services');
    await p.getByText('Clients', { exact: true }).last().click();
    await p.getByRole('button', { name: "Scan a client's code" }).click();
    await p.getByLabel('Or type the code').fill(code);
    await p.getByRole('button', { name: 'Open record' }).click();
    await p.getByRole('button', { name: 'Add visit note' }).click();
    await p.getByRole('button', { name: 'Save note' }).click();
    await p.getByText('Name the service').waitFor();
    await p.getByLabel('Service').last().fill('Retwist');
    await p.getByLabel('What you did and noticed').last().fill('Hairline is recovering well. Keep the temples low tension.');
    await p.getByLabel('Product 1').last().fill('Aloe gel');
    await p.getByLabel('Amount or note').last().fill('light');
    await p.getByLabel('Come back in (weeks)').last().fill('6');
    await p.getByRole('button', { name: 'Save note' }).click();
    await p.getByText('Come back in 6 weeks').waitFor();
  });
  await shot(p, 'provider-note');
  await step('provider corrects the note', async () => {
    await p.getByRole('button', { name: 'Correct' }).click();
    await p.getByLabel('Come back in (weeks)').last().fill('8');
    await p.getByRole('button', { name: 'Save note' }).click();
    await p.getByText('Come back in 8 weeks').waitFor();
  });
  await step('client sees it as provider-entered in Visits and My Beauty', async () => {
    await p.goBack();
    await signOut('Studio');
    await signIn('kim@example.com');
    await p.getByText('Visits', { exact: true }).last().click();
    await p.getByText(/nafeeza · Hair · provider-entered · corrected/).waitFor();
    await p.getByText('Products: Aloe gel (light)').first().waitFor();
    await p.getByText('My Beauty').last().click();
    await p.getByText('Visit notes').waitFor();
  });
  await shot(p, 'client-visits');
  await step('client access log shows the note', async () => {
    await p.getByRole('button', { name: 'Privacy' }).click();
    await p.getByText('nafeeza added a visit note').first().waitFor();
  });
  await step('home shows the record ring, next visit and latest note', async () => {
    await p.goBack();
    await p.getByText('Home', { exact: true }).last().click();
    await p.getByText('Your beauty record').waitFor();
    await p.getByText(/Retwist due around/).waitFor();
    await p.getByText('Latest note').waitFor();
    await p.getByText(/Record shared with nafeeza/).waitFor();
  });
  await shot(p, 'client-home');
  await step('provider Today lists the active share', async () => {
    await signOut('Home');
    await signIn('nafeeza@example.com');
    await p.getByText('Shared with you now').first().waitFor();
    await p.getByText('Sensitivity flag').first().waitFor();
  });
  await shot(p, 'provider-today');
  await b.close();
  console.log('errors', errors);
  if (errors.length) process.exit(1);
})();
