import { testDb } from './helpers';
import * as repo from '../src/db/repo';
import { testConnection, disconnect, githubIssues, notionSearch, notionCreatePage, githubCreateIssue, type TokenStore } from '../src/core/connections';

function store(init: Record<string, string> = {}): TokenStore { const m = { ...init }; return { get: async (k) => m[k] ?? null, set: async (k, v) => { m[k] = v; } }; }
function fake(routes: Record<string, { status?: number; body: any }>) {
  const calls: { url: string; init: any }[] = [];
  const f: any = async (url: string, init: any) => {
    calls.push({ url, init });
    const key = Object.keys(routes).find((k) => url.includes(k));
    const r = key ? routes[key] : { status: 404, body: { message: 'nope' } };
    return { ok: (r.status ?? 200) < 400, status: r.status ?? 200, text: async () => JSON.stringify(r.body) };
  };
  return { f, calls };
}

test('GitHub token is checked, saved as connected, and a bad token is reported in Hebrew', async () => {
  const db = await testDb();
  const s = store({ github: 'ghp_x' });
  const ok = fake({ 'api.github.com/user': { body: { login: 'meital' } } });
  expect(await testConnection(db, s, 'github', ok.f)).toBe('meital');
  expect(ok.calls[0].init.headers.Authorization).toBe('Bearer ghp_x');
  expect(await repo.getConnection(db, 'github')).toMatchObject({ status: 'connected', account: 'meital' });

  const bad = fake({ 'api.github.com/user': { status: 401, body: { message: 'Bad credentials' } } });
  await expect(testConnection(db, s, 'github', bad.f)).rejects.toThrow('ה־token לא תקין');
  expect(await repo.getConnection(db, 'github')).toMatchObject({ status: 'error' });
  await disconnect(db, s, 'github');
  expect(await s.get('github')).toBe('');
  expect(await repo.getConnection(db, 'github')).toMatchObject({ status: 'disconnected' });
});

test('GitHub issues skip pull requests; repo names are validated', async () => {
  const s = store({ github: 't' });
  const f = fake({ '/issues?': { body: [{ number: 1, title: 'באג', html_url: 'u1' }, { number: 2, title: 'PR', pull_request: {}, html_url: 'u2' }] }, '/issues': { body: { number: 9, html_url: 'u9' } } });
  expect((await githubIssues(s, 'me/app', f.f)).map((i) => i.number)).toEqual([1]);
  await expect(githubIssues(s, '../../etc', f.f)).rejects.toThrow('שם מאגר לא תקין');
  expect(await githubCreateIssue(s, 'me/app', 'כותרת', 'גוף', f.f)).toEqual({ number: 9, url: 'u9' });
  await expect(githubIssues(store(), 'me/app', f.f)).rejects.toThrow('לא מחובר');
});

test('Notion search and page creation', async () => {
  const db = await testDb();
  const s = store({ notion: 'ntn_x' });
  const f = fake({
    'users/me': { body: { bot: { workspace_name: 'העסק של מיטל' } } },
    '/v1/search': { body: { results: [{ id: 'p1', object: 'page', url: 'n1', properties: { Name: { type: 'title', title: [{ plain_text: 'תוכנית שבועית' }] } } }] } },
    '/v1/pages': { body: { id: 'new', url: 'n2' } },
  });
  expect(await testConnection(db, s, 'notion', f.f)).toBe('העסק של מיטל');
  expect(await notionSearch(s, 'תוכנית', f.f)).toEqual([{ id: 'p1', type: 'page', title: 'תוכנית שבועית', url: 'n1' }]);
  expect(await notionCreatePage(s, 'p1', 'סיכום', 'פסקה 1\n\nפסקה 2', f.f)).toEqual({ id: 'new', url: 'n2' });
  const body = JSON.parse(f.calls[f.calls.length - 1].init.body);
  expect(body.children).toHaveLength(2);
  expect(f.calls[0].init.headers['Notion-Version']).toBe('2022-06-28');
});
