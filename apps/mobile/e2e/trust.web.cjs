// Round 2 defects in demo mode: OFT-005 (confirmation follows the visit's status), OFT-006 (no
// false "not available", one booking per tap), OFT-007 (conversations and record history of other
// people), arrival notes, and business hours that stay put when the provider travels.
const { chromium } = require('playwright');
const URL0 = 'http://localhost:8123';
const DATA = 'ofalltradzz-demo-data.v1.json';
const LA = 'America/Los_Angeles';
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const errors = [];
  /** A phone in some time zone. Passing another page's context moves its storage there. */
  const phone = async (timezoneId, from) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', timezoneId, storageState: from ? await from.storageState() : undefined });
    // Remembers every "isn't available" or "Not found" that was on screen, even for one frame.
    await ctx.addInitScript(() => {
      window.falseAlarms = [];
      const look = () => { const m = document.body?.innerText.match(/isn.t available|Not found|could not load/); if (m) window.falseAlarms.push(m[0]); };
      new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true });
    });
    const p = await ctx.newPage();
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    p.on('pageerror', (e) => errors.push(String(e)));
    return p;
  };
  let p = await phone(LA);
  const shot = async (n) => { await p.waitForTimeout(500); await p.screenshot({ path: `./e2e-shots/${n}.png`, fullPage: true }); };
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n').slice(0, 10).join('\n')); await shot('fail'); console.log((await p.locator('body').innerText()).slice(0, 1500)); await b.close(); process.exit(1); } };
  const equal = (what, got, want) => { if (got !== want) throw new Error(`${what}: expected ${want}, got ${got}`); };
  const vis = (l) => l.filter({ visible: true }).first();
  const gone = async (text) => equal(`"${text}" on screen`, await p.getByText(text).filter({ visible: true }).count(), 0);
  const signIn = async (email, role) => {
    await p.getByLabel('Email').last().fill(email);
    await p.getByLabel('Password').last().fill('password123');
    await p.getByRole('button', { name: 'Sign in' }).click();
    if (role) { await p.getByText(role).click(); await p.getByRole('button', { name: 'Continue' }).click(); }
    await p.waitForTimeout(800);
  };
  const signOut = async (tab) => { await p.goto(URL0); await p.getByText(tab, { exact: true }).last().click(); await vis(p.getByRole('button', { name: 'Sign out' })).click(); await p.getByRole('button', { name: 'Sign in' }).waitFor(); };
  const data = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DATA);
  const day = (n) => { const d = new Date(Date.now() + n * 86_400_000); const f = (o) => d.toLocaleDateString('en-US', { timeZone: LA, ...o }); return new RegExp(`^${f({ weekday: 'short' })} ${f({ day: 'numeric' })}, ${f({ month: 'long' })}`); };
  const time = /^\d{1,2}:\d{2}\s?(AM|PM)$/;
  let providerId;
  const openBooking = async (n) => {
    await p.goto(`${URL0}/provider/${providerId}`);
    await p.getByRole('button', { name: 'Book Silk press' }).click();
    await p.getByRole('button', { name: day(n) }).click();
    await vis(p.getByRole('button', { name: time })).click();
  };
  await p.goto(URL0);

  await step('an instant-booking provider with an address and an arrival note', async () => {
    await signIn('crown@example.com', 'I provide beauty services');
    await p.getByText('Studio', { exact: true }).last().click();
    await p.getByRole('button', { name: /^Services\./ }).click();
    await p.getByRole('button', { name: 'Add a service' }).click();
    await p.getByRole('textbox', { name: 'Service name' }).fill('Silk press');
    await p.getByRole('button', { name: 'Save service' }).click();
    await p.getByText(/· 1 hr$/).waitFor();
    await p.goBack();
    await p.getByRole('button', { name: /^Hours and time off\./ }).click();
    equal('first set-up starts from the phone', await p.getByRole('radio', { name: 'Pacific' }).getAttribute('aria-checked'), 'true');
    for (let i = 0; i < 2; i++) await vis(p.getByRole('button', { name: 'Closed' })).click();
    await p.getByRole('button', { name: 'Save hours' }).click();
    await p.getByText('Hours saved.').waitFor();
    await p.goBack();
    await p.getByRole('button', { name: /^Profile\./ }).click();
    await p.getByRole('textbox', { name: 'Business name' }).fill('Crown Studio');
    await p.getByRole('textbox', { name: /^Studio address/ }).fill('12 Main St');
    await p.getByRole('textbox', { name: /^Arrival tips/ }).fill('Gate code 4412');
    await p.getByRole('button', { name: 'Instant booking' }).click();
    await p.getByRole('button', { name: 'Live: take bookings' }).click();
    await p.getByRole('button', { name: 'Save profile' }).click();
    await p.getByText('Saved. Your profile is live.').waitFor();
    providerId = Object.keys((await data()).booking.hours)[0];
  });

  let first;
  await step('OFT-006: two fast taps make one booking, and nothing says it is missing on the way', async () => {
    await signOut('Studio');
    await signIn('maya@example.com', 'I get beauty services');
    await openBooking(2);
    await p.evaluate(() => { window.falseAlarms = []; });
    await p.getByRole('button', { name: 'Book appointment' }).evaluate((n) => { n.click(); n.click(); n.click(); });
    await p.getByText('You are booked.').waitFor();
    equal('false alarms', (await p.evaluate(() => window.falseAlarms)).join(), '');
    equal('bookings', (await data()).booking.appts.length, 1);
    first = p.url();
    if (!first.includes('fresh=1')) throw new Error(`expected the confirmation address, got ${first}`);
  });
  await step('a confirmed visit shows the address and arrival note', async () => {
    await p.getByText('12 Main St').waitFor();
    await p.getByText('Gate code 4412').waitFor();
  });
  await shot('trust-booked');
  await step('OFT-005: after cancelling, nothing says you are booked, also from the original address', async () => {
    await p.getByRole('button', { name: 'Cancel appointment' }).click();
    await p.getByRole('button', { name: 'Confirm cancellation' }).click();
    await p.getByText('Cancelled.', { exact: true }).waitFor();
    await gone('You are booked.');
    await gone('Gate code 4412');
    await gone('12 Main St');
    await p.goto(first);
    await vis(p.getByText('Cancelled', { exact: true })).waitFor();
    await gone('You are booked.');
  });
  await shot('trust-cancelled');
  await step('OFT-005: a moved visit is still booked, at its new time', async () => {
    await openBooking(3);
    await p.getByRole('button', { name: 'Book appointment' }).click();
    await p.getByText('You are booked.').waitFor();
    first = p.url();
    await p.getByRole('button', { name: 'Move to another time' }).click();
    await p.getByRole('button', { name: day(4) }).click();
    await p.getByRole('button', { name: time }).nth(3).click();
    await p.getByRole('button', { name: 'Move appointment' }).click();
    await p.waitForURL('**/appointment/**');
    await vis(p.getByText(/9:45\sAM to 10:45\sAM/)).waitFor();
    await p.goto(first);
    await p.getByText('You are booked.').waitFor();
    await vis(p.getByText(/9:45\sAM to 10:45\sAM/)).waitFor();
  });
  let thread, entry;
  await step('OFT-007: someone in the conversation has the composer', async () => {
    await vis(p.getByRole('button', { name: 'Message Crown Studio' })).click();
    await p.waitForURL('**/thread/**');
    thread = p.url();
    await p.getByRole('textbox', { name: 'Message' }).fill('See you then');
    await p.getByRole('button', { name: 'Send', exact: true }).click();
    await vis(p.getByText('See you then')).waitFor();
    await p.getByRole('button', { name: 'Send a photo' }).waitFor();
  });
  await step('your own record history opens', async () => {
    await p.goto(`${URL0}/record/hair`);
    await p.getByRole('button', { name: '4C', exact: true }).click();
    await p.getByRole('button', { name: 'Save' }).click();
    await p.waitForTimeout(500);
    entry = (await data()).record.entries[0].id;
    await p.goto(`${URL0}/record/history/${entry}`);
    await p.getByText('Version 1 · current').waitFor();
  });
  await step('OFT-007: another client gets no composer, photo button, menu or words from it', async () => {
    await signOut('Home');
    await signIn('noor@example.com', 'I get beauty services');
    await p.goto(thread);
    await p.getByText("This conversation isn't available").waitFor();
    equal('message boxes', await p.getByRole('textbox').count(), 0);
    for (const name of ['Send', 'Send a photo', 'Conversation options']) equal(name, await p.getByRole('button', { name, exact: true }).count(), 0);
    await gone('See you then');
    await gone(/Say hello/);
  });
  await shot('trust-thread-denied');
  await step('another client cannot open the visit or the record history either, and is told so', async () => {
    await p.goto(first);
    await p.getByText("This appointment isn't available").waitFor();
    await gone('Crown Studio');
    await p.goto(`${URL0}/record/history/${entry}`);
    await p.getByText("This history isn't available").waitFor();
    await gone(/Version/);
  });

  await step('the provider travels to New York: hours, calendar and open times do not move', async () => {
    await signOut('Home');
    const before = await data();
    p = await phone('America/New_York', p.context());
    await p.goto(URL0);
    await signIn('crown@example.com');
    await p.goto(`${URL0}/business/hours`);
    await p.getByText('Your phone is on Eastern time. Your hours and bookings stay on Pacific time.').waitFor();
    await p.getByRole('button', { name: 'Save hours' }).click();
    await p.getByText('Hours saved.').waitFor();
    const after = await data();
    equal('time zone after saving hours in New York', after.booking.profiles[providerId].timezone, LA);
    equal('hours', JSON.stringify(after.booking.hours), JSON.stringify(before.booking.hours));
    await p.goto(`${URL0}/pro/calendar`);
    await p.getByRole('button', { name: day(4) }).click();
    await p.getByRole('button', { name: /Silk press with maya, .* at 9:45\sAM P[SD]T, Confirmed/ }).waitFor();
  });
  await shot('trust-travelling-calendar');
  await step('time off typed in New York is blocked on the business clock', async () => {
    await p.goto(`${URL0}/business/hours`);
    const d = new Date(Date.now() + 5 * 86_400_000);
    const f = (o) => d.toLocaleDateString('en-US', { timeZone: LA, ...o });
    if (f({ month: 'long' }) !== new Date().toLocaleDateString('en-US', { timeZone: LA, month: 'long' })) await p.getByRole('button', { name: 'Next month' }).click();
    await p.getByRole('button', { name: `${f({ weekday: 'long' })}, ${f({ month: 'long' })} ${f({ day: 'numeric' })}`, exact: true }).click();
    await p.getByRole('textbox', { name: 'From (optional)' }).fill('09:00');
    await p.getByRole('textbox', { name: 'To (optional)' }).fill('10:00');
    await p.getByRole('button', { name: 'Block this time' }).click();
    await p.getByText(/9:00\sAM to 10:00\sAM/).waitFor();
    const [off] = (await data()).booking.timeOff;
    equal('blocked from', new Date(off.startsAt).toLocaleTimeString('en-US', { timeZone: LA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), '09:00');
  });
  await step('a client in New York books on the business clock, and sees their own time too', async () => {
    await signOut('Studio');
    await signIn('maya@example.com');
    await p.goto(`${URL0}/provider/${providerId}`);
    await p.getByRole('button', { name: 'Book Silk press' }).click();
    await p.getByRole('button', { name: day(6) }).click();
    await p.getByText(/^Times are in Pacific time \(P[SD]T\), where Crown Studio works\.$/).waitFor();
    await p.getByRole('button', { name: /^9:00\sAM$/ }).click();
    await p.getByRole('button', { name: 'Book appointment' }).click();
    await p.getByText('You are booked.').waitFor();
    await p.getByText(/9:00\sAM to 10:00\sAM P[SD]T/).first().waitFor();
    await p.getByText(/12:00\sPM on your clock/).waitFor();
  });
  await shot('trust-client-new-york');

  console.log('errors', errors);
  await b.close();
  process.exit(errors.length ? 1 : 0);
})();
