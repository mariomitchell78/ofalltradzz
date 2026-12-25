// delete-account: deletes the calling user's account and everything that belongs to it.
// Runs only on Supabase Edge Functions; the secret key never reaches a client.
// The caller must send their own access token; we look the user up with it, then delete that user
// (and only that user). Every step can run again, so a person whose deletion stopped half way can
// press the button again:
//   1. prepare_account_deletion: cancel upcoming visits, tell the other side, remove names and notes
//   2. remove every file, until storage lists none
//   3. delete the sign-in account, which deletes the rest of the data with it
//   4. finish_account_deletion: note that it finished, without saying who
import { createClient } from 'npm:@supabase/supabase-js@2';
import { eraseFiles } from '../_shared/files.ts';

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

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who.user) return json({ error: 'not authenticated' }, 401);
  const uid = who.user.id;

  // Require an explicit confirmation phrase so a stolen token cannot delete by accident.
  const body = await req.json().catch(() => ({}));
  if (body?.confirm !== 'DELETE MY ACCOUNT') return json({ error: 'confirmation required' }, 400);

  const prepared = await admin.rpc('prepare_account_deletion', { p_user: uid });
  if (prepared.error?.message.includes('staff_account')) return json({ error: 'staff_account' }, 409);
  if (prepared.error) return failed('prepare', prepared.error.message);

  let files;
  try {
    files = await eraseFiles(admin, 'account_files', { p_user: uid, p_limit: 500 });
  } catch (e) {
    return failed('files', e instanceof Error ? e.message : 'unknown');
  }
  if (!files.done) return failed('files', 'more files than one run can remove');

  const { error } = await admin.auth.admin.deleteUser(uid);
  if (error) return failed('user', error.message);

  // The account is gone now, whatever happens here. The hourly clean-up catches a photo that was
  // still being sent, and Launch checks shows a deletion that is not marked finished.
  const finished = await admin.rpc('finish_account_deletion', { p_user: uid, p_files: files.removed });
  if (finished.error) console.error('delete-account finish:', finished.error.message);
  return json({ ok: true }, 200);
});

/** The log says which step, never who. The person only learns that it did not finish. */
function failed(step: string, message: string) {
  console.error(`delete-account ${step}:`, message);
  return json({ error: 'could not delete account' }, 500);
}

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}
