// Supabase Edge Function: gives the GitHub build of THIS repository a one-time upload link for the APK.
// No stored secret: the caller must present GitHub Actions' signed OIDC token, and the token must say it
// comes from the android-apk.yml workflow of netanelbadash07-create/super-agent on the main branch.
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5';
import { createClient } from 'npm:@supabase/supabase-js@2';

const REPO = 'netanelbadash07-create/super-agent';
const AUDIENCE = 'super-agent-apk-upload';
const VERSION_RE = /^(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/;
const jwks = createRemoteJWKSet(new URL('https://token.actions.githubusercontent.com/.well-known/jwks'));
const supa = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  const auth = req.headers.get('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return new Response('missing token', { status: 401 });
  let claims: Record<string, unknown>;
  try {
    ({ payload: claims } = await jwtVerify(token, jwks, { issuer: 'https://token.actions.githubusercontent.com', audience: AUDIENCE }));
  } catch {
    return new Response('invalid token', { status: 403 });
  }
  const wf = String(claims.job_workflow_ref ?? claims.workflow_ref ?? '');
  if (claims.repository !== REPO || claims.ref !== 'refs/heads/main' || !wf.startsWith(`${REPO}/.github/workflows/android-apk.yml@`)) {
    return new Response('not allowed', { status: 403 });
  }
  const version = new URL(req.url).searchParams.get('version') ?? '';
  if (!VERSION_RE.test(version)) return new Response('bad version', { status: 400 });
  const out: Record<string, string> = {};
  for (const path of [`SUPER-AGENT-${version}.apk`, 'SUPER-AGENT.apk']) {
    const { data, error } = await supa.storage.from('downloads').createSignedUploadUrl(path, { upsert: true });
    if (error || !data) return Response.json({ error: error?.message ?? 'no url' }, { status: 500 });
    out[path] = data.signedUrl;
  }
  return Response.json({ ok: true, urls: out, public_base: `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/downloads/` }, {
    headers: { 'cache-control': 'no-store' },
  });
});
