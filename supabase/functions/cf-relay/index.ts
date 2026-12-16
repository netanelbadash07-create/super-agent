// Supabase Edge Function: a relay for Cloudflare Workers AI ONLY, for the SUPER AGENT website.
// Cloudflare's API refuses calls made from a web page (no CORS), so the website sends them here and this passes them on.
// It reaches nothing but api.cloudflare.com/client/v4/accounts/<id>/ai/..., stores nothing and logs no key.
const SITE = 'https://netanelbadash07-create.github.io';
const ACCOUNT = /^[0-9a-f]{32}$/;
const MODEL = /^@cf\/[a-z0-9-]+\/[a-z0-9._-]+$/i;
const TOKEN = /^[A-Za-z0-9_-]{20,200}$/;

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? '';
  const allowed = origin === SITE || /^http:\/\/localhost(:\d+)?$/.test(origin);
  const cors: Record<string, string> = { 'Access-Control-Allow-Origin': allowed ? origin : SITE, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, x-cf-token', 'Access-Control-Max-Age': '600', Vary: 'Origin' };
  const fail = (status: number, message: string) => new Response(JSON.stringify({ success: false, errors: [{ message }] }), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers: cors });
  if (!allowed) return fail(403, 'origin not allowed');
  if (req.method !== 'POST') return fail(405, 'POST only');
  const u = new URL(req.url);
  const account = u.searchParams.get('account') ?? '';
  const op = u.searchParams.get('op') ?? '';
  const token = req.headers.get('x-cf-token') ?? '';
  if (!ACCOUNT.test(account)) return fail(400, 'bad account id');
  if (!TOKEN.test(token)) return fail(400, 'bad token');
  let target: string;
  if (op === 'chat') target = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`;
  else if (op === 'run') {
    const model = u.searchParams.get('model') ?? '';
    if (!MODEL.test(model)) return fail(400, 'bad model');
    target = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`;
  } else return fail(400, 'unknown op');
  const body = await req.text();
  if (body.length > 1_000_000) return fail(413, 'too large');
  let r: Response;
  try {
    r = await fetch(target, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body });
  } catch {
    return fail(502, 'cloudflare unreachable');
  }
  return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': r.headers.get('content-type') ?? 'application/json' } });
});
