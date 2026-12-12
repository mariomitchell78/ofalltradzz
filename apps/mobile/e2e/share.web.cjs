const { chromium } = require('playwright');
const shot = async (p, n) => { await p.waitForTimeout(600); await p.screenshot({ path: `./e2e-shots/${n}.png` }); };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('pageerror', (e) => errors.push(String(e)));
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n').slice(0,14).join(' | ')); await shot(p, 'fail'); console.log((await p.locator('body').innerText()).slice(0, 800)); await b.close(); process.exit(1); } };
  const signIn = async (email, role) => {
    await p.getByLabel('Email').last().fill(email);
    await p.getByLabel('Password').last().fill('password123');
    await p.getByRole('button', { name: 'Sign in' }).click();
    await p.getByText(role).click();
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForTimeout(800);
  };
  const signOut = async (tab) => {
    await p.getByText(tab, { exact: true }).last().click();
    await p.getByRole('button', { name: 'Sign out' }).click();
    await p.getByRole('button', { name: 'Sign in' }).waitFor();
  };
  let code;
  await p.goto('http://localhost:8123/');
  await step('client signs in and fills hair, skin, sensitivities', async () => {
    await signIn('alice@example.com', 'I get beauty services');
    await p.getByText('My Beauty').last().click();
    for (const [btn, pick] of [['Add hair details', '4C'], ['Add', 'Latex']]) {
      await p.getByRole('button', { name: btn, exact: true }).click();
      await p.getByRole('button', { name: pick, exact: true }).click();
      await p.getByRole('button', { name: 'Save' }).click();
      await p.waitForTimeout(500);
    }
    await p.getByRole('button', { name: 'Skin', exact: true }).click();
    await p.getByRole('button', { name: 'Add skin details' }).click();
    await p.getByRole('button', { name: 'Oily', exact: true }).click();
    await p.getByRole('button', { name: 'Save' }).click();
    await p.waitForTimeout(500);
  });
  await step('client makes a code for hair + sensitivities only', async () => {
    await p.getByRole('button', { name: 'Share my record' }).click();
    await p.getByRole('button', { name: 'Show my code' }).click();
    const txt = await p.getByText(/^[0-9A-Z]{5}-[0-9A-Z]{5}$/).innerText();
    code = txt;
    await p.getByText(/Works once, for the next 4:5\d|Works once, for the next 5:00/).waitFor();
  });
  await shot(p, 'share-code');
  await step('client signs out', async () => { await p.getByRole('button', { name: 'Done' }).click(); await signOut('Home'); });
  await step('provider signs in and redeems by typing', async () => {
    await signIn('bob@example.com', 'I provide beauty services');
    await p.getByText('Clients', { exact: true }).last().click();
    await p.getByRole('button', { name: "Scan a client's code" }).click();
    await p.getByLabel('Or type the code').fill(code.toLowerCase());
    await p.getByRole('button', { name: 'Open record' }).click();
    await p.getByText('Client-entered').first().waitFor();
  });
  await shot(p, 'provider-view');
  await step('provider sees only shared sections', async () => {
    const body = await p.locator('body').innerText();
    if (!/4C/.test(body)) throw new Error('hair missing');
    if (!/Latex/.test(body)) throw new Error('sensitivity missing');
    if (/Oily/.test(body)) throw new Error('unshared skin section leaked');
  });
  await step('the code cannot be used twice', async () => {
    await p.getByRole('button', { name: 'Back' }).click();
    await p.getByRole('button', { name: "Scan a client's code" }).click();
    await p.getByLabel('Or type the code').fill(code);
    await p.getByRole('button', { name: 'Open record' }).click();
    await p.getByText(/did not work/).waitFor();
  });
  await step('client appears in the provider client list', async () => {
    await p.getByRole('button', { name: 'Back' }).click();
    await p.getByText('Shared with you now').last().waitFor();
    await p.getByText('alice', { exact: true }).last().waitFor();
  });
  await shot(p, 'provider-clients');
  await step('client sees who looked, in Privacy', async () => {
    await signOut('Studio');
    await p.getByLabel('Email').last().fill('alice@example.com');
    await p.getByLabel('Password').last().fill('password123');
    await p.getByRole('button', { name: 'Sign in' }).click();
    await p.getByText('My Beauty').last().click();
    await p.getByRole('button', { name: 'Privacy' }).click();
    await p.getByText(/viewed 1 time/).waitFor();
    await p.getByText('bob viewed your record').waitFor();
    await p.getByText('bob opened your code').waitFor();
  });
  await shot(p, 'privacy');
  await step('JSON export has the record history and the access log', async () => {
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Export as JSON' }).click()]);
    const doc = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
    if (doc.format !== 'ofalltradzz-export' || doc.record.length !== 3 || doc.access_log.length < 2) throw new Error('export incomplete: ' + JSON.stringify(doc).slice(0, 300));
  });
  await step('client turns off access', async () => {
    await p.getByRole('button', { name: 'Turn off access' }).click();
    await p.getByText(/No one\. Your record is private/).waitFor();
    await p.getByText('bob lost access (you turned it off)').waitFor();
  });
  await step('provider loses access on the next read', async () => {
    await p.getByRole('button', { name: 'Back' }).click();
    await signOut('Home');
    await p.getByLabel('Email').last().fill('bob@example.com');
    await p.getByLabel('Password').last().fill('password123');
    await p.getByRole('button', { name: 'Sign in' }).click();
    await p.getByText('Clients', { exact: true }).last().click();
    await p.getByText(/Turned off by the client/).waitFor();
  });
  await step('client deletes the account and everything goes', async () => {
    await signOut('Studio');
    await p.getByLabel('Email').last().fill('alice@example.com');
    await p.getByLabel('Password').last().fill('password123');
    await p.getByRole('button', { name: 'Sign in' }).click();
    await p.getByText('My Beauty').last().click();
    await p.getByRole('button', { name: 'Privacy' }).click();
    await p.getByRole('button', { name: 'Delete my account' }).click();
    await p.getByLabel('Type DELETE to confirm').fill('DELETE');
    await p.getByRole('button', { name: 'Delete everything' }).click();
    await p.getByRole('button', { name: 'Sign in' }).waitFor();
    await p.getByLabel('Email').last().fill('alice@example.com');
    await p.getByLabel('Password').last().fill('password123');
    await p.getByRole('button', { name: 'Sign in' }).click();
    await p.getByText('How will you use OFALLTRADZZ?').waitFor();
  });
  await b.close();
  console.log('errors', errors);
  if (errors.length) process.exit(1);
})();
