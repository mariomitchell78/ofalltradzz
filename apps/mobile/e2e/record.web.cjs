const { chromium } = require('playwright');
const shot = async (p, n) => { await p.waitForTimeout(700); await p.screenshot({ path: `./e2e-shots/${n}.png` }); };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('pageerror', (e) => errors.push(String(e)));
  const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n')[0]); await shot(p, 'fail'); console.log((await p.locator('body').innerText()).slice(0, 600)); await b.close(); process.exit(1); } };
  await p.goto('http://localhost:8123/');
  await step('sign in (demo)', async () => {
    await p.getByLabel('Email').last().fill('rio@example.com');
    await p.getByLabel('Password').last().fill('password123');
    await p.getByRole('button', { name: 'Sign in' }).click();
    await p.waitForTimeout(800);
  });
  await step('choose client role', async () => {
    await p.getByText('I get beauty services').click();
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForTimeout(1000);
  });
  await step('open My Beauty', async () => {
    await p.getByText('My Beauty').last().click();
    await p.getByText('Sensitivities').first().waitFor();
  });
  await shot(p, 'mybeauty-empty');
  await step('add hair details', async () => {
    await p.getByRole('button', { name: 'Add hair details' }).click();
    await p.getByText('Porosity', { exact: true }).waitFor();
    await p.getByRole('button', { name: '4C', exact: true }).click();
    await p.getByRole('button', { name: 'High', exact: true }).first().click();
    await p.getByLabel('Length (in)').fill('8.5');
    await p.getByRole('button', { name: 'Bleach' }).click();
    await shot(p, 'hair-form');
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText('version 1').waitFor();
  });
  await shot(p, 'mybeauty-hair');
  await step('bad number is rejected', async () => {
    await p.getByRole('button', { name: 'Edit', exact: true }).last().click();
    await p.getByLabel('Length (in)').fill('500');
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText(/Use a number from 0 to 80/).first().waitFor({ timeout: 3000 });
  });
  await shot(p, 'hair-error');
  await step('edit creates version 2', async () => {
    await p.getByLabel('Length (in)').fill('9');
    await p.getByLabel('What changed? (optional)').fill('Trim and growth');
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText('version 2').waitFor();
  });
  await step('history shows both versions with the change', async () => {
    await p.getByRole('button', { name: 'History' }).last().click();
    await p.getByText('Version 2 · current').waitFor();
    await p.getByText('Version 1', { exact: true }).waitFor();
    await p.getByText(/Length: 9 in\s+\(was 8.5 in\)/).waitFor();
  });
  await shot(p, 'history');
  await step('add a sensitivity', async () => {
    await p.getByRole('button', { name: 'Back' }).click();
    await p.getByRole('button', { name: 'Add', exact: true }).click();
    await p.getByRole('button', { name: 'PPD (hair dye)' }).click();
    await p.getByLabel('Tender areas or limits').fill('Tender front hairline');
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText(/PPD \(hair dye\) · Tender front hairline/).waitFor();
  });
  await step('a date that cannot be read is explained next to Save', async () => {
    await p.getByRole('tab', { name: 'Color' }).click();
    await p.getByRole('button', { name: 'Add color details' }).click();
    await p.getByLabel('Current color').fill('Copper');
    await p.getByLabel('Last colored').fill('02/30/2026');
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText('Not saved yet. Please check: Last colored.').waitFor();
  });
  await step('a date typed as MM/DD/YYYY saves', async () => {
    await p.getByLabel('Last colored').fill('10/01/2026');
    await p.getByText('Saves as Oct 1, 2026').waitFor();
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText('Oct 1, 2026', { exact: true }).waitFor();
    await p.getByRole('tab', { name: /Hair/ }).click();
  });
  await step('saving works when the form was opened directly', async () => {
    await p.goto('http://localhost:8123/record/nails');
    await p.getByRole('button', { name: 'Almond' }).click();
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText('Your record is').waitFor();
  });
  await step('data survives a reload', async () => {
    await p.reload();
    await p.getByText('My Beauty').last().click().catch(() => {});
    await p.getByText(/PPD \(hair dye\)/).first().waitFor();
    await p.getByText('version 2').waitFor();
  });
  await shot(p, 'final');
  await b.close();
  console.log('errors', errors);
  if (errors.length) process.exit(1);
})();
