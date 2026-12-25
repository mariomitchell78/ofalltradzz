// Round 2 on the real backend: OFT-005 to OFT-007, shares and cancels at the same moment, arrival
// notes, before-and-after photos after a withdrawal, and hours saved from another time zone.
const { readFileSync } = require('node:fs');
module.exports = async ({ step, enter, open, context, signIn, on, api, creds, tag, appUrl, timeChip, dayLabel }) => {
  const equal = (what, got, want) => { if (got !== want) throw new Error(`${what}: expected ${want}, got ${got}`); };
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const refused = (what, { error }) => { if (!error) throw new Error(`${what} was allowed`); };
  const vis = (l) => l.filter({ visible: true }).first();
  const shop = `${tag} Color Bar`;
  const [client, other, provider] = [await api('client1'), await api('client2'), await api('provider2')];
  const { createClient } = require('@supabase/supabase-js');
  const visitor = createClient(creds.url, creds.publicKey, { auth: { persistSession: false } });
  const idOf = async (c) => ok(await c.auth.getUser()).user.id;
  const [clientId, providerId] = [await idOf(client), await idOf(provider)];
  const details = async (id) => ok(await client.rpc('appointment_details', { p_appointment: id }))[0];
  const visits = async () => ok(await client.from('appointments').select('id').eq('provider_id', providerId)).length;
  const reads = '**/rest/v1/appointments?*';
  ok(await provider.from('provider_profiles').update({ address_line: '1 Synthetic Way', arrival_note: 'Synthetic gate code 0000' }).eq('user_id', providerId));

  let p, visit, address;
  const pick = async (days) => {
    await p.goto(`${appUrl}/provider/${providerId}`);
    await p.getByRole('button', { name: `Book ${tag} Gloss` }).click();
    await p.getByRole('button', { name: dayLabel(days) }).click();
    await p.getByRole('button', { name: timeChip }).first().click();
  };

  await step('OFT-006: on a slow connection, three fast taps make one booking and nothing says it is missing', async () => {
    p = await enter('client1');
    await pick(8);
    const before = await visits();
    await p.route(reads, async (r) => { await new Promise((f) => setTimeout(f, 3000)); await r.continue(); });
    await p.evaluate(() => {
      window.falseAlarms = [];
      new MutationObserver(() => { const m = document.body.innerText.match(/isn.t available|Not found|could not load/); if (m) window.falseAlarms.push(m[0]); })
        .observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await p.getByRole('button', { name: 'Book appointment' }).evaluate((n) => { n.click(); n.click(); n.click(); });
    await p.waitForURL('**/appointment/**');
    await p.getByLabel('Loading').filter({ visible: true }).first().waitFor();
    await p.getByText('You are booked.').waitFor();
    equal('false alarms', (await p.evaluate(() => window.falseAlarms)).join(), '');
    equal('new bookings', (await visits()) - before, 1);
    await p.unroute(reads);
    address = p.url();
    visit = new URL(address).pathname.split('/').pop();
  });
  await step('OFT-006: a failed connection says so, and Try again recovers', async () => {
    await p.route(reads, (r) => r.abort());
    await p.goto(address);
    await p.getByText('We could not load this appointment').waitFor();
    await p.unroute(reads);
    await p.getByRole('button', { name: 'Try again' }).click();
    await p.getByText('You are booked.').waitFor();
  });
  await step('a confirmed visit shows the address and arrival note', async () => {
    await p.getByText('Synthetic gate code 0000').waitFor();
    equal('address', (await details(visit)).address_line, '1 Synthetic Way');
  });
  await step('OFT-005: the provider cancels; the open screen and the original address both stop saying booked', async () => {
    ok(await provider.rpc('cancel_booking', { p_id: visit, p_reason: null }));
    await vis(p.getByText('Cancelled', { exact: true })).waitFor({ timeout: 45_000 });
    equal('"You are booked." on the open screen', await p.getByText('You are booked.').count(), 0);
    await p.goto(address);
    await vis(p.getByText('Cancelled', { exact: true })).waitFor();
    equal('"You are booked." after a reload', await p.getByText('You are booked.').count(), 0);
    equal('arrival note on screen', await p.getByText('Synthetic gate code 0000').count(), 0);
    equal('arrival note from the server', (await details(visit)).arrival_note, null);
  });
  await step('a request that is waiting, then declined, never gets the address or arrival note', async () => {
    ok(await provider.from('provider_profiles').update({ instant_book: false }).eq('user_id', providerId));
    try {
      const [service] = ok(await client.from('services').select('id').eq('provider_id', providerId).limit(1));
      const from = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10);
      const [slot] = ok(await client.rpc('bookable_slots', { p_service: service.id, p_from: from, p_days: 3 }));
      const a = [ok(await client.rpc('request_booking', { p_service: service.id, p_starts_at: slot.starts_at, p_note: null }))].flat()[0];
      for (const status of ['pending', 'declined']) {
        if (status === 'declined') ok(await provider.rpc('respond_booking', { p_id: a.id, p_accept: false }));
        const d = await details(a.id);
        equal(`${status} visit`, `${d.address_line} ${d.arrival_note}`, 'null null');
      }
    } finally { ok(await provider.from('provider_profiles').update({ instant_book: true }).eq('user_id', providerId)); }
  });

  await step('sharing and cancelling at the same moment leaves no access (12 visits), and a double share makes one', async () => {
    const [pc] = ok(await provider.from('provider_clients').select('id').eq('client_id', clientId).limit(1));
    const [service] = ok(await provider.from('services').select('id').eq('provider_id', providerId).limit(1));
    const ids = [];
    for (let i = 0; i < 12; i++) {
      const at = new Date(Date.now() + (40 + i) * 86_400_000).toISOString();
      ids.push([ok(await provider.rpc('provider_book', { p_provider_client: pc.id, p_service: service.id, p_starts_at: at, p_note: null }))].flat()[0].id);
    }
    const share = (id) => client.rpc('share_record_for_booking', { p_appointment: id, p_sections: ['hair'] });
    const live = async (id) => ok(await client.rpc('client_list_grants')).filter((g) => g.appointment_id === id && g.is_active).length;
    await Promise.all([share(ids[0]), share(ids[0]), share(ids[0])]);
    equal('open shares after three at once', await live(ids[0]), 1);
    await Promise.all(ids.flatMap((id) => [share(id), provider.rpc('cancel_booking', { p_id: id, p_reason: null })]));
    const states = ok(await client.from('appointments').select('status').in('id', ids)).map((a) => a.status);
    equal('visits cancelled', states.filter((s) => s === 'cancelled').length, 12);
    let left = 0;
    for (const id of ids) left += await live(id);
    equal('open shares on cancelled visits', left, 0);
  });

  let conv;
  await step('OFT-007: a member sees the conversation and can write in it', async () => {
    conv = ok(await client.rpc('open_conversation', { p_other: providerId, p_as: 'client' }));
    await p.goto(`${appUrl}/thread/${conv}`);
    await p.getByRole('textbox', { name: 'Message' }).fill(`Private hello ${tag}`);
    await p.getByRole('button', { name: 'Send', exact: true }).click();
    await vis(p.getByText(`Private hello ${tag}`)).waitFor();
  });
  await step('OFT-007: client 2 gets no composer, photo button, menu or message, and the server refuses too', async () => {
    const q = await enter('client2');
    await q.goto(`${appUrl}/thread/${conv}`);
    await q.getByText("This conversation isn't available").waitFor();
    equal('text boxes', await q.getByRole('textbox').count(), 0);
    for (const name of ['Send', 'Send a photo', 'Conversation options']) equal(name, await q.getByRole('button', { name, exact: true }).count(), 0);
    equal('messages read', ok(await other.from('messages').select('id').eq('conversation_id', conv)).length, 0);
    refused('a message', await other.rpc('send_message', { p_conversation: conv, p_body: 'should not arrive' }));
    refused('a photo', await other.storage.from('message-photos').upload(`${conv}/x.jpg`, Buffer.from([255, 216, 255]), { contentType: 'image/jpeg' }));
    await q.goto(address);
    await q.getByText("This appointment isn't available").waitFor();
    const [entry] = ok(await client.from('record_entries').select('id').eq('client_id', clientId).limit(1));
    await q.goto(`${appUrl}/record/history/${entry.id}`);
    await q.getByText("This history isn't available").waitFor();
    on(p);
    await p.goto(`${appUrl}/record/history/${entry.id}`);
    await p.getByText(/^Version \d+ · current$/).waitFor();
  });

  let pro, paths;
  const photo = readFileSync('e2e/fixtures/photo.jpg');
  const files = provider.storage.from('before-after');
  const canLink = async (c) => (await Promise.all(paths.map((x) => c.storage.from('before-after').createSignedUrl(x, 60)))).filter((r) => !r.error).length;
  try {
    await step('before and after: a provider sends a pair from the browser, and only the client can open it', async () => {
      const [service] = ok(await provider.from('services').select('id').eq('provider_id', providerId).limit(1));
      const [pc] = ok(await provider.from('provider_clients').select('id').eq('client_id', clientId).limit(1));
      ok(await provider.rpc('provider_book', { p_provider_client: pc.id, p_service: service.id, p_starts_at: new Date(Date.now() + 60 * 86_400_000).toISOString(), p_note: null }));
      pro = await enter('provider2');
      await pro.goto(`${appUrl}/business/before-after?client=${clientId}&name=Avery`);
      for (const which of ['Before', 'After']) {
        const [chooser] = await Promise.all([pro.waitForEvent('filechooser'), pro.getByRole('button', { name: `Add ${which} photo` }).click()]);
        await chooser.setFiles('./e2e/fixtures/photo.jpg');
        await pro.getByRole('button', { name: `Retake ${which} photo` }).waitFor();
      }
      await pro.getByRole('button', { name: 'Ask Avery for OK' }).click();
      await pro.getByText(/^Sent\. Avery will see it/).waitFor();
      const [r] = ok(await client.from('before_after_requests').select('*'));
      paths = [r.before_path, r.after_path];
      equal('links for the client', await canLink(client), 2);
      equal('links for another client', await canLink(other), 0);
      equal('links for the public', await canLink(visitor), 0);
    });
    let short;
    await step('approved and on the portfolio, the public sees it through a short-lived link and no public copy exists', async () => {
      on(p);
      await p.goto(`${appUrl}/before-after`);
      await p.getByRole('button', { name: 'Yes, they can show it' }).click();
      await p.getByText('You said yes.').waitFor();
      equal('links for the public before it is on the portfolio', await canLink(visitor), 0);
      refused('swapping an approved photo', await files.upload(paths[1], photo, { contentType: 'image/jpeg' }));
      on(pro);
      await pro.reload();
      await pro.getByRole('button', { name: 'Add to portfolio' }).click();
      await pro.getByText('On your portfolio').waitFor();
      equal('links for the public', await canLink(visitor), 2);
      const link = ok(await visitor.storage.from('before-after').createSignedUrl(paths[1], 60)).signedUrl;
      equal('opening the link', (await fetch(link)).status, 200);
      short = ok(await visitor.storage.from('before-after').createSignedUrl(paths[0], 2)).signedUrl;
      equal('files copied to the public bucket', ok(await provider.storage.from('portfolio').list(providerId)).length, 0);
      for (const bucket of ['before-after', 'portfolio']) for (const x of paths) {
        const r = await fetch(visitor.storage.from(bucket).getPublicUrl(x).data.publicUrl);
        if (r.ok) throw new Error(`a public address in ${bucket} opens the photo`);
      }
      on(p);
      await p.goto(`${appUrl}/provider/${providerId}`);
      await p.getByText('B/A').first().waitFor();
    });
    await step('the client withdraws: no new link, and an old one stops when its time is up', async () => {
      await p.goto(`${appUrl}/before-after`);
      await p.getByRole('button', { name: 'Withdraw my OK' }).click();
      await p.getByText('You withdrew your OK. It is off their portfolio.').waitFor();
      equal('links for the public', await canLink(visitor), 0);
      equal('links for another client', await canLink(other), 0);
      await new Promise((f) => setTimeout(f, 3000));
      const old = await fetch(`${short}&again=1`);
      if (old.ok) throw new Error('an expired link still opens the photo');
      await p.goto(`${appUrl}/provider/${providerId}`);
      await p.getByText(shop).first().waitFor();
      await p.waitForTimeout(1500);
      equal('pairs on the profile', await p.getByText('B/A').count(), 0);
    });
  } finally { if (paths) await files.remove(paths); }

  await step('hours saved from a phone in New York stay on Pacific time, and so do the open times', async () => {
    const [service] = ok(await client.from('services').select('id').eq('provider_id', providerId).limit(1));
    const from = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    const slots = async () => JSON.stringify(ok(await client.rpc('bookable_slots', { p_service: service.id, p_from: from, p_days: 2 })));
    const before = await slots();
    if (before === '[]') throw new Error('no open times to compare');
    const q = await open(undefined, await context({ timezoneId: 'America/New_York' }));
    await signIn(q, 'provider2');
    await q.waitForURL('**/pro/today');
    await q.goto(`${appUrl}/business/hours`);
    await q.getByText('Your phone is on Eastern time. Your hours and bookings stay on Pacific time.').waitFor();
    await q.getByRole('button', { name: 'Save hours' }).click();
    await q.getByText('Hours saved.').waitFor();
    equal('time zone', ok(await provider.from('provider_profiles').select('timezone').eq('user_id', providerId).single()).timezone, 'America/Los_Angeles');
    equal('open times', await slots(), before);
  });
};
