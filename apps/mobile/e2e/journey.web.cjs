const { chromium } = require('playwright');
const shot = async (p, n) => { await p.waitForTimeout(600); await p.screenshot({ path: `./e2e-shots/${n}.png` }); };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('pageerror', (e) => errors.push(String(e)));
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n')[0]); await shot(p, 'fail'); console.log((await p.locator('body').innerText()).slice(0, 800)); await b.close(); process.exit(1); } };
  const signIn = async (email, role) => {
    await p.getByLabel('Email').last().fill(email);
    await p.getByLabel('Password').last().fill('password123');
    await p.getByRole('button', { name: 'Sign in' }).click();
    if (role) { await p.getByText(role).click(); await p.getByRole('button', { name: 'Continue' }).click(); }
    await p.waitForTimeout(800);
  };
  const signOut = async (tab) => { await p.getByText(tab, { exact: true }).last().click(); await p.getByRole('button', { name: 'Sign out' }).click(); await p.getByRole('button', { name: 'Sign in' }).waitFor(); };
  const addEntry = async (date, len, angles) => {
    await p.getByRole('button', { name: 'Add progress' }).click();
    await p.getByRole('button', { name: 'Photo library' }).click();
    for (const a of angles) {
      const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: `Add ${a} photo` }).click()]);
      await fc.setFiles('./e2e/fixtures/photo.jpg');
      await p.getByRole('button', { name: `Retake ${a} photo` }).waitFor();
    }
    await p.getByLabel('Date').last().fill(date);
    await p.getByLabel('Length (in)').last().fill(len);
    await p.getByRole('button', { name: 'Save' }).click();
    await p.waitForTimeout(700);
  };
  await p.goto('http://localhost:8123/');
  await step('client adds two journey entries with photos', async () => {
    await signIn('jo@example.com', 'I get beauty services');
    await p.getByText('My Beauty').last().click();
    await p.getByRole('button', { name: 'Start', exact: true }).click();
    await addEntry('2026-09-01', '8', ['Front', 'Back']);
    await addEntry('12/01/2026', '9', ['Front', 'Left side', 'Right side', 'Back']);
    await p.getByText('+1').first().waitFor();
  });
  await shot(p, 'journey');
  await step('compare shows the change', async () => {
    await p.getByRole('button', { name: 'Compare' }).click();
    await p.getByText('+1 in between these dates').waitFor();
  });
  await shot(p, 'compare');
  let code;
  await step('client shares hair with photos', async () => {
    await p.goBack(); await p.goBack();
    await p.getByRole('button', { name: 'Share my record' }).click();
    await p.getByRole('switch', { name: 'Include progress photos' }).click();
    await p.getByRole('button', { name: 'Show my code' }).click();
    code = await p.getByText(/^[0-9A-Z]{5}-[0-9A-Z]{5}$/).innerText();
    await p.getByRole('button', { name: 'Done' }).click();
    await signOut('Home');
  });
  await step('provider sees the progress photos', async () => {
    await signIn('pro@example.com', 'I provide beauty services');
    await p.getByText('Clients', { exact: true }).last().click();
    await p.getByRole('button', { name: "Scan a client's code" }).click();
    await p.getByLabel('Or type the code').fill(code);
    await p.getByRole('button', { name: 'Open record' }).click();
    await p.getByText('Progress photos').waitFor();
    await p.getByText('9 in').first().waitFor();
    const imgs = await p.locator('img').count();
    if (imgs < 6) throw new Error('expected photos, got ' + imgs);
  });
  await shot(p, 'provider-photos');
  await step('client log shows the photo view', async () => {
    await p.goBack();
    await signOut('Studio');
    await signIn('jo@example.com');
    await p.getByText('My Beauty').last().click();
    await p.getByRole('button', { name: 'Privacy' }).click();
    await p.getByText('pro viewed your progress photos').waitFor();
  });
  await b.close();
  console.log('errors', errors);
  if (errors.length) process.exit(1);
})();
