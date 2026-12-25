/**
 * Synthetic accounts on the hosted TEST project. Never point it at production.
 *
 *   node accounts.mjs qa            the five standing QA accounts (qa-accounts.yml, by hand).
 *                                   Gives them new passwords. Data they already have is kept.
 *   node accounts.mjs admin-seed    fresh disposable reports, feedback, reviews and license requests for
 *                                   testing the staff dashboard (supabase/qa/admin_seed.sql)
 *   node accounts.mjs disposable    two clients and two providers (qa-disposable-*) for testing account
 *                                   deletion by hand. Makes the missing ones again; new passwords.
 *   node accounts.mjs e2e           throwaway accounts for one automated run (live-e2e.yml)
 *   node accounts.mjs e2e-cleanup   deletes that run's throwaway accounts and everything in them
 *
 * Passwords and the admin's authenticator secret are random on every run. This repo and
 * its logs are public, so the standing accounts' passwords are only ever printed encrypted
 * to credentials-public-key.txt; whoever holds the matching private key can read them.
 *
 * Everything the app lets a person do for themselves (roles, profile, services, hours,
 * record) is done signed in as that account, so the normal database rules apply. Only
 * creating accounts, deleting throwaway ones and granting the staff role run as SQL,
 * through the Supabase CLI and the access token the migrations workflow uses. No secret
 * API key is needed.
 */
import { constants, createCipheriv, createHmac, publicEncrypt, randomBytes, randomInt } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const TEST_PROJECT = 'krrspwqgaodqeewmivgr';
const { SUPABASE_ACCESS_TOKEN, PROJECT_REF, QA_CREDENTIALS_FILE, E2E_RUN_ID } = process.env;
const mode = process.argv[2];
if (!['qa', 'disposable', 'admin-seed', 'e2e', 'e2e-cleanup'].includes(mode)) throw new Error('usage: accounts.mjs qa|disposable|admin-seed|e2e|e2e-cleanup');
const isE2e = mode.startsWith('e2e');
if (isE2e && !/^[0-9]{1,20}$/.test(E2E_RUN_ID ?? '')) throw new Error('E2E_RUN_ID must be a number');
if (PROJECT_REF !== TEST_PROJECT) throw new Error('QA accounts belong on the test project only.');
if (!SUPABASE_ACCESS_TOKEN || !QA_CREDENTIALS_FILE) throw new Error('SUPABASE_ACCESS_TOKEN and QA_CREDENTIALS_FILE are required.');

const mask = (s) => console.log(`::add-mask::${s}`);
const ok = (r, what) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};

const q = (v) => `'${v.replace(/'/g, "''")}'`;
function runSql(sql) {
  const file = `${QA_CREDENTIALS_FILE}.sql`;
  writeFileSync(file, sql, { mode: 0o600 });
  try {
    execFileSync('supabase', ['db', 'query', `--remote=${PROJECT_REF}`, '--yes', '--agent', 'no', '--file', file], { stdio: ['ignore', 'inherit', 'inherit'] });
  } finally {
    rmSync(file, { force: true });
  }
}

if (mode === 'admin-seed') {
  runSql(readFileSync(new URL('../../../../supabase/qa/admin_seed.sql', import.meta.url), 'utf8'));
  console.log('ok   fresh data for testing the staff dashboard');
  process.exit(0);
}

if (mode === 'e2e-cleanup') {
  // This run's accounts, and any that an interrupted run left behind.
  // One at a time: deleting both sides of a booking in one statement breaks its foreign keys.
  runSql(`do $e2e$
declare r record;
begin
  for r in select id from auth.users where email like 'e2e-%@ofalltradzz.invalid'
    and (email like 'e2e-${E2E_RUN_ID}-%' or created_at < now() - interval '3 hours') order by email desc
  loop
    -- These rows would outlive the account, with the name removed.
    delete from public.feedback where user_id = r.id;
    delete from public.reports where reporter_id = r.id or reported_id = r.id;
    delete from public.client_errors where user_id = r.id;
    delete from auth.users where id = r.id;
  end loop;
end $e2e$;`);
  console.log('ok   throwaway accounts deleted');
  process.exit(0);
}

const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_REF}/api-keys`, { headers: { Authorization: `Bearer ${SUPABASE_ACCESS_TOKEN}` } });
if (!res.ok) throw new Error(`api-keys returned ${res.status}`);
const keys = await res.json();
const publicKey = (keys.find((k) => k.type === 'publishable') ?? keys.find((k) => k.name === 'anon'))?.api_key;
if (!publicKey) throw new Error('No publishable key found');
mask(publicKey);

const url = `https://${PROJECT_REF}.supabase.co`;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

