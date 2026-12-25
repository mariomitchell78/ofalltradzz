// The three Edge Functions, running for real against a local Supabase stack: real sign-in, real
// storage, real database. Only Expo's push service is a stand-in, because a test cannot own a phone.
// CI: `supabase start`, `supabase functions serve --env-file ...`, then
//   SUPABASE_URL=... ANON_KEY=... SERVICE_ROLE_KEY=... node --test supabase/tests/functions.test.mjs
// Local stack only: it refuses any other address.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const { SUPABASE_URL: url, ANON_KEY: anon, SERVICE_ROLE_KEY: service, EXPO_PORT = '8799' } = process.env;
assert.match(url ?? '', /^http:\/\/(127\.0\.0\.1|localhost):/, 'local stack only');
const DB = process.env.DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

const sql = (q) => execFileSync('psql', [DB, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim();
const api = (path, { token = service, method = 'POST', body, headers = {} } = {}) => fetch(`${url}${path}`, {
  method, headers: { apikey: token === service ? service : anon, Authorization: `Bearer ${token}`, ...(body instanceof Uint8Array ? {} : { 'Content-Type': 'application/json' }), ...headers },
  body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body),
});
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);

async function person(name) {
  const email = `${name}-${randomUUID().slice(0, 8)}@example.test`, password = `Pw-${randomUUID()}`;
  const made = await api('/auth/v1/admin/users', { body: { email, password, email_confirm: true, user_metadata: { display_name: name } } });
  assert.equal(made.status, 200, await made.clone().text());
  const { id } = await made.json();
  const signIn = await api('/auth/v1/token?grant_type=password', { token: anon, body: { email, password } });
  return { id, email, password, token: (await signIn.json()).access_token };
}
async function upload(bucket, name) {
  const r = await api(`/storage/v1/object/${bucket}/${name}`, { body: jpeg, headers: { 'Content-Type': 'image/jpeg' } });
  assert.equal(r.status, 200, `${bucket}/${name}: ${await r.text()}`);
}
/** Asks storage for the file itself, with the most powerful key. */
const exists = async (bucket, name) => (await api(`/storage/v1/object/authenticated/${bucket}/${name}`, { method: 'GET' })).status === 200;
const fn = (name, opts) => api(`/functions/v1/${name}`, opts);
const job = (name) => fn(name, { token: anon, body: {}, headers: { 'x-notify-secret': sql("select value from private.job_settings where name = 'notify_secret'") } });

// ---------- A stand-in for Expo ----------
const pushes = [];
let expoMode = 'ok', receiptError = null, expo;
before(async () => {
  expo = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; }).on('end', async () => {
      const body = JSON.parse(raw || 'null');
      if (req.url.endsWith('/getReceipts')) {
        return res.end(JSON.stringify({ data: Object.fromEntries(body.ids.map((id) => [id, receiptError ? { status: 'error', details: { error: receiptError } } : { status: 'ok' }])) }));
      }
      if (expoMode === 'down') { res.statusCode = 503; return res.end('{}'); }
      if (expoMode === 'slow') await new Promise((r) => setTimeout(r, 2500));
      pushes.push(...body);
      res.end(JSON.stringify({ data: body.map(() => ({ status: 'ok', id: randomUUID() })) }));
    });
  });
  await new Promise((r) => expo.listen(Number(EXPO_PORT), '0.0.0.0', r));
});
after(() => expo.close());

let ana, ben, pro;
before(async () => {
  [ana, ben, pro] = await Promise.all([person('ana'), person('ben'), person('pro')]);
  sql(`insert into public.user_roles (user_id, role) values ('${ana.id}', 'client'), ('${ben.id}', 'client'), ('${pro.id}', 'provider') on conflict do nothing;
    insert into public.client_profiles (user_id) values ('${ana.id}'), ('${ben.id}') on conflict do nothing;
    insert into public.provider_profiles (user_id, business_name, timezone, is_public) values ('${pro.id}', 'Studio Pro', 'America/New_York', true)
      on conflict (user_id) do update set business_name = excluded.business_name, timezone = excluded.timezone;
    delete from public.notification_outbox`);
});
const visit = (client, days, status = 'confirmed') => sql(`insert into public.appointments (provider_id, client_id, client_name, service_name, starts_at, ends_at, blocked_until, status, created_by)
  select '${pro.id}', '${client.id}', 'ana', 'Scalp treatment', t, t + interval '1 hour', t + interval '1 hour', '${status}', '${client.id}' from (select now() + interval '${days} days' as t) x returning id`);

