// Preload (node -r ./e2e/route-hook.cjs) that records every app path a test visits.
// Appends one path per line to $E2E_ROUTES (default /tmp/e2e-routes.txt).
const fs = require('fs');
const pw = require('playwright');
const out = process.env.E2E_ROUTES || '/tmp/e2e-routes.txt';
const origLaunch = pw.chromium.launch.bind(pw.chromium);
pw.chromium.launch = async (...args) => {
  const browser = await origLaunch(...args);
  const origNewPage = browser.newPage.bind(browser);
  browser.newPage = async (...a) => {
    const page = await origNewPage(...a);
    const record = () => { try { fs.appendFileSync(out, new URL(page.url()).pathname + '\n'); } catch { /* page closing */ } };
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) record(); });
    // Expo Router updates the URL with history.pushState, which fires no navigation event.
    setInterval(record, 250).unref();
    return page;
  };
  return browser;
};
