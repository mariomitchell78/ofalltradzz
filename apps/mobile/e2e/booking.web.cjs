// Phase 3 booking flow in demo mode: provider setup, client request, approve, move, cancel, provider booking.
const { chromium } = require('playwright');
const shot = async (p, n) => { await p.waitForTimeout(600); await p.screenshot({ path: `./e2e-shots/${n}.png` }); };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
  const errors = [];
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('pageerror', (e) => errors.push(String(e)));
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n').slice(0, 12).join('\n')); await shot(p, 'fail'); console.log((await p.locator('body').innerText()).slice(0, 1200)); await b.close(); process.exit(1); } };
  const signIn = async (email, role) => {
    await p.getByLabel('Email').last().fill(email);
    await p.getByLabel('Password').last().fill('password123');
    await p.getByRole('button', { name: 'Sign in' }).click();
    if (role) { await p.getByText(role).click(); await p.getByRole('button', { name: 'Continue' }).click(); }
    await p.waitForTimeout(800);
  };
  const signOut = async (tab) => { await p.getByText(tab, { exact: true }).last().click(); await p.getByRole('button', { name: 'Sign out' }).click(); await p.getByRole('button', { name: 'Sign in' }).waitFor(); };
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const dayLabel = (d) => new RegExp(`^${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}, ${d.toLocaleDateString('en-US', { month: 'long' })}`);
  const timeChip = /^\d{1,2}:\d{2}\s?(AM|PM)$/;
  await p.goto('http://localhost:8123/');

  await step('provider sets up profile, a service and hours', async () => {
    await signIn('crown@example.com', 'I provide beauty services');
    await p.getByText('Studio', { exact: true }).last().click();
    await p.getByText(/Add your business name, at least one service/).waitFor();
    await p.getByRole('button', { name: /^Services\./ }).click();
    await p.getByRole('button', { name: 'Add a service' }).click();
    await p.getByRole('textbox', { name: 'Service name' }).fill('Silk press');
    await p.getByRole('button', { name: 'Hair', exact: true }).click();
    await p.getByRole('textbox', { name: 'Price ($)' }).fill('85');
    await p.getByRole('button', { name: 'Save service' }).click();
    await p.getByText('1 hr · $85').waitFor();
    await p.goBack();
    await p.getByRole('button', { name: /^Hours and time off\./ }).click();
    await p.getByRole('button', { name: 'Closed' }).filter({ visible: true }).first().click();
    await p.getByRole('button', { name: 'Closed' }).filter({ visible: true }).first().click();
    await p.getByRole('button', { name: 'Save hours' }).click();
    await p.getByText('Hours saved.').waitFor();
    await p.goBack();
    await p.getByRole('button', { name: /^Profile\./ }).click();
    await p.getByRole('textbox', { name: 'Business name' }).fill('Crown Studio');
    await p.getByRole('textbox', { name: 'City' }).fill('Las Vegas');
    await p.getByRole('button', { name: 'Hair', exact: true }).click();
    await p.getByRole('textbox', { name: 'Cancellation policy' }).fill('Please cancel 24 hours ahead.');
    await p.getByRole('button', { name: 'Live: take bookings' }).click();
    await p.getByRole('button', { name: 'Save profile' }).click();
    await p.getByText('Saved. Your profile is live.').waitFor();
    await p.goBack();
    await p.getByText('Your profile is live. Clients can find you and book.').waitFor();
  });
  await shot(p, 'provider-studio');

  let firstTime;
  await step('client finds the provider and requests a time', async () => {
    await signOut('Studio');
    await signIn('maya@example.com', 'I get beauty services');
    await p.goto('http://localhost:8123/record/hair');
    await p.getByRole('button', { name: '4C', exact: true }).click();
    await p.getByRole('button', { name: 'Save' }).click();
    await p.waitForTimeout(500);
    await p.goto('http://localhost:8123/home');
    await p.getByText('Discover', { exact: true }).last().click();
    await p.getByRole('button', { name: 'Crown Studio, Las Vegas' }).click();
    await p.getByText('Please cancel 24 hours ahead.').waitFor();
    await p.getByRole('button', { name: 'Book Silk press' }).click();
    await p.getByRole('button', { name: dayLabel(tomorrow) }).click();
    const chip = p.getByRole('button', { name: timeChip }).first();
    firstTime = await chip.getAttribute('aria-label');
    await chip.click();
    await p.getByRole('textbox', { name: 'Note for your provider (optional)' }).fill('Heat protectant please');
    const share = p.getByRole('switch', { name: /Share my record with Crown Studio/ });
    if ((await share.getAttribute('aria-checked')) !== 'true') throw new Error('record sharing should be on by default');
    await p.getByRole('button', { name: 'Request appointment' }).click();
    await p.getByText('Request sent. You will see here when it is confirmed.').waitFor();
    await p.getByText('Your record is shared with Crown Studio. You can stop it any time in Share.').waitFor();
    await p.getByText('Waiting for approval').filter({ visible: true }).first().waitFor();
  });
  await shot(p, 'client-requested');

  await step('the booked time is no longer offered to another client', async () => {
    await p.goBack();
    await p.getByRole('button', { name: 'Book Silk press' }).waitFor();
    await p.getByRole('button', { name: 'Book Silk press' }).click();
    await p.getByRole('button', { name: dayLabel(tomorrow) }).click();
    await p.getByRole('button', { name: timeChip }).filter({ visible: true }).first().waitFor();
    if (await p.getByRole('button', { name: firstTime, exact: true }).count()) throw new Error(`${firstTime} is still offered`);
    await p.goBack();
    await p.goBack();
  });

  await step('provider approves the request', async () => {
    await signOut('Home');
    await signIn('crown@example.com');
    await p.getByText('Requests waiting for you (1)').waitFor();
    await p.getByRole('button', { name: /Silk press with maya/ }).filter({ visible: true }).first().click();
    await p.getByText('Note: Heat protectant please').waitFor();
    await p.getByRole('button', { name: 'Approve request' }).click();
    await p.getByText('Approved. The client sees it as confirmed.').waitFor();
  });

  await step('provider books a client from their list at a custom time', async () => {
    await p.goBack();
    await p.getByText('Calendar', { exact: true }).last().click();
    await p.getByRole('button', { name: 'New appointment' }).click();
    await p.getByRole('button', { name: 'maya', exact: true }).click();
    await p.getByRole('button', { name: /^Silk press · 1 hr$/ }).click();
    await p.getByRole('button', { name: dayLabel(tomorrow) }).click();
    await p.getByRole('textbox', { name: 'Or another time (HH:MM)' }).fill('07:00');
    await p.getByRole('button', { name: 'Book client' }).click();
    await p.getByText('Confirmed').filter({ visible: true }).first().waitFor();
    await p.getByText(/7:00 AM to 8:00 AM/).waitFor();
  });

  await step('an overlapping provider booking is refused', async () => {
    await p.goBack();
    await p.getByRole('button', { name: 'New appointment' }).click();
    await p.getByRole('button', { name: 'maya', exact: true }).click();
    await p.getByRole('button', { name: /^Silk press · 1 hr$/ }).click();
    await p.getByRole('button', { name: dayLabel(tomorrow) }).click();
    await p.getByRole('textbox', { name: 'Or another time (HH:MM)' }).fill('07:30');
    await p.getByRole('button', { name: 'Book client' }).click();
    await p.getByText('That time was just taken. Pick another time.').waitFor();
    await p.goBack();
  });
  await shot(p, 'provider-calendar');

  await step('client sees it confirmed, moves it, then cancels', async () => {
    await signOut('Studio');
    await signIn('maya@example.com');
    await p.getByText('Next appointment').waitFor();
    await p.getByText('Visits', { exact: true }).last().click();
    await p.getByRole('button', { name: new RegExp(`Silk press with Crown Studio, .*${firstTime.replace(/\s/g, '\\s')}, Confirmed`) }).click();
    await p.getByRole('button', { name: 'Add to calendar' }).waitFor();
    await p.getByRole('button', { name: 'Move to another time' }).click();
    await p.getByRole('button', { name: dayLabel(tomorrow) }).click();
    await p.getByRole('button', { name: timeChip }).nth(2).click();
    await p.getByRole('button', { name: 'Move appointment' }).click();
    await p.getByText('Waiting for approval').filter({ visible: true }).first().waitFor();
    await p.getByRole('button', { name: 'Cancel appointment' }).click();
    await p.getByText('Please cancel 24 hours ahead.').waitFor();
    await p.getByRole('textbox', { name: 'Reason (optional)' }).fill('Running late this week');
    await p.getByRole('button', { name: 'Confirm cancellation' }).click();
    await p.getByText('Cancelled.').waitFor();
    await p.getByRole('button', { name: 'Book again' }).waitFor();
  });
  await shot(p, 'client-cancelled');

  console.log('errors', errors);
  await b.close();
  process.exit(errors.length ? 1 : 0);
})();
