// Phase 5 in demo mode: free trial, referrals rewarded when the invited provider goes live,
// notification settings, usage-stats opt-out and the client value survey.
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
  let code = '';

  await step('a provider starts a free trial, once, with no card', async () => {
    await signIn('ana@example.com', 'I provide beauty services');
    await tab('Studio');
    await p.getByRole('button', { name: /^OFALLTRADZZ Pro\. Try Pro free for 30 days/ }).click();
    await p.getByText(/every feature is free for everyone/).waitFor();
    await p.getByRole('button', { name: 'Start 30-day free trial of Studio' }).click();
    await p.getByText(/You're on Studio \(free trial\)\. 30 days left\. Nothing will be charged\./).waitFor();
    if (await p.getByRole('button', { name: /Start 30-day free trial/ }).count()) throw new Error('trial offered twice');
    await p.goBack();
  });
  await shot(p, 'p5-trial');

  await step('the provider gets a referral code with the terms shown', async () => {
    await p.getByRole('button', { name: /^Invite providers\./ }).click();
    const label = await vis(p.getByLabel(/^Your code /)).textContent();
    code = (label || '').trim();
    if (!/^[A-Z2-9]{8}$/.test(code)) throw new Error(`code ${code}`);
    await p.getByText(/Rewards are free Pro days, not money/).waitFor();
    await p.getByRole('textbox', { name: 'Referral code' }).fill(code);
    await p.getByRole('button', { name: 'Use code' }).click();
    await p.getByText('You can’t use your own code.').waitFor();
    await p.goBack();
  });
  await shot(p, 'p5-referrals');

  await step('an invited provider enters the code and both get days when they go live', async () => {
    await signOut('Studio');
    await signIn('ben@example.com', 'I provide beauty services');
    await tab('Studio');
    await p.getByRole('button', { name: /^Invite providers\./ }).click();
    await p.getByRole('textbox', { name: 'Referral code' }).fill('nnpe2345');
    await p.getByRole('button', { name: 'Use code' }).click();
    await p.getByText('That code wasn’t found. Check it and try again.').waitFor();
    await p.getByRole('textbox', { name: 'Referral code' }).fill(code.toLowerCase());
    await p.getByRole('button', { name: 'Use code' }).click();
    await p.getByText(`You joined with code ${code}. Your free days are added when your profile goes live.`).waitFor();
    await p.goBack();
    await goLive('Ben Barber');
    await tab('Studio');
    await vis(p.getByRole('button', { name: /^OFALLTRADZZ Pro\. Pro · 30 days left, no charge/ })).waitFor();
    await signOut('Studio');
    await signIn('ana@example.com');
    await tab('Studio');
    await vis(p.getByRole('button', { name: /^Invite providers\. 30 free Pro days earned/ })).click();
    await p.getByText('1 joined with your code · 1 went live · 30 free days earned').waitFor();
    await p.goBack();
  });

  await step('notification settings save, and the web says pushes need the phone app', async () => {
    await tab('Studio');
    await vis(p.getByRole('button', { name: 'Notifications' })).click();
    await p.getByText('Notifications work in the phone app, not on the web.').waitFor();
    await p.getByText('Who wrote to you. Never what they wrote.').waitFor();
    const sw = p.getByRole('switch', { name: 'Messages' });
    await sw.click();
    await p.waitForTimeout(500);
    await p.reload();
    await p.getByRole('switch', { name: 'Messages' }).waitFor();
    if (await p.getByRole('switch', { name: 'Messages' }).isChecked()) throw new Error('message alerts still on');
    if (!(await p.getByRole('switch', { name: 'Rebook reminders' }).isChecked())) throw new Error('rebook should be on');
  });
  await shot(p, 'p5-notifications');

  await step('a client answers the value survey and turns off usage stats', async () => {
    await p.goto('http://localhost:8123/');
    await p.waitForTimeout(800);
    await signOut('Studio');
    await signIn('cara@example.com', 'I get beauty services');
    await tab('Home');
    await vis(p.getByRole('button', { name: 'Take the quick survey' })).click();
    await p.getByRole('button', { name: 'Send answers' }).click();
    await p.getByText('Please answer the first three questions.').waitFor();
    await p.getByRole('radio', { name: '5' }).click();
    await p.getByRole('radio', { name: 'Very' }).click();
    await p.getByRole('radio', { name: 'Maybe' }).click();
    await p.getByRole('textbox', { name: 'Anything else? (optional)' }).fill('Love that my allergies travel with me');
    await p.getByRole('button', { name: 'Send answers' }).click();
    await p.getByText('Thank you. Your answers are saved.').waitFor();
    await p.getByRole('button', { name: 'Done' }).click();
    await tab('Home');
    const stats = vis(p.getByRole('switch', { name: 'Share usage stats' }));
    if (!(await stats.isChecked())) throw new Error('stats should default on');
    await stats.click();
    await p.waitForTimeout(500);
    if (await vis(p.getByRole('switch', { name: 'Share usage stats' })).isChecked()) throw new Error('opt-out did not stick');
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('ofalltradzz-demo-data.v1.json') || '{}'));
    const id = Object.keys(kept.growth.optOut)[0];
    if (kept.growth.events.some((e) => e.userId === id)) throw new Error('events kept after opt-out');
    if (kept.growth.events.some((e) => JSON.stringify(e.props).includes('@'))) throw new Error('email in events');
  });
  await shot(p, 'p5-survey');

  await step('the privacy page still offers the data export', async () => {
    await tab('My Beauty');
    await p.getByRole('button', { name: 'Privacy' }).click();
    await vis(p.getByRole('button', { name: /Download.*JSON|JSON/ })).waitFor();
  });

  console.log('errors', errors);
  await b.close();
})();
