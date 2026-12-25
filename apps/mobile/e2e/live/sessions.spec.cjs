// All four accounts stay signed in side by side in ONE browser, each at its own address.
// On one address they can't: a browser keeps one sign-in per address.
const WHO = ['client1', 'client2', 'provider1', 'provider2'];
module.exports = async ({ step, open, signIn, on, context, creds, sessionUrls, api, tag }) => {
  if (sessionUrls.length !== WHO.length) throw new Error('SESSION_URLS needs four addresses');
  const ctx = await context();
  const pages = {};
  for (const [i, who] of WHO.entries()) {
    await step(`${who} signs in at its own address`, async () => {
      const p = (pages[who] = await open(`${sessionUrls[i]}/sign-in`, ctx));
      await signIn(p, who);
      await p.waitForURL(who.startsWith('client') ? '**/home' : '**/pro/today');
    });
  }
  const signedInAs = (p) => p.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
    return key ? JSON.parse(localStorage.getItem(key)).user.email : null;
  });
  await step('after every tab reloads, each is still its own account', async () => {
    for (const who of WHO) {
      const p = on(pages[who]);
      await p.reload();
      await p.waitForTimeout(1500);
      const email = await signedInAs(p);
      if (email !== creds[who].email) throw new Error(`${who} is signed in as ${email}`);
    }
  });
  await step('a message from client 2 reaches provider 1 while both are open', async () => {
    const [c2, p1] = [await api('client2'), await api('provider1')];
    const { data: me } = await p1.auth.getUser();
    // Messaging opens once two people have a booking together.
    const { data: [service] } = await c2.from('services').select('id').eq('provider_id', me.user.id).limit(1);
    const from = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10);
    const slots = await c2.rpc('bookable_slots', { p_service: service.id, p_from: from, p_days: 3 });
    if (slots.error) throw slots.error;
    const booked = await c2.rpc('request_booking', { p_service: service.id, p_starts_at: slots.data[0].starts_at, p_note: null });
    if (booked.error) throw booked.error;
    const { data: conv, error } = await c2.rpc('open_conversation', { p_other: me.user.id, p_as: 'client' });
    if (error) throw error;
    const text = `Hello from ${tag}`;
    const sent = await c2.rpc('send_message', { p_conversation: conv, p_body: text });
    if (sent.error) throw sent.error;
    const p = on(pages.provider1);
    await p.goto(`${sessionUrls[2]}/thread/${conv}`);
    await p.getByText(text).filter({ visible: true }).first().waitFor();
    if ((await signedInAs(pages.client2)) !== creds.client2.email) throw new Error('client 2 was signed out');
  });
  await step('signing out one account leaves the others signed in', async () => {
    const p = on(pages.client1);
    await p.goto(`${sessionUrls[0]}/home`);
    await p.getByRole('button', { name: 'Sign out' }).click();
    await p.getByRole('button', { name: 'Sign in' }).waitFor();
    if (await signedInAs(p)) throw new Error('client 1 is still signed in');
    for (const who of WHO.slice(1)) if ((await signedInAs(pages[who])) !== creds[who].email) throw new Error(`${who} was signed out too`);
  });
};