// No look-alike characters, so a person or a browser agent can type it.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newPassword = () => Array.from({ length: 20 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

const disposable = mode === 'disposable';
const prefix = isE2e ? `e2e-${E2E_RUN_ID}` : disposable ? 'qa-disposable' : 'qa';
const tag = isE2e ? `E2E ${E2E_RUN_ID}` : disposable ? 'QA Disposable' : 'QA'; // the run number keeps parallel runs apart in Discover
const ACCOUNTS = [
  { key: 'client1', email: `${prefix}-client-1@ofalltradzz.invalid`, name: `Avery Client (${tag})`, role: 'client' },
  { key: 'client2', email: `${prefix}-client-2@ofalltradzz.invalid`, name: `Jordan Client (${tag})`, role: 'client' },
  { key: 'provider1', email: `${prefix}-provider-1@ofalltradzz.invalid`, name: `Morgan Provider (${tag})`, role: 'provider' },
  { key: 'provider2', email: `${prefix}-provider-2@ofalltradzz.invalid`, name: `Riley Provider (${tag})`, role: 'provider' },
  { key: 'admin', email: `${prefix}-admin@ofalltradzz.invalid`, name: `${tag} Admin`, role: 'support' },
].filter((a) => !disposable || a.role !== 'support');

const out = {};
for (const a of ACCOUNTS) {
  a.password = newPassword();
  mask(a.password);
}

// Creates each account, or only changes its password when it already exists. The admin's old
// authenticator is removed so a new one can be set up below. All five or none.
runSql(`do $qa$
declare r record; v_id uuid;
begin
  for r in select * from (values
    ${ACCOUNTS.map((a) => `(${q(a.email)}, ${q(a.password)}, ${q(a.name)}, ${q(a.role)})`).join(',\n    ')}
  ) as t(email, password, name, role)
  loop
    select id into v_id from auth.users where email = r.email;
    if v_id is null then
      v_id := gen_random_uuid();
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', r.email, extensions.crypt(r.password, extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}', jsonb_build_object('display_name', r.name), now(), now(), '', '', '', '');
      insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), v_id, v_id::text, 'email', jsonb_build_object('sub', v_id, 'email', r.email, 'email_verified', true), now(), now(), now());
    else
      update auth.users set encrypted_password = extensions.crypt(r.password, extensions.gen_salt('bf')), updated_at = now() where id = v_id;
      delete from auth.sessions where user_id = v_id;
    end if;
    -- Marks the account as synthetic, which also limits its staff role to synthetic accounts.
    if to_regclass('public.qa_accounts') is not null then
      execute 'insert into public.qa_accounts (user_id) values ($1) on conflict do nothing' using v_id;
    end if;
    if r.role = 'support' then
      delete from auth.mfa_factors where user_id = v_id;
      insert into public.user_roles (user_id, role) values (v_id, 'support') on conflict do nothing;
    end if;
  end loop;
end $qa$;
`);

for (const { key, email, password } of ACCOUNTS) {
  const client = createClient(url, publicKey, opts);
  const { user } = ok(await client.auth.signInWithPassword({ email, password }), `sign in ${key}`);
  out[key] = { email, password, id: user.id, client };
  console.log(`ok   ${key} signs in`);
}

// ---------- clients ----------
const RECORDS = {
  client1: {
    hair: { texture: '4C', porosity: 'High', density: 'High', length_in: 8, scalp: 'Dry' },
    locs_braids: { style: 'Locs', method: 'Interlocking', started: '2025-03', interval_weeks: 6 },
    sensitivities: { allergies: ['Fragrance'], tender_areas: 'Front hairline (synthetic QA data)' },
  },
  client2: {
    hair: { texture: '3B', porosity: 'Normal', density: 'Medium', length_in: 14, scalp: 'Balanced' },
    color: { current: 'Copper (synthetic QA data)', developer: '20 vol' },
  },
};
for (const [key, sections] of Object.entries(RECORDS)) {
  const { client, id } = out[key];
  ok(await client.rpc('select_role', { p_role: 'client' }), `${key} role`);
  if (ok(await client.from('record_entries').select('id').eq('client_id', id).limit(1), `${key} record`).length) continue; // keep what testers entered
  for (const [section, data] of Object.entries(sections)) ok(await client.rpc('save_record_entry', { p_section: section, p_data: data }), `${key} ${section}`);
}

