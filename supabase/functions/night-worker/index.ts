// Supabase Edge Function: SUPER AGENT night worker. Called by pg_cron (see migrations).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { workRound, morningRound, geminiAi } from './logic.ts';

const supa = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const rpc = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await supa.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
};

Deno.serve(async (req) => {
  const token = req.headers.get('x-worker-token') ?? '';
  if (!token || !(await rpc('sa_worker_check_token', { p_token: token }))) return new Response('forbidden', { status: 403 });
  const task = new URL(req.url).searchParams.get('task') ?? 'work';
  const deps = { rpc: rpc as any, ai: geminiAi(fetch), now: () => Date.now(), worker: `w-${crypto.randomUUID().slice(0, 8)}`, budgetMs: 100_000 };
  try {
    if (task === 'morning') {
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
      const n = await morningRound(deps, today);
      return Response.json({ ok: true, reports: n });
    }
    const r = await workRound(deps);
    return Response.json({ ok: true, ...r });
  } catch (e) {
    return Response.json({ ok: false, error: String((e as Error)?.message ?? e) }, { status: 500 });
  }
});
