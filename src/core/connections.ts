import { hebrewError } from './hebrewError';
// Direct connections that work with a personal token she creates herself (free, no app registration).
import type { Db } from '../db/types';
import * as repo from '../db/repo';

export type ServiceId = 'github' | 'notion';
export interface ServiceInfo { id: ServiceId; name: string; how: string; url: string; placeholder: string }
export const SERVICES: ServiceInfo[] = [
  { id: 'github', name: 'GitHub', placeholder: 'github_pat_… או ghp_…', url: 'https://github.com/settings/personal-access-tokens/new',
    how: 'ב־GitHub: Settings › Developer settings › Fine-grained tokens › Generate. בוחרים את המאגרים והרשאת קריאה (ואם רוצים גם יצירת Issues). חינמי.' },
  { id: 'notion', name: 'Notion', placeholder: 'ntn_… או secret_…', url: 'https://www.notion.so/profile/integrations',
    how: 'ב־Notion: Settings › Connections › Develop or manage integrations › New integration (Internal). מעתיקים את ה־token, ואז בכל עמוד שרוצים לשתף: ··· › Connections › מוסיפים את האינטגרציה. חינמי.' },
];

type F = typeof fetch;
export interface TokenStore { get(id: ServiceId): Promise<string | null>; set(id: ServiceId, v: string): Promise<void> }

