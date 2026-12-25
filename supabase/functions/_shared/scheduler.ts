// Functions the scheduler calls (notify, cleanup-files). The caller proves itself with a secret
// that lives in the database (private.job_settings), checked by notify_secret_ok().
import { createClient } from 'npm:@supabase/supabase-js@2';

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export const adminClient = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

/** Runs `work` for the scheduler only. Errors go to the function's log, not to the caller. */
export function scheduled(name: string, work: (admin: ReturnType<typeof adminClient>, req: Request) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
    const secret = req.headers.get('x-notify-secret');
    if (!secret) return json({ error: 'forbidden' }, 403);
    const admin = adminClient();
    const { data: allowed } = await admin.rpc('notify_secret_ok', { p_secret: secret });
    if (allowed !== true) return json({ error: 'forbidden' }, 403);
    try {
      return json(await work(admin, req));
    } catch (e) {
      console.error(`${name}:`, e instanceof Error ? e.message : 'failed');
      return json({ error: `${name} failed` }, 500);
    }
  });
}
