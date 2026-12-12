// delete-account: deletes the calling user's account and everything that cascades from it.
// Runs only on Supabase Edge Functions; the secret key never reaches a client.
// The caller must send their own access token; we look the user up with it, then delete
// that user (and only that user) with the admin API. Storage objects are removed first.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'not authenticated' }, 401);

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who.user) return json({ error: 'not authenticated' }, 401);
  const uid = who.user.id;

  // Require an explicit confirmation phrase so a stolen token cannot delete by accident.
  const body = await req.json().catch(() => ({}));
  if (body?.confirm !== 'DELETE MY ACCOUNT') return json({ error: 'confirmation required' }, 400);

  // Private media lives under <uid>/ in these buckets (journey photos arrive in slice 4).
  for (const bucket of ['progress-photos']) {
    const { data: files } = await admin.storage.from(bucket).list(uid, { limit: 1000 });
    if (files?.length) await admin.storage.from(bucket).remove(files.map((f) => `${uid}/${f.name}`));
  }

  const { error } = await admin.auth.admin.deleteUser(uid);
  if (error) return json({ error: 'could not delete account' }, 500);
  return json({ ok: true }, 200);
});

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}
