// Phase 6 slice B in demo mode: license submission for the verified badge, and the visit
// reminder details (studio address for booked clients, before you go, I'll be there).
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

  await step('a provider sets a studio address and sends a license for the badge', async () => {
    await signIn('vee@example.com', 'I provide beauty services');
    await goLive('Vee Studio');
    await p.getByRole('button', { name: /^Profile\./ }).click();
    await p.getByRole('textbox', { name: 'Studio address (only booked clients see it)' }).fill('12 Main St, Suite 4');
    await p.getByRole('textbox', { name: 'Arrival tips (optional)' }).fill('Ring bell 4');
    await p.getByRole('button', { name: 'Save profile' }).click();
    await p.getByText(/Saved/).first().waitFor();
    await p.goBack();
    await p.getByRole('button', { name: /^Verified badge\./ }).click();
    await p.getByRole('button', { name: 'Submit for review' }).click();
    await p.getByText('Fill in the state, license type and license number.').waitFor();
    await p.getByRole('textbox', { name: 'State' }).fill('Nevada');
    await p.getByRole('textbox', { name: 'License type' }).fill('Barber');
    await p.getByRole('textbox', { name: 'License number' }).fill('b-1234');
    await p.getByRole('button', { name: 'Submit for review' }).click();
    await p.getByText('Barber · Nevada · B-1234').waitFor();
    await p.getByText(/Checking\. Usually under 24 hours/).waitFor();
    if (await p.getByRole('button', { name: 'Submit for review' }).count()) throw new Error('could submit twice');
    await p.goBack();
    await signOut('Studio');
  });
  await shot(p, 'p6-verify');

  let apptId = '';
  await step('a booked client sees where to go and what to do before, and confirms', async () => {
    await signIn('dee@example.com', 'I get beauty services');
    apptId = await p.evaluate(() => {
      const acc = JSON.parse(localStorage.getItem('ofalltradzz.demo.v1')).accounts;
      const vee = acc.find((a) => a.email === 'vee@example.com').id;
      const dee = acc.find((a) => a.email === 'dee@example.com').id;
      const key = 'ofalltradzz-demo-data.v1.json';
      const d = JSON.parse(localStorage.getItem(key) || '{}');
      const svc = d.booking.services.find((s) => s.providerId === vee);
      svc.prepNote = 'Come with a clean shave line.';
      const start = new Date(Date.now() + 2 * 86400000).toISOString();
      const end = new Date(Date.now() + 2 * 86400000 + 3600000).toISOString();
      d.booking.appts.push({ id: 'appt-reminder-1', providerId: vee, providerName: 'Vee Studio', clientId: dee, providerClientId: null, clientName: 'dee', serviceId: svc.id, serviceName: 'Fade', startsAt: start, endsAt: end, status: 'confirmed', clientNote: null, cancelReason: null, cancelledBy: null, priceCents: 4000, blockedUntil: end, createdAt: start });
      localStorage.setItem(key, JSON.stringify(d));
      return 'appt-reminder-1';
    });
    await p.goto(`http://localhost:8123/appointment/${apptId}`);
    await p.getByText('Before you go').waitFor();
    await p.getByText('Come with a clean shave line.').waitFor();
    await p.getByText(/^Not shared for this visit\./).waitFor();
    await p.getByText('12 Main St, Suite 4').waitFor();
    await p.getByText('Ring bell 4').waitFor();
    await vis(p.getByRole('button', { name: 'Directions' })).waitFor();
    await p.getByRole('button', { name: "I'll be there" }).click();
    await p.getByText("You told Vee Studio you'll be there.").waitFor();
  });
  await shot(p, 'p6-reminder');

  await step('the record goes with a booking; the address waits for the confirm; cancelling ends the share', async () => {
    await p.goto('http://localhost:8123/record/hair');
    await p.getByRole('button', { name: '4C', exact: true }).click();
    await p.getByRole('button', { name: 'Save' }).click();
    await p.waitForTimeout(500);
    const pending = await p.evaluate(() => {
      const acc = JSON.parse(localStorage.getItem('ofalltradzz.demo.v1')).accounts;
      const vee = acc.find((a) => a.email === 'vee@example.com').id;
      const dee = acc.find((a) => a.email === 'dee@example.com').id;
      const key = 'ofalltradzz-demo-data.v1.json';
      const d = JSON.parse(localStorage.getItem(key) || '{}');
      const svc = d.booking.services.find((s) => s.providerId === vee);
      const start = new Date(Date.now() + 4 * 86400000).toISOString();
      const end = new Date(Date.now() + 4 * 86400000 + 3600000).toISOString();
      d.booking.appts.push({ id: 'appt-pending-1', providerId: vee, providerName: 'Vee Studio', clientId: dee, providerClientId: null, clientName: 'dee', serviceId: svc.id, serviceName: 'Fade', startsAt: start, endsAt: end, status: 'pending', clientNote: null, cancelReason: null, cancelledBy: null, priceCents: 4000, blockedUntil: end, createdAt: start });
      localStorage.setItem(key, JSON.stringify(d));
      return 'appt-pending-1';
    });
    await p.goto(`http://localhost:8123/appointment/${pending}`);
    await p.getByText('The address and arrival tips show here once Vee Studio confirms.').waitFor();
    if (await p.getByText('12 Main St, Suite 4').count()) throw new Error('address shown before the provider confirmed');
    await p.getByRole('button', { name: 'Share my record with this visit' }).click();
    await p.getByText(/^Shared with Vee Studio for this visit: Hair\./).waitFor();
    await p.getByRole('button', { name: 'Cancel appointment' }).click();
    await p.getByRole('button', { name: 'Confirm cancellation' }).click();
    await p.getByText('Cancelled.').waitFor();
    const left = await p.evaluate(() => {
      const d = JSON.parse(localStorage.getItem('ofalltradzz-demo-data.v1.json') || '{}');
      return d.sharing.grants.filter((g) => g.appointmentId === 'appt-pending-1' && !g.revokedAt).length;
    });
    if (left !== 0) throw new Error('the share outlived the cancelled booking');
    await p.goto('http://localhost:8123/privacy');
    await p.getByText(/got your record with your booking/).first().waitFor();
    await p.goto(`http://localhost:8123/appointment/${apptId}`);
  });

  await step('the provider sees the client is coming', async () => {
    await p.goto('http://localhost:8123/');
    await p.waitForTimeout(800);
    await signOut('Home');
    await signIn('vee@example.com');
    await p.goto(`http://localhost:8123/appointment/${apptId}?as=provider`);
    await p.getByText("dee confirmed they're coming.").waitFor();
  });

  const movedVisit = () => p.evaluate((id) => JSON.parse(localStorage.getItem('ofalltradzz-demo-data.v1.json')).booking.appts.find((a) => a.id === id), apptId);
  await step('the provider moves the visit, and it waits for the client to answer', async () => {
    const before = await movedVisit();
    await vis(p.getByRole('button', { name: 'Move to another time' })).click();
    const time = vis(p.getByRole('button', { name: /^\d{1,2}:\d{2}\s?(AM|PM)$/ }));
    const days = p.getByRole('button', { name: /^\w{3} \d{1,2}, \w+/ }).filter({ visible: true });
    await days.first().waitFor();
    for (let i = 1; i < await days.count() && !(await time.count()); i++) { await days.nth(i).click(); await p.waitForTimeout(150); }
    await time.click();
    await vis(p.getByRole('button', { name: 'Move appointment' })).click();
    await p.getByText('dee has not said yet whether the new time works.', { exact: false }).filter({ visible: true }).first().waitFor();
    const after = await movedVisit();
    if (after.status !== 'confirmed' || after.movedFrom !== before.startsAt || after.startsAt === before.startsAt) throw new Error(JSON.stringify(after));
  });
  await step('the client is asked about the new time, and says yes', async () => {
    await p.goto('http://localhost:8123/');
    await signOut('Studio');
    await signIn('dee@example.com');
    await p.goto(`http://localhost:8123/appointment/${apptId}`);
    await p.getByText(/^Vee Studio moved this visit from .* to .*\. Does that work for you\?$/).waitFor();
    if (await p.getByRole('button', { name: "I'll be there" }).count()) throw new Error('two questions at once');
    await shot(p, 'r2-new-time');
    await p.getByRole('button', { name: 'Yes, that works' }).click();
    await p.getByText('Vee Studio will see that the new time works.').waitFor();
    await p.getByRole('button', { name: "I'll be there" }).waitFor();
    if ((await movedVisit()).movedFrom) throw new Error('still waiting');
  });
  await step('a provider can delete their account too', async () => {
    await p.goto('http://localhost:8123/');
    await signOut('Home');
    await signIn('vee@example.com');
    await tab('Studio');
    await vis(p.getByRole('button', { name: 'Delete my account' })).click();
    await p.getByText(/It also deletes your business/).waitFor();
    await shot(p, 'r2-delete-account');
    await vis(p.getByRole('button', { name: 'Delete my account' })).click();
    if (await p.getByRole('button', { name: 'Delete everything' }).isEnabled()) throw new Error('can delete without typing DELETE');
    await p.getByLabel('Type DELETE to confirm').fill('DELETE');
    await p.getByRole('button', { name: 'Delete everything' }).click();
    await p.getByRole('button', { name: 'Sign in' }).waitFor();
    if (await movedVisit()) throw new Error('the business is still there');
  });

  if (errors.length) console.log('errors', errors);
  await b.close();
})();
