import { testDb } from './helpers';
import * as repo from '../src/db/repo';
import { CloudClient, CloudError, newAccountKey, type Fetch } from '../src/cloud/client';
import { syncNow, collectChanges, restoreAll } from '../src/cloud/sync';
import { importResults, nextNightStart, enqueueNight, type CloudJob } from '../src/cloud/night';

/** In-memory stand-in for the Supabase RPCs, with the same rules (per-account, last write wins). */
function fakeCloud() {
  const accounts = new Map<string, string>();
  const records = new Map<string, any>();
  const jobs: any[] = [];
  let clock = 0;
  const tick = () => new Date(Date.UTC(2026, 11, 12, 0, 0, 0, ++clock)).toISOString();
  const fetchImpl: Fetch = async (url, init) => {
    const fn = url.split('/rpc/')[1];
    const a = JSON.parse(init.body);
    const reply = (status: number, body: any) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
    if (init.headers.apikey !== 'anon') return reply(401, { message: 'bad apikey' });
    if (fn === 'sa_register') { if (!accounts.has(a.p_key)) accounts.set(a.p_key, `acc${accounts.size + 1}`); return reply(200, { account: accounts.get(a.p_key) }); }
    const acc = accounts.get(a.p_key);
    if (!acc) return reply(400, { message: 'unknown_account' });
    if (fn === 'sa_push') {
      let applied = 0;
      for (const r of a.p_rows) {
        const k = `${acc}|${r.kind}|${r.local_id}`;
        const cur = records.get(k);
        if (!cur || cur.updated_at <= r.updated_at) { records.set(k, { ...r, acc, server_at: tick() }); applied++; }
      }
      return reply(200, { applied });
    }
    if (fn === 'sa_pull') {
      const rows = [...records.values()].filter((r) => r.acc === acc && (!a.p_since || r.server_at > a.p_since)).sort((x, y) => (x.server_at < y.server_at ? -1 : 1)).slice(0, a.p_limit);
      return reply(200, { rows, until: rows.length ? rows[rows.length - 1].server_at : null });
    }
    if (fn === 'sa_enqueue') { jobs.push({ ...a, acc, id: jobs.length + 1 }); return reply(200, jobs.length); }
    return reply(404, { message: 'no such function' });
  };
  return { fetchImpl, records, jobs };
}

const client = (f: Fetch, key: string) => new CloudClient({ url: 'https://x.supabase.co', anonKey: 'anon', accountKey: key }, f);


describe('cloud RPC client guardrails', () => {
  test('the device account key cannot be overridden by RPC arguments', async () => {
    let sent: any;
    const fetchImpl: Fetch = async (_url, init) => {
      sent = JSON.parse(init.body);
      return { ok: true, status: 200, text: async () => '{"ok":true}' };
    };
    const c = client(fetchImpl, 'a'.repeat(64));
    await c.rpc('sa_status', { p_key: 'attacker-controlled-key', p_probe: true });
    expect(sent.p_key).toBe('a'.repeat(64));
    expect(sent.p_probe).toBe(true);
  });

  test('malformed device keys are rejected before any network request', async () => {
    let requests = 0;
    const fetchImpl: Fetch = async () => {
      requests++;
      return { ok: true, status: 200, text: async () => '{}' };
    };
    const c = client(fetchImpl, 'not-a-device-key');
    await expect(c.rpc('sa_status', {})).rejects.toMatchObject({ kind: 'config' });
    expect(requests).toBe(0);
  });

  test('worker-only and unknown RPCs are rejected before any network request', async () => {
    let requests = 0;
    const fetchImpl: Fetch = async () => {
      requests++;
      return { ok: true, status: 200, text: async () => '{}' };
    };
    const c = client(fetchImpl, 'b'.repeat(64));
    await expect(c.rpc('sa_worker_claim' as any, {})).rejects.toMatchObject({ kind: 'config' });
    await expect(c.rpc('sa_status/../sa_worker_claim' as any, {})).rejects.toMatchObject({ kind: 'config' });
    expect(requests).toBe(0);
  });
});