async function call(fetchImpl: F, url: string, init: RequestInit): Promise<any> {
  let r: Response;
  try {
    r = await fetchImpl(url, init);
  } catch {
    const e: any = new Error('אין חיבור לרשת או שהשירות חסום כרגע. בדקי אינטרנט ונסי שוב.');
    e.status = 0;
    throw e;
  }
  const text = await r.text().catch(() => '');
  let body: any = null; try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!r.ok) {
    const msg = typeof body === 'object' && body ? (body.message ?? JSON.stringify(body).slice(0, 200)) : String(text).slice(0, 200);
    const e: any = new Error(
      r.status === 401 ? 'ה־token לא תקין או שפג תוקפו.'
      : r.status === 403 ? `אין הרשאה: ${msg || 'גישה נדחתה'}`
      : r.status === 404 ? 'לא נמצא, או שלא נתת לאינטגרציה גישה לעמוד הזה.'
      : r.status === 429 ? 'הגעת למגבלת הבקשות של השירות. אפשר לנסות שוב בעוד כמה דקות.'
      : `שגיאה ${r.status}: ${msg || 'תקלה בשירות'}`
    );
    e.status = r.status; throw e;
  }
  return body;
}
const gh = (token: string) => ({ Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
const nt = (token: string) => ({ Authorization: `Bearer ${token}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' });

/** Check a token against the service and record the result. Returns the account name. */
export async function testConnection(db: Db, store: TokenStore, id: ServiceId, fetchImpl: F = fetch): Promise<string> {
  const token = await store.get(id);
  if (!token) { await repo.setConnection(db, id, 'disconnected'); throw new Error('אין token שמור.'); }
  try {
    let account = '';
    if (id === 'github') account = (await call(fetchImpl, 'https://api.github.com/user', { headers: gh(token) })).login;
    else { const me = await call(fetchImpl, 'https://api.notion.com/v1/users/me', { headers: nt(token) }); account = me.bot?.workspace_name ?? me.name ?? 'Notion'; }
    await repo.setConnection(db, id, 'connected', account);
    return account;
  } catch (e: any) { await repo.setConnection(db, id, 'error', '', hebrewError(e)); throw e; }
}

export async function disconnect(db: Db, store: TokenStore, id: ServiceId) { await store.set(id, ''); await repo.setConnection(db, id, 'disconnected'); }

export interface UsageCtx { db?: Db; refId?: string }
async function tracked<T>(connector: ServiceId, action: string, ctx: UsageCtx | undefined, fn: () => Promise<{ value: T; detail?: string; refId?: string }>): Promise<T> {
  const t0 = Date.now();
  try {
    const { value, detail, refId } = await fn();
    const finalRef = [ctx?.refId, refId].filter(Boolean).join(' · ');
    if (ctx?.db) await repo.recordConnectorUsage(ctx.db, { connector, action, ok: true, latencyMs: Date.now() - t0, refId: finalRef, detail }).catch(() => {});
    return value;
  } catch (e: any) {
    if (ctx?.db) await repo.recordConnectorUsage(ctx.db, { connector, action, ok: false, latencyMs: Date.now() - t0, refId: ctx.refId, detail: String(e?.message ?? e) }).catch(() => {});
    throw e;
  }
}

export async function githubRepos(store: TokenStore, fetchImpl: F = fetch, ctx?: UsageCtx) {
  const t = await need(store, 'github');
  return tracked('github', 'github_repos', ctx, async () => {
    const list = await call(fetchImpl, 'https://api.github.com/user/repos?per_page=30&sort=updated', { headers: gh(t) });
    const out = (list as any[]).map((r) => ({ name: r.full_name, private: r.private, open_issues: r.open_issues_count, updated: r.updated_at, url: r.html_url }));
    return { value: out, detail: `${out.length} מאגרים` };
  });
}
export async function githubIssues(store: TokenStore, repoName: string, fetchImpl: F = fetch, ctx?: UsageCtx) {
  const t = await need(store, 'github');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repoName)) throw new Error('שם מאגר לא תקין (owner/name).');
  return tracked('github', 'github_issues', ctx, async () => {
    const list = await call(fetchImpl, `https://api.github.com/repos/${repoName}/issues?state=open&per_page=30`, { headers: gh(t) });
    const out = (list as any[]).filter((i) => !i.pull_request).map((i) => ({ number: i.number, title: i.title, url: i.html_url, updated: i.updated_at }));
    return { value: out, detail: `${repoName} (${out.length})` };
  });
}
export async function githubCreateIssue(store: TokenStore, repoName: string, title: string, body: string, fetchImpl: F = fetch, ctx?: UsageCtx) {
  const t = await need(store, 'github');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repoName)) throw new Error('שם מאגר לא תקין (owner/name).');
  return tracked('github', 'github_create_issue', ctx, async () => {
    const r = await call(fetchImpl, `https://api.github.com/repos/${repoName}/issues`, { method: 'POST', headers: { ...gh(t), 'Content-Type': 'application/json' }, body: JSON.stringify({ title, body }) });
    return { value: { number: r.number as number, url: r.html_url as string }, detail: `${repoName}#${r.number}`, refId: `issue:${repoName}#${r.number}` };
  });
}
export async function notionSearch(store: TokenStore, query: string, fetchImpl: F = fetch, ctx?: UsageCtx) {
  const t = await need(store, 'notion');
  return tracked('notion', 'notion_search', ctx, async () => {
    const r = await call(fetchImpl, 'https://api.notion.com/v1/search', { method: 'POST', headers: nt(t), body: JSON.stringify({ query, page_size: 20 }) });
    const out = (r.results as any[]).map((p) => ({ id: p.id, type: p.object, title: notionTitle(p), url: p.url }));
    return { value: out, detail: `חיפוש: ${query} (${out.length})` };
  });
}
export async function notionCreatePage(store: TokenStore, parentPageId: string, title: string, text: string, fetchImpl: F = fetch, ctx?: UsageCtx) {
  const t = await need(store, 'notion');
  const children = text.split(/\n{2,}/).filter(Boolean).slice(0, 90).map((p) => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: p.slice(0, 1900) } }] } }));
  return tracked('notion', 'notion_create_page', ctx, async () => {
    const r = await call(fetchImpl, 'https://api.notion.com/v1/pages', { method: 'POST', headers: nt(t), body: JSON.stringify({ parent: { page_id: parentPageId }, properties: { title: { title: [{ type: 'text', text: { content: title.slice(0, 200) } }] } }, children }) });
    return { value: { id: r.id as string, url: r.url as string }, detail: title.slice(0, 120), refId: `notion:${r.id}` };
  });
}
function notionTitle(p: any): string {
  const props = p.properties ?? {};
  for (const k of Object.keys(props)) if (props[k]?.type === 'title') return (props[k].title ?? []).map((x: any) => x.plain_text).join('') || 'ללא כותרת';
  return (p.title ?? []).map((x: any) => x.plain_text).join('') || 'ללא כותרת';
}
async function need(store: TokenStore, id: ServiceId) { const t = await store.get(id); if (!t) throw new Error(`${id === 'github' ? 'GitHub' : 'Notion'} לא מחובר. מחברים במרכז הבקרה › חיבורים.`); return t; }

// The app registers its secure token store here (see services.ts); tests can pass their own.
let current: TokenStore | null = null;
export function setTokenStore(s: TokenStore) { current = s; }
export function currentTokenStore(): TokenStore { if (!current) throw new Error('החיבורים לא מוכנים'); return current; }
