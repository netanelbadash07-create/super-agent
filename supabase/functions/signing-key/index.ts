// Supabase Edge Function: gives the GitHub build of THIS repository the app's permanent signing key, kept in Supabase Vault.
// No stored secret on GitHub: the caller must present GitHub Actions' signed OIDC token, and the token must say it
// comes from the android-apk.yml workflow of netanelbadash07-create/super-agent on the main branch.
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5';
import { createClient } from 'npm:@supabase/supabase-js@2';

const REPO = 'netanelbadash07-create/super-agent';
const AUDIENCE = 'super-agent-signing-key';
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
  const { data, error } = await supa.rpc('sa_worker_signing_key');
  if (error || !data?.keystore_b64 || !data?.password) return Response.json({ error: error?.message ?? 'no key' }, { status: 500 });
  return Response.json({ keystore_b64: data.keystore_b64, password: data.password }, { headers: { 'cache-control': 'no-store' } });
});