test('the functions refuse everyone else', async () => {
  for (const name of ['notify', 'cleanup-files']) {
    assert.equal((await fn(name, { token: anon, body: {} })).status, 403, `${name} without the secret`);
    assert.equal((await fn(name, { token: ana.token, body: {}, headers: { 'x-notify-secret': 'guess' } })).status, 403, `${name} with a wrong secret`);
  }
  assert.equal((await fn('delete-account', { token: anon, body: { confirm: 'DELETE MY ACCOUNT' } })).status, 401, 'delete-account without a person');
  assert.equal((await fn('delete-account', { token: ana.token, body: {} })).status, 400, 'delete-account without the phrase');
  assert.equal(sql(`select count(*) from auth.users where id = '${ana.id}'`), '1');
});

test('push: sent once by two runs at the same time, retried after a failure, receipts checked', async () => {
  const phone = 'ExponentPushToken[testphone00001]';
  sql(`insert into public.push_tokens (token, user_id, platform) values ('${phone}', '${pro.id}', 'ios')`);
  expoMode = 'down';
  visit(ana, 3, 'pending');
  assert.equal((await (await job('notify')).json()).failed, 1);
  assert.equal(sql('select last_error from public.notification_outbox'), 'http 503', 'the failure is recorded');
  assert.equal((await (await job('notify')).json()).claimed, 0, 'and not tried again at once');

  sql('update public.notification_outbox set next_attempt_at = now()');
  expoMode = 'slow';
  const runs = await Promise.all([job('notify'), job('notify'), job('notify')]);
  assert.deepEqual(runs.map((r) => r.status), [200, 200, 200]);
  assert.equal(pushes.length, 1, 'one push from three runs');
  assert.equal(pushes[0].to, phone);
  assert.equal(pushes[0].title, 'New booking request');
  assert.match(pushes[0].body, /^ana, \w{3} \w{3} \d+ at \d+:\d\d [AP]M E[SD]T$/);
  assert.ok(!JSON.stringify(pushes).includes('Scalp'), 'the lock screen never shows the service');

  expoMode = 'ok';
  receiptError = 'DeviceNotRegistered';
  sql('update public.push_receipts set check_after = now()');
  assert.equal((await (await job('notify')).json()).receipts, 1);
  assert.equal(sql(`select count(*) from public.push_tokens where token = '${phone}'`), '0', 'a phone without the app is forgotten');
  assert.equal(pushes.length, 1);
});

test('hourly clean-up: withdrawn photos stop existing, approved ones stay', async () => {
  const pair = async (status) => {
    const paths = [`${pro.id}/${randomUUID()}.jpg`, `${pro.id}/${randomUUID()}.jpg`];
    for (const p of paths) await upload('before-after', p);
    sql(`insert into public.before_after_requests (provider_id, client_id, before_path, after_path, status) values ('${pro.id}', '${ben.id}', '${paths[0]}', '${paths[1]}', '${status}')`);
    return paths;
  };
  const kept = await pair('approved'), withdrawn = await pair('withdrawn');
  const signed = await (await api(`/storage/v1/object/sign/before-after/${withdrawn[0]}`, { body: { expiresIn: 600 } })).json();
  assert.equal((await fetch(`${url}/storage/v1${signed.signedURL}`)).status, 200, 'a link made earlier works before the clean-up');
  assert.deepEqual(await (await job('cleanup-files')).json(), { removed: 2, done: true });
  assert.deepEqual(await Promise.all([...kept, ...withdrawn].map((p) => exists('before-after', p))), [true, true, false, false]);
  assert.notEqual((await fetch(`${url}/storage/v1${signed.signedURL}`)).status, 200, 'and not after it');
});

