// Phase 2 on the real backend: a visit the provider moves, then deleting a client and a provider
// account from the app. Named zz- so it runs last: it deletes this run's client1 and provider2.
module.exports = async ({ step, enter, open, signIn, api, creds, tag, appUrl }) => {
  const equal = (what, got, want) => { if (got !== want) throw new Error(`${what}: expected ${want}, got ${got}`); };
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const vis = (l) => l.filter({ visible: true }).first();
  const [client, other, provider] = [await api('client1'), await api('client2'), await api('provider2')];
  const idOf = async (c) => ok(await c.auth.getUser()).user.id;
  const [clientId, otherId, providerId] = [await idOf(client), await idOf(other), await idOf(provider)];
  const shop = `${tag} Color Bar`;
  const [service] = ok(await provider.from('services').select('id').eq('provider_id', providerId).limit(1));
  ok(await provider.from('provider_profiles').update({ instant_book: true }).eq('user_id', providerId));
  const slots = async (c, days) => ok(await c.rpc('bookable_slots', { p_service: service.id, p_from: new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10), p_days: 3 }));
  const book = async (c, days) => {
    const [slot] = await slots(c, days);
    return [ok(await c.rpc('request_booking', { p_service: service.id, p_starts_at: slot.starts_at, p_note: 'Synthetic private note' }))].flat()[0];
  };
  const row = async (c, id) => ok(await c.from('appointments').select('*').eq('id', id))[0];

  let visit, p;
  await step('the provider moves a visit: it stays booked, and the client is asked', async () => {
    visit = await book(client, 20);
    equal('status after booking', visit.status, 'confirmed');
    const free = (await slots(provider, 23)).find((s) => s.starts_at !== visit.starts_at);
    ok(await provider.rpc('reschedule_booking', { p_id: visit.id, p_starts_at: free.starts_at }));
    const moved = await row(provider, visit.id);
    equal('status after the move', moved.status, 'confirmed');
    equal('the old time is kept', new Date(moved.moved_from).getTime(), new Date(visit.starts_at).getTime());
    p = await enter('client1');
    await p.goto(`${appUrl}/appointment/${visit.id}`);
    await vis(p.getByText(/moved this visit from .* to .*\. Does that work for you\?$/)).waitFor();
  });
  await step('nobody else can answer for the client; the client says yes, and the provider sees it', async () => {
    const now = await row(provider, visit.id);
    for (const c of [other, provider]) await c.rpc('accept_new_time', { p_appointment: visit.id, p_starts_at: now.starts_at });
    if (!(await row(provider, visit.id)).moved_from) throw new Error('someone else answered for the client');
    await vis(p.getByRole('button', { name: 'Yes, that works' })).click();
    await vis(p.getByText(`${shop} will see that the new time works.`)).waitFor();
    equal('waiting for an answer', (await row(provider, visit.id)).moved_from, null);
  });

  // The functions are deployed by hand, after they reach main. Before that a pull request cannot
  // test them here (CI runs them on a local Supabase instead). On a deployed site, missing is a failure.
  const probe = await fetch(`${creds.url}/functions/v1/delete-account`, { method: 'POST' });
  if (probe.status === 404 && /^http:\/\/localhost[:/]/.test(appUrl)) return console.log('NOT RUN: account deletion, because delete-account is not deployed to the test project yet');
  equal('delete-account without sign-in', probe.status, 401);

  const status = async (u) => { const r = await fetch(u); await r.arrayBuffer(); return `${r.status} (cache ${r.headers.get('cf-cache-status')})`; };
  const gone = async (what, u) => { const s = await status(u); if (s.startsWith('200')) throw new Error(`${what} still opens: ${s}`); };
  const cannotSignIn = async (who) => { if (await api(who).then(() => true, () => false)) throw new Error(`${who} can still sign in`); };
  const removeAccount = async (page) => {
    await vis(page.getByRole('button', { name: 'Delete my account' })).click();
    equal('can delete before typing DELETE', await page.getByRole('button', { name: 'Delete everything' }).isEnabled(), false);
    await page.getByLabel('Type DELETE to confirm').fill('DELETE');
    await page.getByRole('button', { name: 'Delete everything' }).click();
    await page.getByRole('button', { name: 'Sign in' }).waitFor({ timeout: 60_000 });
  };

  const choose = async (page, button) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), vis(page.getByRole('button', { name: button })).click()]);
    await chooser.setFiles('./e2e/fixtures/photo.jpg');
  };

  let theirs, links, othersRecord;
  await step('the app opens private photos only through links that last 5 minutes at most', async () => {
    const life = (url) => { const t = JSON.parse(Buffer.from(new URL(url).searchParams.get('token').split('.')[1], 'base64url')); return t.exp - t.iat; };
    const shown = (bucket) => p.waitForRequest((r) => r.url().includes(`/object/sign/${bucket}/`) && r.method() === 'GET', { timeout: 45_000 });
    await p.goto(`${appUrl}/journey`);
    await vis(p.getByRole('button', { name: 'Add progress' })).click();
    await vis(p.getByRole('button', { name: 'Photo library' })).click();
    await choose(p, 'Add Front photo');
    await p.getByRole('button', { name: 'Retake Front photo' }).waitFor();
    await p.getByLabel('Date').last().fill('12/01/2026');
    const [progress] = await Promise.all([shown('progress-photos'), vis(p.getByRole('button', { name: 'Save', exact: true })).click()]);
    const conv = ok(await client.rpc('open_conversation', { p_other: providerId, p_as: 'client' }));
    await p.goto(`${appUrl}/thread/${conv}`);
    const [message] = await Promise.all([shown('message-photos'), choose(p, 'Send a photo')]);
    links = [];
    for (const [bucket, r] of [['progress-photos', progress], ['message-photos', message]]) {
      if (!(life(r.url()) <= 300)) throw new Error(`a ${bucket} link lasts ${life(r.url())} seconds`);
      const path = decodeURIComponent(new URL(r.url()).pathname.split(`/object/sign/${bucket}/`)[1]);
      const link = async (seconds) => ok(await client.storage.from(bucket).createSignedUrl(path, seconds)).signedUrl;
      links.push({ bucket, brief: await link(60), until: Date.now() + 60_000, unopened: await link(3600) });
      const { brief } = links.at(-1);
      for (let i = 0; i < 2; i++) if (!(await status(brief)).startsWith('200')) throw new Error(`${bucket} did not open before the deletion`);
    }
  });
  await step('a client deletes their account in the app', async () => {
    theirs = await book(other, 26);
    othersRecord = ok(await other.from('record_entries').select('id').eq('client_id', otherId)).length;
    await p.goto(`${appUrl}/delete-account`);
    await removeAccount(p);
  });
  await step('the client cannot sign in, and the old session reads and deletes nothing', async () => {
    await cannotSignIn('client1');
    const { data } = await client.from('record_entries').select('id');
    equal('record entries for the old session', data?.length ?? 0, 0);
    const { error } = await client.functions.invoke('delete-account', { body: { confirm: 'DELETE MY ACCOUNT' } });
    equal('the old session at delete-account', error?.context?.status, 401);
  });
  await step('the provider sees a cancelled visit without a name or note, and the time is free', async () => {
    const v = await row(provider, visit.id);
    equal('the visit', `${v.status} ${v.client_name} ${v.client_id} ${v.client_note}`, 'cancelled Deleted client null null');
    if (!(await slots(other, 23)).some((s) => new Date(s.starts_at).getTime() === new Date(v.starts_at).getTime())) throw new Error('the time is still taken');
    equal('names left in the client list', ok(await provider.from('provider_clients').select('id').ilike('display_name', 'Avery%')).length, 0);
  });
  await step('another client keeps their visit and record', async () => {
    equal('their visit', (await row(other, theirs.id)).status, 'confirmed');
    equal('their record', ok(await other.from('record_entries').select('id').eq('client_id', otherId)).length, othersRecord);
  });
  await step('links to the deleted photos stop working', async () => {
    // An opened link may still work from Supabase's edge copy until it expires, so wait for that.
    for (const { bucket, brief, until, unopened } of links) {
      await gone(`a link nobody opened in ${bucket}`, unopened);
      await p.waitForTimeout(Math.max(0, until + 3000 - Date.now()));
      await gone(`an opened and expired link in ${bucket}`, brief);
    }
  });

  await step('a provider deletes their account from Studio: business, portfolio and sign-in are gone', async () => {
    const q = await open();
    await signIn(q, 'provider2');
    await q.waitForURL('**/pro/today');
    await q.goto(`${appUrl}/business/portfolio`);
    await choose(q, 'Choose photo');
    await q.getByRole('checkbox', { name: /The client agreed/ }).click();
    await vis(q.getByRole('button', { name: 'Add to portfolio' })).click();
    await q.getByText('Added to your portfolio.').waitFor();
    const files = provider.storage.from('portfolio');
    const [item] = ok(await provider.from('portfolio_items').select('storage_path').eq('provider_id', providerId).like('storage_path', `${providerId}/%`).order('created_at', { ascending: false }).limit(1));
    const seen = files.getPublicUrl(item.storage_path).data.publicUrl;
    if (!(await status(seen)).startsWith('200')) throw new Error('the portfolio photo did not open before the deletion');
    await q.goto(`${appUrl}/delete-account`);
    await vis(q.getByText(/It also deletes your business/)).waitFor();
    await removeAccount(q);
    await cannotSignIn('provider2');
    equal('the business', ok(await other.from('provider_profiles').select('user_id').eq('user_id', providerId)).length, 0);
    equal('services', ok(await other.from('services').select('id').eq('provider_id', providerId)).length, 0);
    const left = await row(other, theirs.id);
    if (left && left.status !== 'cancelled') throw new Error(`the client's visit is still ${left.status}`);
    // A new address skips the edge copy, which the free plan keeps for a while: see P2-11 in defects.md.
    await gone('the portfolio photo', `${seen}?fresh=${Date.now()}`);
  });
};
