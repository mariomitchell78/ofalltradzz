// Phase 2 on the real backend: a visit the provider moves, then deleting a client and a provider
// account from the app. Named zz- so it runs last: it deletes this run's client1 and provider2.
const { readFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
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

  const photo = readFileSync('e2e/fixtures/photo.jpg');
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

  let theirs, opened, unopened, othersRecord;
  await step('a client deletes their account in the app', async () => {
    theirs = await book(other, 26);
    othersRecord = ok(await other.from('record_entries').select('id').eq('client_id', otherId)).length;
    const files = client.storage.from('progress-photos');
    const paths = ['front', 'left'].map((angle) => `${clientId}/${randomUUID()}/${angle}.jpg`);
    for (const x of paths) ok(await files.upload(x, photo, { contentType: 'image/jpeg' }));
    [opened, unopened] = await Promise.all(paths.map(async (x) => ok(await files.createSignedUrl(x, 3600)).signedUrl));
    if (!(await status(opened)).startsWith('200')) throw new Error('the photo did not open before the deletion');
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
    await gone('a link nobody opened', unopened);
    await gone('a link that was opened before', opened);
  });

  await step('a provider deletes their account from Studio: business, portfolio and sign-in are gone', async () => {
    const files = provider.storage.from('portfolio');
    const paths = ['a', 'b'].map((n) => `${providerId}/${n}-${randomUUID()}.jpg`);
    for (const x of paths) ok(await files.upload(x, photo, { contentType: 'image/jpeg' }));
    const [seen, unseen] = paths.map((x) => files.getPublicUrl(x).data.publicUrl);
    if (!(await status(seen)).startsWith('200')) throw new Error('the portfolio photo did not open before the deletion');
    const q = await open();
    await signIn(q, 'provider2');
    await q.waitForURL('**/pro/today');
    await q.goto(`${appUrl}/delete-account`);
    await vis(q.getByText(/It also deletes your business/)).waitFor();
    await removeAccount(q);
    await cannotSignIn('provider2');
    equal('the business', ok(await other.from('provider_profiles').select('user_id').eq('user_id', providerId)).length, 0);
    equal('services', ok(await other.from('services').select('id').eq('provider_id', providerId)).length, 0);
    const left = await row(other, theirs.id);
    if (left && left.status !== 'cancelled') throw new Error(`the client's visit is still ${left.status}`);
    await gone('a portfolio photo nobody opened', unseen);
    await gone('a portfolio photo that was opened before', seen);
  });
};