test('a client deletes their account: sign-in, record, photos and access are gone, and the provider is told', async () => {
  const upcoming = visit(ana, 5), past = visit(ana, -5, 'completed');
  const conv = sql(`insert into public.conversations (client_id, provider_id) values ('${ana.id}', '${pro.id}') returning id`);
  const files = [['progress-photos', `${ana.id}/${randomUUID()}/front.jpg`], ['progress-photos', `${ana.id}/no-row/left.jpg`], ['message-photos', `${conv}/${randomUUID()}.jpg`]];
  for (let i = 0; i < 120; i++) files.push(['progress-photos', `${ana.id}/many/${i}.jpg`]);
  await Promise.all(files.map((f) => upload(...f)));
  const bens = `${ben.id}/${randomUUID()}/front.jpg`;
  await upload('progress-photos', bens);
  const pairPaths = [`${pro.id}/${randomUUID()}.jpg`, `${pro.id}/${randomUUID()}.jpg`];
  for (const p of pairPaths) await upload('before-after', p);
  sql(`insert into public.before_after_requests (provider_id, client_id, before_path, after_path, status) values ('${pro.id}', '${ana.id}', '${pairPaths[0]}', '${pairPaths[1]}', 'approved')`);

  const r = await fn('delete-account', { token: ana.token, body: { confirm: 'DELETE MY ACCOUNT' } });
  assert.equal(r.status, 200, await r.text());

  const left = [];
  for (const [b, n] of [...files, ...pairPaths.map((p) => ['before-after', p])]) if (await exists(b, n)) left.push(n);
  assert.deepEqual(left, [], 'no file is left');
  assert.ok(await exists('progress-photos', bens), 'another client\'s photo is untouched');
  assert.equal((await api('/auth/v1/token?grant_type=password', { token: anon, body: { email: ana.email, password: ana.password } })).status, 400, 'cannot sign in');
  assert.equal((await fn('delete-account', { token: ana.token, body: { confirm: 'DELETE MY ACCOUNT' } })).status, 401, 'the old session is refused');
  assert.equal(sql(`select status from public.appointments where id = '${upcoming}'`), 'cancelled');
  assert.equal(sql(`select client_name || coalesce(client_id::text, '') from public.appointments where id = '${past}'`), 'Deleted client');
  assert.equal(sql(`select count(*) from public.notification_outbox where user_id = '${pro.id}' and title = 'Appointment cancelled' and data ->> 'id' = '${upcoming}' and sent_at is null`), '1');
  assert.equal(sql('select files_removed || coalesce(user_id::text, \'\') from public.account_deletions'), '125', 'logged without saying who');
  // Nothing anywhere in the public schema still holds the id.
  const tables = sql(`select string_agg(format('select %L where exists (select 1 from public.%I t where to_jsonb(t)::text like %L)', tablename, tablename, '%${ana.id}%'), ' union all ') from pg_tables where schemaname = 'public'`);
  assert.equal(sql(tables), '', 'no table still mentions the account');
});

test('a provider deletes their account: files, business and visits are gone, and the client is told', async () => {
  visit(ben, 6);
  const files = [['licenses', `${pro.id}/1.jpg`], ['portfolio', `${pro.id}/${randomUUID()}.jpg`]];
  for (const f of files) await upload(...f);
  const open = `${url}/storage/v1/object/public/portfolio/${files[1][1]}`;
  assert.equal((await fetch(open)).status, 200, 'a portfolio photo is public before');
  assert.equal((await fn('delete-account', { token: pro.token, body: { confirm: 'DELETE MY ACCOUNT' } })).status, 200);
  assert.notEqual((await fetch(open)).status, 200, 'and not after');
  assert.ok(!(await exists(...files[0])), 'the license photo is gone');
  assert.equal(sql(`select body from public.notification_outbox where user_id = '${ben.id}' and title = 'Appointment cancelled'`).startsWith('Studio Pro cancelled your visit, '), true);
  assert.deepEqual(await (await job('cleanup-files')).json(), { removed: 0, done: true }, 'nothing was left for the clean-up');
});

test('a staff account is refused', async () => {
  const staff = await person('staff');
  sql(`insert into public.user_roles (user_id, role) values ('${staff.id}', 'support')`);
  assert.equal((await fn('delete-account', { token: staff.token, body: { confirm: 'DELETE MY ACCOUNT' } })).status, 409);
  assert.equal(sql(`select count(*) from auth.users where id = '${staff.id}'`), '1');
});
