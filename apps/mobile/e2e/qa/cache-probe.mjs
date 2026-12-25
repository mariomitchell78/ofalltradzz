// Temporary: how the hosted storage cache treats different upload settings.
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
const creds = JSON.parse(readFileSync(process.env.QA_CREDENTIALS_FILE, 'utf8'));
const c = createClient(creds.url, creds.publicKey, { auth: { persistSession: false } });
await c.auth.signInWithPassword(creds.client1);
const { data: { session } } = await c.auth.getSession();
const uid = session.user.id, photo = readFileSync('e2e/fixtures/photo.jpg');
const show = async (u, h = {}) => { const r = await fetch(u, { headers: h }); await r.arrayBuffer(); return `${r.status} cf=${r.headers.get('cf-cache-status')} age=${r.headers.get('age')} cc="${r.headers.get('cache-control')}"`; };
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const f = c.storage.from('progress-photos');
const put = async (cc) => {
  const path = `${uid}/${randomUUID()}/front.jpg`;
  const r = await fetch(`${creds.url}/storage/v1/object/progress-photos/${path}`, { method: 'POST', body: photo, headers: { apikey: creds.publicKey, Authorization: `Bearer ${session.access_token}`, 'content-type': 'image/jpeg', ...(cc === null ? {} : { 'cache-control': cc }) } });
  if (!r.ok) console.log('upload', r.status, await r.text());
  return path;
};
await Promise.all(['max-age=3600', 'max-age=0', 'max-age=0, no-store', 'no-store', 'private, no-store', 'private, max-age=0', 'no-cache', 'max-age=1', 's-maxage=0, max-age=0'].map(async (cc) => {
  const path = await put(cc), out = [];
  const link = (await f.createSignedUrl(path, 3600)).data.signedUrl, brief = (await f.createSignedUrl(path, 6)).data.signedUrl;
  for (let i = 0; i < 3; i++) out.push(await show(link));
  await show(brief); await show(brief); await wait(9);
  out.push(`expired link: ${await show(brief)}`);
  const auth = `${creds.url}/storage/v1/object/authenticated/progress-photos/${path}`, h = { apikey: creds.publicKey, Authorization: `Bearer ${session.access_token}` };
  await show(auth, h); out.push(`with sign-in: ${await show(auth, h)}`);
  await f.remove([path]);
  for (const s of [0, 5, 25]) { await wait(s); out.push(`after removal +${s}s: ${await show(link)}`); }
  out.push(`with sign-in after removal: ${await show(auth, h)}`);
  console.log(`\n## ${cc}\n${out.join('\n')}`);
}));