describe('cloud sync', () => {
  test('first push sends everything, later pushes only changes, deletes travel too', async () => {
    const cloud = fakeCloud();
    const key = newAccountKey();
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    const c = client(cloud.fetchImpl, key);
    await c.rpc('sa_register', {});
    const db = await testDb();
    const p = await repo.createProject(db, 'עסק', 'מטרה');
    const t = await repo.createTask(db, { title: 'להתקשר ללקוח', project_id: p.id });
    await repo.addMemory(db, 'אני אוהבת סיכומים קצרים');

    const first = await syncNow(db, c);
    expect(first.pushed).toBe(3);
    expect((await collectChanges(db)).rows).toHaveLength(0);

    await repo.updateTask(db, t.id, { status: 'done' });
    const m2 = await repo.addMemory(db, 'זיכרון למחיקה');
    await repo.deleteMemory(db, m2.id);
    const ch = (await collectChanges(db)).rows;
    expect(ch.map((r) => `${r.kind}:${r.deleted}`).sort()).toEqual(['memories:true', 'tasks:false']);
    await syncNow(db, c);
    expect(cloud.records.get(`acc1|tasks|${t.id}`).data.status).toBe('done');
    expect(cloud.records.get(`acc1|memories|${m2.id}`).deleted).toBe(true);
  });

  test('a new phone restores everything, and applying cloud rows does not echo back', async () => {
    const cloud = fakeCloud();
    const key = newAccountKey();
    const c = client(cloud.fetchImpl, key);
    await c.rpc('sa_register', {});
    const phone1 = await testDb();
    await repo.createProject(phone1, 'פרויקט א');
    await repo.createTask(phone1, { title: 'משימה 1' });
    const conv = await repo.createConversation(phone1, 'שיחה');
    await repo.addMessage(phone1, conv.id, 'user', 'שלום');
    await syncNow(phone1, c);

    const phone2 = await testDb();
    const n = await restoreAll(phone2, c);
    expect(n).toBe(4);
    expect((await repo.listTasks(phone2))[0].title).toBe('משימה 1');
    expect((await repo.listMessages(phone2, conv.id))[0].text).toBe('שלום');
    expect((await collectChanges(phone2)).rows).toHaveLength(0);
  });

  test('another account cannot see my data; errors are explained in Hebrew', async () => {
    const cloud = fakeCloud();
    const mine = client(cloud.fetchImpl, newAccountKey());
    const other = client(cloud.fetchImpl, newAccountKey());
    await mine.rpc('sa_register', {}); await other.rpc('sa_register', {});
    const db = await testDb();
    await repo.createTask(db, { title: 'סודי' });
    await syncNow(db, mine);
    const db2 = await testDb();
    expect(await restoreAll(db2, other)).toBe(0);

    const stranger = client(cloud.fetchImpl, newAccountKey());
    await expect(stranger.rpc('sa_pull', {})).rejects.toMatchObject({ kind: 'auth' });
    const offline = client(async () => { throw new Error('ENOTFOUND'); }, newAccountKey());
    const err = await offline.rpc('sa_status', {}).catch((e) => e);
    expect(err).toBeInstanceOf(CloudError);
    expect(err.kind).toBe('network');
    expect(err.hebrew).toContain('אין חיבור');
    const unset = new CloudClient({ url: '', anonKey: '', accountKey: '' });
    await expect(unset.rpc('sa_status', {})).rejects.toMatchObject({ kind: 'config' });
  });
});

describe('night mode', () => {
  test('night starts at 22:00 Israel time', () => {
    // 12:00 UTC = 14:00 Israel (winter) -> 20:00 UTC
    expect(nextNightStart(new Date('2026-12-12T12:00:00Z'))).toBe('2026-12-12T20:00:00.000Z');
    // 21:30 UTC = 23:30 Israel -> now
    expect(nextNightStart(new Date('2026-12-12T21:30:00Z'))).toBe('2026-12-12T21:30:00.000Z');
  });

  test('enqueue sends the goal for tonight', async () => {
    const cloud = fakeCloud();
    const c = client(cloud.fetchImpl, newAccountKey());
    await c.rpc('sa_register', {});
    const id = await enqueueNight(c, 'לחקור מתחרים\nפרטים נוספים');
    expect(id).toBe(1);
    expect(cloud.jobs[0]).toMatchObject({ p_type: 'agent_goal', p_title: 'לחקור מתחרים', p_payload: { goal: 'לחקור מתחרים\nפרטים נוספים' } });
  });

  test('finished night work becomes documents, and proposed outside actions become tasks, once', async () => {
    const db = await testDb();
    const jobs: CloudJob[] = [
      { id: 7, type: 'agent_goal', title: 'מחקר', status: 'done', attempts: 1, max_attempts: 3, error: null, run_after: '', created_at: '', updated_at: '', log: [],
        result: { summary: 'סיכום', deliverable: '# דוח\nתוכן', actions: [{ action: 'לשלוח מייל ללקוח', detail: 'הצעת מחיר', risk: 'high' }] } },
      { id: 8, type: 'agent_goal', title: 'בתור', status: 'queued', attempts: 0, max_attempts: 3, error: null, run_after: '', created_at: '', updated_at: '', log: [], result: null },
    ];
    expect(await importResults(db, jobs)).toBe(1);
    expect(await importResults(db, jobs)).toBe(0);
    const docs = await repo.listDocuments(db);
    expect(docs).toHaveLength(1);
    expect(docs[0].title).toContain('מחקר');
    const tasks = await repo.listTasks(db);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ title: 'לשלוח מייל ללקוח', priority: 1 });
    expect(tasks[0].details).toContain('לא בוצע');
    expect(await repo.listApprovals(db, 'pending')).toHaveLength(0);
  });
});

describe('project context', () => {
  test('memories of one project stay out of another project', async () => {
    const db = await testDb();
    const a = await repo.createProject(db, 'מאפייה');
    const b = await repo.createProject(db, 'סטודיו');
    await repo.addMemory(db, 'הלקוח הראשי של המאפייה הוא דנה', 'fact', a.id);
    await repo.addMemory(db, 'הלקוח הראשי של הסטודיו הוא יוסי', 'fact', b.id);
    await repo.addMemory(db, 'הלקוח תמיד מקבל סיכום קצר', 'preference');
    const inA = (await repo.searchMemories(db, 'הלקוח הראשי', 8, a.id)).map((m) => m.content);
    expect(inA).toContain('הלקוח הראשי של המאפייה הוא דנה');
    expect(inA).toContain('הלקוח תמיד מקבל סיכום קצר');
    expect(inA).not.toContain('הלקוח הראשי של הסטודיו הוא יוסי');
    expect(await repo.searchMemories(db, 'הלקוח הראשי', 8)).toHaveLength(3);
  });
});
