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

  // Remove private photo files first (rows cascade with the user; files do not).
  const { data: photos } = await admin.from('progress_photos').select('storage_path').eq('client_id', uid);
  const paths = (photos ?? []).map((p) => p.storage_path as string);
  for (let i = 0; i < paths.length; i += 100) {
    const { error: rmErr } = await admin.storage.from('progress-photos').remove(paths.slice(i, i + 100));
    if (rmErr) return json({ error: 'could not delete photos' }, 500);
  }

  const { error } = await admin.auth.admin.deleteUser(uid);
  if (error) return json({ error: 'could not delete account' }, 500);
  return json({ ok: true }, 200);
});

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}
