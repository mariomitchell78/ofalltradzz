// Runs every *.spec.cjs in this folder against the hosted Supabase TEST project. See README.md.
// APP_URL: where the QA build is served. SESSION_URLS: the per-account addresses, in the order
// client1, client2, provider1, provider2. QA_CREDENTIALS_FILE: written by ../qa/accounts.mjs e2e.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const API = 'https://krrspwqgaodqeewmivgr.supabase.co';
const creds = JSON.parse(fs.readFileSync(process.env.QA_CREDENTIALS_FILE, 'utf8'));
if (!/^e2e-\d+$/.test(creds.prefix)) throw new Error('Live tests use throwaway e2e accounts only, never the standing QA accounts.');
if (creds.url !== API) throw new Error('Live tests run against the test project only.');
const appUrl = process.env.APP_URL.replace(/\/$/, '');
const sessionUrls = (process.env.SESSION_URLS ?? '').split(',').filter(Boolean).map((u) => u.replace(/\/$/, ''));
const shots = path.join(process.cwd(), 'e2e-shots');
fs.mkdirSync(shots, { recursive: true });

const only = process.argv.slice(2);
const specs = fs.readdirSync(__dirname).filter((f) => f.endsWith('.spec.cjs') && (!only.length || only.some((o) => f.startsWith(o)))).sort();

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  let failed = 0, apiCalls = 0;
  const files = new Map();
  for (const spec of specs) {
    const errors = [], contexts = [], lost = [];
    let current;
    const kit = {
      creds, appUrl, sessionUrls, tag: creds.tag,
      timeChip: /^\d{1,2}:\d{2}\s?(AM|PM)$/,
      /** Label of a day on the booking calendar, some days from now, in the providers' time zone. */
      dayLabel(days) {
        const d = new Date(Date.now() + days * 86_400_000);
        const part = (o) => d.toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', ...o });
        return new RegExp(`^${part({ weekday: 'short' })} ${part({ day: 'numeric' })}, ${part({ month: 'long' })}`);
      },
      /** A new phone-sized browser context: nothing shared with any other. */
      async context(opts = {}) {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', timezoneId: 'America/Los_Angeles', ...opts });
        contexts.push(ctx);
        // Files with a hash in their name never change, so contexts share one copy, like one browser's
        // cache would. Without this the run asks for them dozens of times and the host refuses some.
        await ctx.route(/\/(_expo\/static|assets)\/.*[.-][0-9a-f]{32}\.\w+$/, async (route) => {
          const name = new URL(route.request().url()).pathname;
          if (files.has(name)) return route.fulfill(files.get(name));
          try {
            const res = await route.fetch();
            const file = { status: res.status(), contentType: res.headers()['content-type'], body: await res.body() };
            if (res.status() === 200) files.set(name, file);
            await route.fulfill(file);
          } catch { await route.abort().catch(() => undefined); }
        });
        return ctx;
      },
      async open(url = `${appUrl}/sign-in`, ctx) {
        const p = await (ctx ?? (await kit.context())).newPage();
        const own = new URL(url).origin;
        p.setDefaultTimeout(30_000);
        p.on('pageerror', (e) => errors.push(String(e)));
        p.on('request', (r) => {
          const u = r.url();
          if (u.startsWith(API)) apiCalls++;
          else if (/^https?:/.test(u) && new URL(u).origin !== own) errors.push(`unexpected host ${new URL(u).host}`);
        });
        p.on('response', (r) => { if (r.url().startsWith(API) && r.status() >= 500) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
        // Printed only when a spec fails: files the site did not deliver explain a blank page.
        // So do calls the backend refused or dropped. Only the path: the rest can hold a token.
        p.on('response', (r) => { if (r.url().startsWith(API) && r.status() >= 400) lost.push(`${r.request().method()} ${new URL(r.url()).pathname} ${r.status()}`); });
        p.on('requestfailed', (r) => { if (r.url().startsWith(API)) lost.push(`${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText}`); });
        const file = (r) => new URL(r.url()).pathname.split('/').pop();
        p.on('requestfailed', (r) => { if (r.url().startsWith(own)) lost.push(`${file(r)} ${r.failure()?.errorText}`); });
        p.on('response', (r) => { if (r.url().startsWith(own) && r.status() >= 400) lost.push(`${file(r)} ${r.status()}`); });
        await p.goto(url);
        return (current = p);
      },
      async signIn(p, who, password = creds[who].password) {
        await p.getByLabel('Email').last().fill(creds[who].email);
        await p.getByLabel('Password').last().fill(password);
        await p.getByRole('button', { name: 'Sign in' }).click();
      },
      /** Opens a fresh browser context signed in as client1, client2, provider1 or provider2. */
      async enter(who) {
        const p = await kit.open();
        await kit.signIn(p, who);
        await p.waitForURL(who.startsWith('client') ? '**/home' : '**/pro/today');
        return p;
      },
      /** A signed-in supabase-js client, for checking what the database holds or refuses. */
      async api(who) {
        const { createClient } = require('@supabase/supabase-js');
        const c = createClient(creds.url, creds.publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
        const { error } = await c.auth.signInWithPassword(creds[who]);
        if (error) throw error;
        return c;
      },
      totp: require('./totp.cjs'),
      on(p) { return (current = p); },
      async step(name, fn) {
        try { await fn(); console.log('ok  ', name); }
        catch (e) { throw Object.assign(e instanceof Error ? e : new Error(e?.message ?? JSON.stringify(e)), { step: name }); }
      },
    };
    console.log(`\n# ${spec}`);
    try {
      await require(path.join(__dirname, spec))(kit);
      if (errors.length) throw new Error('page errors:\n' + [...new Set(errors)].join('\n'));
    } catch (e) {
      failed++;
      console.log('FAIL', e.step ?? spec, String(e).split('\n').slice(0, 12).join('\n'));
      if (current && !current.isClosed()) {
        const text = (await current.locator('body').innerText().catch(() => '')).slice(0, 1500);
        console.log(text || `(no text; loading spinner: ${await current.getByLabel('Loading').count().catch(() => '?')})`);
        if (lost.length) console.log('files not delivered and calls that failed:\n' + lost.join('\n'));
        await current.screenshot({ path: path.join(shots, `live-${spec}.png`) }).catch(() => undefined);
      }
    }
    for (const c of contexts) await c.close();
  }
  await browser.close();
  if (!apiCalls) { console.log('FAIL no calls reached the test project'); failed++; }
  console.log(`\n${specs.length - failed} of ${specs.length} specs passed, ${apiCalls} calls to the hosted test project`);
  process.exit(failed ? 1 : 0);
})();
