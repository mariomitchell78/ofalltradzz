// The QA build is the real app on the test backend, and a booking goes from request to confirmed.
module.exports = async ({ step, open, signIn, enter, on, creds, tag, appUrl, timeChip, dayLabel }) => {
  await step('sign-in shows the build, no demo mode, and refuses a wrong password', async () => {
    const p = await open();
    await p.getByText(/qa · /).waitFor();
    if (await p.getByText('Demo mode').count()) throw new Error('demo mode is on');
    await signIn(p, 'client1', 'wrong-password-123');
    await p.getByText('That email and password did not match').waitFor();
  });

  let c1;
  await step('client 1 signs in; no testing kit, and the record comes from the database', async () => {
    c1 = await enter('client1');
    await c1.waitForTimeout(2000);
    for (const t of ['Open the test tour', 'Tests', 'Demo mode']) if (await c1.getByText(t, { exact: t === 'Tests' }).count()) throw new Error(`"${t}" is showing`);
    await c1.goto(`${appUrl}/record/hair`); // a direct link, so it also checks page refreshes
    await c1.getByRole('button', { name: '4C', exact: true }).waitFor();
  });
  await step('Discover lists the test providers and no sample providers', async () => {
    await c1.goto(`${appUrl}/discover`);
    await c1.getByRole('button', { name: `${tag} Loc Studio` }).first().waitFor();
    await c1.getByRole('button', { name: `${tag} Color Bar` }).first().waitFor();
    if (await c1.getByText('(sample)').count()) throw new Error('sample providers are listed');
  });
  await step('client 1 requests a booking', async () => {
    await c1.getByRole('button', { name: `${tag} Loc Studio` }).first().click();
    await c1.getByRole('button', { name: `Book ${tag} Retwist` }).click();
    await c1.getByRole('button', { name: dayLabel(2) }).click();
    await c1.getByRole('button', { name: timeChip }).first().click();
    await c1.getByRole('button', { name: 'Request appointment' }).click();
    await c1.getByText('Request sent. You will see here when it is confirmed.').waitFor();
  });
  await step('provider 1 sees it (nothing confirmed it automatically) and approves', async () => {
    const p1 = await enter('provider1');
    await p1.getByText(/Requests waiting for you/).waitFor();
    await p1.getByRole('button', { name: `${tag} Retwist with Avery` }).filter({ visible: true }).first().click();
    await p1.getByRole('button', { name: 'Approve request' }).click();
    await p1.getByText('Approved. The client sees it as confirmed.').waitFor();
  });
  await step('client 1 sees it confirmed after a refresh', async () => {
    on(c1);
    await c1.reload();
    await c1.getByText('Confirmed').filter({ visible: true }).first().waitFor();
  });
};
