// Checks the public booking page against a mocked Supabase REST API (no network).
// Run: PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node apps/booking-page/page.test.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookpage-'));
fs.copyFileSync(path.join(__dirname, 'index.html'), path.join(dir, 'index.html'));
fs.writeFileSync(path.join(dir, 'config.js'), 'window.OFT_CONFIG = { url: "https://stub.supabase.test", key: "sb_publishable_test" };');
const start = '2027-01-12T18:00:00.000Z'; // 10:00 AM at the Las Vegas studio, 1:00 PM for this visitor in New York

(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'en-US', timezoneId: 'America/New_York' });
  const errors = [];
  const seen = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await p.route('https://stub.supabase.test/**', async (r) => {
    const u = new URL(r.request().url());
    seen.push(`${r.request().method()} ${u.pathname}${u.search}`);
    if (r.request().headers()['apikey'] !== 'sb_publishable_test') return r.fulfill({ status: 401, body: '[]' });
    const json = (x) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
    if (u.pathname.endsWith('/provider_profiles')) {
      return json(u.searchParams.get('handle') === 'eq.crown-studio'
        ? [{ user_id: 'u1', business_name: 'Crown <b>Studio</b>', bio: 'Silk presses and color.', city: 'Las Vegas', region: 'NV', specialties: ['hair'], cancellation_policy: '24 hours notice.', timezone: 'America/Los_Angeles', instant_book: false, verified_at: '2026-12-01T00:00:00Z', theme: 'blue', instagram_handle: 'crown.studio' }]
        : []);
    }
    if (u.pathname.endsWith('/services')) return json([{ id: 's1', name: 'Silk press', description: null, duration_minutes: 90, price_cents: 8500, price_from: false, price_max_cents: 20000, duration_varies: true }]);
    if (u.pathname.endsWith('/rpc/bookable_slots')) return json([{ starts_at: start, ends_at: '2027-01-12T19:30:00.000Z' }]);
    return r.fulfill({ status: 404, body: '[]' });
  });
  const url = 'file://' + path.join(dir, 'index.html');
  let failed = false;
  const check = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { failed = true; console.log('FAIL', name, String(e).split('\n')[0]); } };

  await p.goto(url + '#crown-studio');
  await check('shows a live provider with services and prices', async () => {
    await p.getByRole('heading', { name: 'Crown <b>Studio</b>' }).waitFor();
    if (await p.locator('h1 b').count()) throw new Error('HTML in the name was rendered');
    await p.getByText('Las Vegas, NV').waitFor();
    await p.getByText('Verified').waitFor();
    await p.getByText('$85 to $200').waitFor();
    await p.getByText('1 hr 30 min+').waitFor();
    await p.getByRole('link', { name: /See more work on Instagram · @crown.studio/ }).waitFor();
    const btnColor = await p.locator('a.btn.primary').evaluate((n) => getComputedStyle(n).backgroundColor);
    if (btnColor !== 'rgb(54, 122, 186)') throw new Error('the provider theme should color the Book button, got ' + btnColor);
    await p.getByText('24 hours notice.').waitFor();
  });
  await check('loads open times on request, on the business clock', async () => {
    await p.getByRole('button', { name: 'See open times for Silk press' }).click();
    const shown = await p.locator('.slot').first().innerText();
    if (!/Tue, Jan 12.*10:00\sAM PST/.test(shown)) throw new Error('shows ' + shown);
  });
  await check('links to the app with the handle', async () => {
    const href = await p.getByRole('link', { name: 'Book in the OFALLTRADZZ app' }).getAttribute('href');
    if (href !== 'ofalltradzz://p/crown-studio') throw new Error(href);
  });
  await check('reads only public data with the publishable key', async () => {
    if (!seen.some((s) => s.includes('is_public=eq.true'))) throw new Error('profile query is not limited to live profiles');
    if (seen.some((s) => /appointments|provider_clients|record|formulas/.test(s))) throw new Error('requested private data');
  });
  await p.goto(url + '#nobody-here');
  await check('an unknown or hidden handle says not taking bookings', async () => p.getByRole('heading', { name: 'Not taking bookings' }).waitFor());
  await p.goto(url + '#Bad Handle!');
  await check('a malformed link asks for the provider link', async () => p.getByRole('heading', { name: 'Find your provider' }).waitFor());
  await p.screenshot({ path: path.join(dir, 'shot.png') });
  console.log('errors', errors);
  await b.close();
  process.exit(failed || errors.length ? 1 : 0);
})();