// ---------- providers ----------
const PROVIDERS = {
  provider1: {
    profile: { business_name: `${tag} Loc Studio`, bio: 'Synthetic provider for QA. Not a real business.', city: 'Las Vegas', region: 'NV', specialties: ['locs_braids', 'hair'], handle: `${prefix}-loc-studio`, instant_book: false },
    services: [{ name: `${tag} Retwist`, category: 'locs_braids', duration_minutes: 60, price_cents: 9500 }, { name: `${tag} Silk press`, category: 'hair', duration_minutes: 90, price_cents: 8500 }],
  },
  provider2: {
    profile: { business_name: `${tag} Color Bar`, bio: 'Synthetic provider for QA. Not a real business. Books instantly.', city: 'Las Vegas', region: 'NV', specialties: ['color', 'hair'], handle: `${prefix}-color-bar`, instant_book: true },
    services: [{ name: `${tag} Gloss`, category: 'color', duration_minutes: 60, price_cents: 8000 }, { name: `${tag} Haircut`, category: 'hair', duration_minutes: 45, price_cents: 5500 }],
  },
};
for (const [key, p] of Object.entries(PROVIDERS)) {
  const { client, id } = out[key];
  ok(await client.rpc('select_role', { p_role: 'provider' }), `${key} role`);
  if (ok(await client.from('services').select('id').eq('provider_id', id).limit(1), `${key} services`).length) continue; // keep what testers entered
  ok(await client.from('services').insert(p.services.map((x, sort) => ({ ...x, sort, provider_id: id }))), `${key} add services`);
  ok(await client.rpc('set_weekly_hours', { p_rules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '09:00', end: '18:00' })) }), `${key} hours`);
  ok(await client.from('provider_profiles').update({ ...p.profile, timezone: 'America/Los_Angeles', is_public: true }).eq('user_id', id), `${key} profile`);
}

// ---------- restricted admin: support role, second factor required ----------
if (out.admin) {
  const { client, id } = out.admin;
  const roles = ok(await client.from('user_roles').select('role').eq('user_id', id), 'read admin roles').map((r) => r.role);
  if (roles.join() !== 'support') throw new Error(`QA admin should hold only support, has: ${roles.join()}`);

  const before = await client.rpc('admin_list_feedback', { p_status: null });
  if (!before.error) throw new Error('QA admin reached staff data without a second factor');

  const factor = ok(await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'QA authenticator' }), 'enroll');
  mask(factor.totp.secret);
  ok(await client.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(factor.totp.secret) }), 'verify code');
  out.admin.totpSecret = factor.totp.secret;

  ok(await client.rpc('admin_list_feedback', { p_status: null }), 'support can read feedback');
  for (const [fn, args] of [
    ['admin_suspend_user', { p_user: out.client1.id, p_reason: 'QA permission check' }],
    ['admin_set_setting', { p_key: 'testing.enabled', p_value: true, p_reason: 'QA permission check' }],
    ['admin_set_verified', { p_provider: out.provider1.id, p_verified: true, p_reason: 'QA permission check' }],
  ]) {
    const r = await client.rpc(fn, args);
    if (r.error?.code !== '42501') throw new Error(`${fn} should be refused for the QA admin, got ${r.error?.code ?? 'success'}`);
  }
  console.log('ok   admin is support only: second factor required; suspend, settings and verify refused');
}

// ---------- isolation between accounts ----------
const leaked = ok(await out.client2.client.from('record_entries').select('id').eq('client_id', out.client1.id), 'isolation read');
if (leaked.length) throw new Error("client 2 can read client 1's record");
console.log("ok   client 2 cannot read client 1's record");

const creds = Object.fromEntries(Object.entries(out).map(([k, { client, id, ...rest }]) => [k, rest]));
writeFileSync(QA_CREDENTIALS_FILE, JSON.stringify({ ...creds, prefix, tag, url, publicKey }), { mode: 0o600 });

if (!isE2e) {
  const aes = randomBytes(32), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', aes, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(creds)), cipher.final()]);
  const wrapped = publicEncrypt({ key: process.env.CREDENTIALS_PUBLIC_KEY || readFileSync(new URL('./credentials-public-key.txt', import.meta.url)), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, aes);
  console.log(`QA_CREDENTIALS_ENCRYPTED ${[wrapped, iv, cipher.getAuthTag(), body].map((b) => b.toString('base64url')).join('.')}`);
}

function totp(secret) {
  const bits = [...secret.replace(/=+$/, '').toUpperCase()].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac('sha1', key).update(counter).digest();
  const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
