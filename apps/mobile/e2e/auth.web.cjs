// Sign-up in demo mode: form checks, account creation, role choice, then the client home.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
  const errors = [];
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('pageerror', (e) => errors.push(String(e)));
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n').slice(0, 12).join('\n')); console.log((await p.locator('body').innerText()).slice(0, 1200)); await b.close(); process.exit(1); } };
  await p.goto('http://localhost:8123/');

  await step('sign-up refuses an empty form, a short password and unticked terms', async () => {
    await p.getByText('New here? Create your record').click();
    await p.getByText('Create your beauty record').waitFor();
    await p.getByRole('button', { name: 'Create account' }).click();
    await p.getByText('Tell us what to call you').waitFor();
    await p.getByText('Enter a valid email address').waitFor();
    await p.getByText('Use at least 10 characters').waitFor();
    await p.getByText('Please accept the terms and privacy policy').waitFor();
    await p.getByLabel('Password (10+ characters)').last().fill('short1');
    await p.getByRole('button', { name: 'Create account' }).click();
    await p.getByText('Use at least 10 characters').waitFor();
  });

  await step('a valid sign-up leads to the role choice, then the client home', async () => {
    await p.getByLabel('Your name').last().fill('Tasha');
    await p.getByLabel('Email').last().fill('tasha@example.com');
    await p.getByLabel('Password (10+ characters)').last().fill('long enough pw');
    await p.getByRole('switch', { name: 'I agree to the Terms and Privacy Policy' }).last().click();
    await p.getByRole('button', { name: 'Create account' }).click();
    await p.getByText('I get beauty services').click();
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByText('Home', { exact: true }).last().waitFor();
  });

  await step('the app opens in the system font when its own fonts cannot be fetched', async () => {
    const other = await (await b.newContext()).newPage();
    await other.route('**/*.ttf', (r) => r.abort());
    await other.goto('http://localhost:8123/sign-in');
    await other.getByText('Welcome back').waitFor();
    await other.close();
  });

  // Refuses the first requests for matching files the way a host that limits requests does.
  const openLimited = async (glob, times) => {
    const other = await (await b.newContext()).newPage();
    let left = times;
    await other.route(glob, (r) => (left-- > 0 ? r.fulfill({ status: 429, body: '' }) : r.continue()));
    await other.goto('http://localhost:8123/sign-in');
    await other.getByText('Welcome back').waitFor();
    if (left > 0) throw new Error(`only ${times - left} requests were refused`);
    await other.close();
  };
  await step('a screen opens although the host refused its script twice', () => openLimited('**/sign-in-*.js', 2));
  await step('the app opens although the host refused its main script', () => openLimited('**/__common-*.js', 1));

  console.log('errors', JSON.stringify(errors));
  await b.close();
  if (errors.length) process.exit(1);
})();
