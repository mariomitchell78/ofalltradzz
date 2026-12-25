// Accessibility scan (demo mode): axe-core WCAG 2.1 A/AA rules plus touch target sizes,
// on the main screens for a client and a provider, in dark and light mode.
// Fails on any axe violation and on any control smaller than 24 x 24 px (WCAG 2.2 AA 2.5.8).
// Controls under 44 x 44 px (Apple's guideline) are listed as warnings.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const CLIENT = ['/home', '/my-beauty', '/visits', '/inbox', '/discover', '/privacy', '/share', '/journey', '/notifications', '/feedback', '/delete-account'];
const PROVIDER = ['/pro/today', '/pro/calendar', '/pro/clients', '/pro/studio', '/pro/inbox', '/business/profile', '/business/services', '/business/hours', '/business/link', '/business/revenue', '/business/portfolio', '/business/verify', '/business/campaign'];

(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const report = [];
  let failures = 0;
  for (const scheme of ['dark', 'light']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', colorScheme: scheme });
    const p = await ctx.newPage();
    const signIn = async (email, role) => {
      await p.goto('http://localhost:8123/');
      await p.getByLabel('Email').last().fill(email);
      await p.getByLabel('Password').last().fill('password123');
      await p.getByRole('button', { name: 'Sign in' }).click();
      if (role) { await p.getByText(role).click(); await p.getByRole('button', { name: 'Continue' }).click(); }
      await p.waitForTimeout(800);
    };
    const scan = async (who, route) => {
      await p.goto('http://localhost:8123' + route);
      await p.waitForTimeout(900);
      if (await p.getByTestId('expo-router-unmatched').count()) throw new Error(`no screen at ${route}`);
      await p.evaluate(AXE);
      const res = await p.evaluate(async () => {
        // eslint-disable-next-line no-undef
        const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        const small = [];
        for (const el of document.querySelectorAll('[role="button"],[role="link"],[role="switch"],[role="checkbox"],[role="radio"],[role="tab"],button,a[href],input')) {
          const box = el.getBoundingClientRect();
          if (!box.width || !box.height) continue;
          const name = (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40);
          if (box.width < 44 || box.height < 44) small.push({ name, w: Math.round(box.width), h: Math.round(box.height) });
        }
        // React Native Web renders each Text as its own <div>, and axe joins their text with no space
        // ("Sat" + "12" = "Sat12"), so label-content-name-mismatch fires on labels that do start with
        // the visible words. Re-check those nodes with the text as a person sees it (innerText,
        // aria-hidden parts left out) and keep only real mismatches.
        const norm = (x) => (x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const seen = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((h) => h.remove()); document.body.appendChild(c); const tx = c.innerText; c.remove(); return tx; };
        for (const v of r.violations.filter((x) => x.id === 'label-content-name-mismatch')) {
          v.nodes = v.nodes.filter((n) => { const el = document.querySelector(n.target.join(' ')); return !el || !norm(el.getAttribute('aria-label')).includes(norm(seen(el))); });
        }
        r.violations = r.violations.filter((v) => v.nodes.length);
        return { violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) , count: v.nodes.length })), small };
      });
      const tiny = res.small.filter((s) => s.w < 24 || s.h < 24);
      failures += res.violations.length + tiny.length;
      report.push({ scheme, who, route, ...res, tiny });
      console.log(`${res.violations.length || tiny.length ? 'FAIL' : 'ok  '} ${scheme} ${who} ${route}: ${res.violations.length} axe, ${tiny.length} under 24px, ${res.small.length} under 44px`);
      for (const v of res.violations) console.log(`     ${v.impact} ${v.id} (${v.count}): ${v.help} ${v.nodes.join(' | ')}`);
      for (const s of tiny) console.log(`     tiny target "${s.name}" ${s.w}x${s.h}`);
    };
    await signIn(`a11y-client-${scheme}@example.com`, 'I get beauty services');
    for (const r of CLIENT) await scan('client', r);
    await ctx.clearCookies();
    await p.evaluate(() => localStorage.clear());
    await signIn(`a11y-pro-${scheme}@example.com`, 'I provide beauty services');
    for (const r of PROVIDER) await scan('provider', r);
    await ctx.close();
  }
  fs.mkdirSync(path.join(__dirname, '..', 'e2e-shots'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, '..', 'e2e-shots', 'a11y-report.json'), JSON.stringify(report, null, 2));
  await b.close();
  console.log(failures ? `${failures} accessibility problems` : 'no accessibility problems');
  process.exit(failures ? 1 : 0);
})();
