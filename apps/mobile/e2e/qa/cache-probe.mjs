// Temporary: how reliably a 1-second cache time works on the hosted storage.
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
const creds = JSON.parse(readFileSync(process.env.QA_CREDENTIALS_FILE, 'utf8'));
const c = createClient(creds.url, creds.publicKey, { auth: { persistSession: false } });
await c.auth.signInWithPassword(creds.client1);
const uid = (await c.auth.getUser()).data.user.id, photo = readFileSync('e2e/fixtures/photo.jpg');
const f = c.storage.from('progress-photos');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (u) => { const r = await fetch(u); await r.arrayBuffer(); return { ok: r.status === 200, s: `${r.status}/${r.headers.get('cf-cache-status')}/${r.headers.get('age') ?? '-'}/${(r.headers.get('cf-ray') ?? '').split('-')[1]}` }; };
const one = async (cc, i) => {
  const path = `${uid}/${randomUUID()}/front.jpg`;
  const up = await f.upload(path, photo, { contentType: 'image/jpeg', cacheControl: cc });
  if (up.error) throw up.error;
  const url = (await f.createSignedUrl(path, 3600)).data.signedUrl, log = [];
  for (const gap of [0, 200, 2500, 2500, 100, 5000]) { await wait(gap); log.push((await get(url)).s); }
  const stored = (await f.list(path.split('/').slice(0, 2).join('/'))).data[0].metadata.cacheControl;
  await f.remove([path]);
  const t = Date.now(); let last = null, lastS = '';
  for (const gap of [0, 500, 1000, 1500, 2000, 5000, 10000, 15000]) { await wait(gap); const r = await get(url); log.push(`+${((Date.now() - t) / 1000).toFixed(1)}s ${r.s}`); if (r.ok) { last = (Date.now() - t) / 1000; lastS = r.s; } }
  console.log(`${cc} #${i} stored="${stored}" ${log.join(' | ')}`);
  return last;
};
for (const cc of ['1', '2']) {
  const out = await Promise.all(Array.from({ length: 15 }, async (_, i) => { await wait(i * 150); return one(cc, i); }));
  console.log(`## cacheControl ${cc}: still opened after removal in ${out.filter((x) => x !== null).length} of ${out.length}; last seen at ${Math.max(0, ...out.map((x) => x ?? 0))} s`);
}
