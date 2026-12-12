import React, { useState } from 'react';
import { View, Text, Pressable, Alert } from 'react-native';
import { Screen, H1, P, Card, Button, Field, Badge, Row, Chip, Empty, LoadState, he, statusTone } from '../../src/ui/kit';
import { C } from '../../src/ui/theme';
import { useData } from '../../src/ui/useData';
import * as repo from '../../src/db/repo';
import { initServices, jobs, device, loadSettings } from '../../src/core/services';
import { ApprovalCard } from '../../src/ui/ApprovalCard';
import { emitChange } from '../../src/core/bus';
import { ROLES } from '../../src/agent/roles';
import { TOOLS } from '../../src/agent/tools';
import { CAPABILITIES } from '../../src/core/capabilities';
import { NightQueue } from '../../src/ui/NightCards';
import { runAutomation, setAutomationEnabled } from '../../src/core/automations';
import { getCloud } from '../../src/core/cloud';
import { enqueueNight } from '../../src/cloud/night';
import { confirmAsk } from '../../src/ui/confirm';
import { exportTransactions, EXPORT_MIME } from '../../src/core/exportDoc';
import { TasksPanel } from '../../src/ui/TasksPanel';
import { DocsPanel } from '../../src/ui/DocsPanel';
import { ConnectionsPanel } from '../../src/ui/ConnectionsPanel';
import { markdownToHtml, wrapHtmlDocument, csvFromRows } from '../../src/lib/markdown';
import type { TaskStatus } from '../../src/db/types';

type Sec = 'approvals' | 'tasks' | 'business' | 'docs' | 'jobs' | 'agents' | 'memory' | 'automations' | 'phone' | 'connections' | 'log';
const SECTIONS: [Sec, string][] = [
  ['approvals', 'אישורים'], ['tasks', 'פרויקטים ומשימות'], ['business', 'עסק'], ['docs', 'מסמכים'], ['jobs', 'עבודות ברקע'],
  ['agents', 'סוכנים'], ['memory', 'זיכרון'], ['automations', 'אוטומציות'], ['phone', 'שליטה בטלפון'], ['connections', 'חיבורים'], ['log', 'יומן פעילות'],
];

export default function Control() {
  const [sec, setSec] = useState<Sec>('approvals');
  return (
    <Screen>
      <H1>מרכז בקרה</H1>
      <Row>{SECTIONS.map(([k, t]) => <Chip key={k} text={t} active={sec === k} onPress={() => setSec(k)} />)}</Row>
      {sec === 'approvals' && <Approvals />}
      {sec === 'tasks' && <TasksPanel />}
      {sec === 'business' && <Business />}
      {sec === 'docs' && <DocsPanel />}
      {sec === 'jobs' && <Jobs />}
      {sec === 'agents' && <Agents />}
      {sec === 'memory' && <MemorySec />}
      {sec === 'automations' && <Automations />}
      {sec === 'phone' && <Phone />}
      {sec === 'connections' && <ConnectionsPanel />}
      {sec === 'log' && <Log />}
    </Screen>
  );
}

function Approvals() {
  const [list, reload_list, err_list] = useData((db) => repo.listApprovals(db), [], 2000);
  if (!list) return <LoadState error={err_list} onRetry={reload_list} />;
  const pending = list.filter((a) => a.status === 'pending');
  const done = list.filter((a) => a.status !== 'pending').slice(0, 30);
  return <>
    <P dim>רמה 1: פעולות פנימיות בטוחות רצות לבד. רמה 2: פעולות שמשפיעות על העולם שבחוץ מחכות לאישורך. רמה 3: פעולות בלתי הפיכות דורשות אישור מפורש בהקלדה.</P>
    {pending.length === 0 ? <Empty text="אין פעולות שממתינות לאישור." /> : pending.map((a) => <ApprovalCard key={a.id} a={a} />)}
    {done.length ? <Card title="יומן אישורים">{done.map((a) => (
      <View key={a.id} style={{ gap: 2, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 6 }}>
        <Row><Badge text={he(a.status)} tone={statusTone(a.status)} /><P style={{ flex: 1 }}>{a.summary}</P></Row>
        <P dim>ביקש: הסוכן (משימה #{a.run_id ?? '—'}) · {a.decided_by ? `החליטה: ${a.decided_by}` : ''} · {a.decided_at ? new Date(a.decided_at).toLocaleString('he-IL') : ''}</P>
        {a.result ? <P dim>תוצאה: {a.result}</P> : null}
      </View>
    ))}</Card> : null}
  </>;
}

function Tasks() {
  const [d, reload_d, err_d] = useData(async (db) => ({ projects: await repo.listProjects(db), tasks: await repo.listTasks(db) }));
  const [title, setTitle] = useState('');
  const [pname, setPname] = useState('');
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  if (!d) return <LoadState error={err_d} onRetry={reload_d} />;
  const tasks = filter === 'open' ? d.tasks.filter((t) => t.status !== 'done' && t.status !== 'cancelled') : d.tasks;
  const next: Record<TaskStatus, TaskStatus> = { todo: 'doing', doing: 'done', paused: 'doing', done: 'todo', blocked: 'todo', cancelled: 'todo' };
  return <>
    <Card title="פרויקטים">
      {d.projects.map((p) => <P key={p.id}>• {p.name}{p.goal ? ` · ${p.goal}` : ''} ({d.tasks.filter((t) => t.project_id === p.id && t.status !== 'done').length} משימות פתוחות)</P>)}
      <Row><View style={{ flex: 1 }}><Field value={pname} onChangeText={setPname} placeholder="שם פרויקט חדש" /></View>
        <Button small title="הוספה" onPress={async () => { if (!pname.trim()) return; await repo.createProject(await initServices(), pname.trim()); setPname(''); emitChange(); }} /></Row>
    </Card>
    <Card title="משימות" right={<Row><Chip text="פתוחות" active={filter === 'open'} onPress={() => setFilter('open')} /><Chip text="הכול" active={filter === 'all'} onPress={() => setFilter('all')} /></Row>}>
      <Row><View style={{ flex: 1 }}><Field value={title} onChangeText={setTitle} placeholder="משימה חדשה" /></View>
        <Button small title="הוספה" onPress={async () => { if (!title.trim()) return; await repo.createTask(await initServices(), { title: title.trim() }); setTitle(''); emitChange(); }} /></Row>
      {tasks.length === 0 ? <Empty text="אין משימות." /> : tasks.map((t) => (
        <Row key={t.id} style={{ justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
          <View style={{ flex: 1 }}>
            <P>{t.priority === 1 ? '🔴 ' : ''}{t.title}</P>
            {t.depends_on ? <P dim>תלויה במשימות: {t.depends_on}</P> : null}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`שינוי סטטוס: ${he(t.status)}`} onPress={async () => {
            try { await repo.updateTask(await initServices(), t.id, { status: next[t.status] }); } catch (e: any) { Alert.alert('לא אפשרי', e.message); }
            emitChange();
          }}><Badge text={he(t.status)} tone={statusTone(t.status)} /></Pressable>
        </Row>
      ))}
    </Card>
  </>;
}

function Business() {
  const [d, reload_d, err_d] = useData(async (db) => ({ clients: await repo.listClients(db), txns: await repo.listTxns(db, 30), month: await repo.financeReport(db, new Date().toISOString().slice(0, 8) + '01') }));
  const [cname, setCname] = useState('');
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState('');
  const [kind, setKind] = useState<'income' | 'expense'>('income');
  const [err, setErr] = useState<string | null>(null);
  const [exp, setExp] = useState<{ ok: boolean; text: string } | null>(null);
  if (!d) return <LoadState error={err_d} onRetry={reload_d} />;
  return <>
    <Card title="החודש">
      <Row><Badge text={`הכנסות ${d.month.income.toLocaleString('he-IL')} ₪`} tone="good" /><Badge text={`הוצאות ${d.month.expense.toLocaleString('he-IL')} ₪`} tone="bad" /><Badge text={`רווח ${d.month.profit.toLocaleString('he-IL')} ₪`} tone="info" /></Row>
      {d.month.byCategory.map((c, i) => <P key={i} dim>• {c.kind === 'income' ? 'הכנסה' : 'הוצאה'} · {c.category}: {c.total.toLocaleString('he-IL')} ₪</P>)}
      <Button small kind="quiet" title="ייצוא החודש ל־Excel" onPress={async () => {
        setExp(null);
        try {
          const to = new Date().toISOString().slice(0, 10);
          const r = await exportTransactions(await initServices(), device, `${to.slice(0, 7)}-01`, to);
          const shared = await device.shareFile(r.uri, EXPORT_MIME.xlsx);
          setExp({ ok: true, text: shared === 'shared' ? `הקובץ ${r.name} נוצר עם ${r.count} תנועות ונפתח חלון שיתוף.` : `הקובץ ${r.name} נשמר עם ${r.count} תנועות.` });
          emitChange();
        } catch (e: any) { setExp({ ok: false, text: e.message }); }
      }} />
      {exp ? <P style={{ color: exp.ok ? C.success : C.danger }}>{exp.text}</P> : null}
    </Card>
    <Card title="רישום תנועה">
      <Row><Chip text="הכנסה" active={kind === 'income'} onPress={() => setKind('income')} /><Chip text="הוצאה" active={kind === 'expense'} onPress={() => setKind('expense')} /></Row>
      <Row><View style={{ flex: 1 }}><Field value={amount} onChangeText={setAmount} keyboardType="numeric" placeholder="סכום ב־₪" /></View><View style={{ flex: 1 }}><Field value={cat} onChangeText={setCat} placeholder="קטגוריה" /></View></Row>
      {err ? <P style={{ color: C.danger }}>{err}</P> : null}
      <Button small title="רישום" onPress={async () => {
        setErr(null);
        try { await repo.addTxn(await initServices(), { kind, amount: Number(amount), category: cat.trim() }); setAmount(''); setCat(''); emitChange(); } catch (e: any) { setErr(e.message); }
      }} />
      <P dim>רישום בלבד. האפליקציה לא מעבירה כסף ולא מתחברת לבנק.</P>
    </Card>
    <Card title={`לקוחות (${d.clients.length})`}>
      <Row><View style={{ flex: 1 }}><Field value={cname} onChangeText={setCname} placeholder="שם לקוח" /></View>
        <Button small title="הוספה" onPress={async () => { if (!cname.trim()) return; await repo.addClient(await initServices(), { name: cname.trim() }); setCname(''); emitChange(); }} /></Row>
      {d.clients.map((c) => <P key={c.id}>• {c.name}{c.phone ? ` · ${c.phone}` : ''}{c.email ? ` · ${c.email}` : ''}</P>)}
    </Card>
    <Card title="תנועות אחרונות">{d.txns.length === 0 ? <Empty text="אין תנועות." /> : d.txns.map((t) => <P key={t.id} dim>{t.date} · {t.kind === 'income' ? '+' : '−'}{t.amount.toLocaleString('he-IL')} ₪ · {t.category}{t.note ? ` · ${t.note}` : ''}</P>)}</Card>
  </>;
}

function Docs() {
  const [docs, reload_docs, err_docs] = useData((db) => repo.listDocuments(db));
  const [msg, setMsg] = useState<string | null>(null);
  if (!docs) return <LoadState error={err_docs} onRetry={reload_docs} />;
  const exp = async (id: number, as: 'pdf' | 'doc') => {
    setMsg(null);
    try {
      const d = await repo.getDocument(await initServices(), id);
      if (!d) return;
      const html = wrapHtmlDocument(d.title, d.format === 'html' ? d.content : markdownToHtml(d.content));
      const uri = as === 'pdf' ? await device.htmlToPdf(html, d.title.slice(0, 40)) : await device.writeFile(`${d.title.slice(0, 40)}.doc`, html);
      await device.shareFile(uri, as === 'pdf' ? 'application/pdf' : 'application/msword');
    } catch (e: any) { setMsg(`הייצוא נכשל: ${e?.message ?? e}`); }
  };
  return <>
    <P dim>מסמכים שהסוכן יצר. אפשר לבקש ממנו בצ׳אט מסמך, הצעת מחיר, דוח או מצגת.</P>
    {msg ? <P style={{ color: C.danger }}>{msg}</P> : null}
    {docs.length === 0 ? <Empty text="אין מסמכים עדיין." /> : docs.map((d) => (
      <Card key={d.id} title={d.title} right={<Badge text={d.format.toUpperCase()} />}>
        <P dim>{d.content.slice(0, 140)}</P>
        <Row><Button small kind="quiet" title="PDF" onPress={() => exp(d.id, 'pdf')} /><Button small kind="quiet" title="Word" onPress={() => exp(d.id, 'doc')} /></Row>
      </Card>
    ))}
  </>;
}

function Jobs() {
  const [list, reload_list, err_list] = useData((db) => repo.listJobs(db, 30), [], 2000);
  if (!list) return <LoadState error={err_list} onRetry={reload_list} />;
  return <>
    <NightQueue />
    <P dim>עבודות בטלפון: רצות כשהאפליקציה פתוחה, נשמרות בנקודות ביקורת וממשיכות אחרי סגירה ופתיחה מחדש.</P>
    {list.length === 0 ? <Empty text="אין עבודות." /> : list.map((j) => (
      <Card key={j.id}>
        <Row style={{ justifyContent: 'space-between' }}><P style={{ fontWeight: '700' }}>#{j.id} {j.type === 'builder_build' ? 'בניית אפליקציה' : 'שינוי באפליקציה'}</P><Badge text={he(j.status)} tone={statusTone(j.status)} /></Row>
        <P dim>{j.log.trim().split('\n').pop()}</P>
        {j.error ? <P style={{ color: C.danger }}>{j.error}</P> : null}
        {(j.status === 'running' || j.status === 'queued') ? <Button small kind="danger" title="ביטול" onPress={() => jobs().cancel(j.id)} /> : null}
      </Card>
    ))}
  </>;
}

function Agents() {
  return <>
    <P dim>הסוכן הראשי מתאם צוות של תפקידים מקצועיים. בכנות: אלה תפקידים של אותו מודל Gemini, עם הוראות שונות, ולא מודלים נפרדים שעובדים במקביל.</P>
    {ROLES.map((r) => <Card key={r.id} title={r.name}><P dim>{r.duty}</P></Card>)}
    <Card title={`כלים של הסוכן (${TOOLS.length})`}>
      {TOOLS.map((t) => <Row key={t.name}><Badge text={t.risk === 'safe' ? 'עצמאי' : 'באישור'} tone={t.risk === 'safe' ? 'good' : 'warn'} /><P style={{ flex: 1 }}>{t.label}</P></Row>)}
    </Card>
  </>;
}

function MemorySec() {
  const [list, reload_list, err_list] = useData((db) => repo.listMemories(db));
  const [text, setText] = useState('');
  if (!list) return <LoadState error={err_list} onRetry={reload_list} />;
  return <>
    <P dim>מה שהסוכן זוכר עלייך ועל הפרויקטים. נשמר רק בטלפון. אפשר למחוק כל פריט.</P>
    <Card><Row><View style={{ flex: 1 }}><Field value={text} onChangeText={setText} placeholder="משהו שכדאי שהסוכן יזכור" /></View>
      <Button small title="שמירה" onPress={async () => { if (!text.trim()) return; await repo.addMemory(await initServices(), text.trim(), 'preference'); setText(''); emitChange(); }} /></Row></Card>
    {list.length === 0 ? <Empty text="הזיכרון ריק." /> : list.map((m) => (
      <Card key={m.id}><Row style={{ justifyContent: 'space-between' }}><P style={{ flex: 1 }}>{m.content}</P>
        <Button small kind="ghost" title="מחיקה" onPress={async () => { await repo.deleteMemory(await initServices(), m.id); emitChange(); }} /></Row></Card>
    ))}
  </>;
}

function Automations() {
  const [list, reload_list, err_list] = useData((db) => repo.listAutomations(db));
  const [name, setName] = useState('דוח בוקר');
  const [time, setTime] = useState('08:00');
  const [prompt, setPrompt] = useState('הכן לי דוח בוקר קצר: משימות פתוחות לפי עדיפות, עבודות שנכשלו, אישורים שממתינים, והצעה אחת לשיפור.');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [times, setTimes] = useState<Record<number, string>>({});
  if (!list) return <LoadState error={err_list} onRetry={reload_list} />;
  const add = async () => {
    setMsg(null);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) { setMsg({ ok: false, text: 'השעה צריכה להיות בפורמט 08:00' }); return; }
    if (!name.trim() || !prompt.trim()) { setMsg({ ok: false, text: 'צריך שם ותיאור של מה הסוכן יעשה' }); return; }
    const db = await initServices();
    const a = await repo.addAutomation(db, { name: name.trim(), kind: 'daily', time, prompt: prompt.trim() });
    const r = await setAutomationEnabled(device, a, true);
    setMsg(r.reminder ? { ok: true, text: `האוטומציה נשמרה. תזכורת נקבעה ל־${time}.` } : { ok: false, text: 'האוטומציה נשמרה, אבל התזכורת לא נקבעה (אולי חסרה הרשאת התראות).' });
  };
  const act = async (id: number, f: () => Promise<string>) => {
    setBusy(id); setMsg(null);
    try { setMsg({ ok: true, text: await f() }); } catch (e: any) { setMsg({ ok: false, text: e?.message ?? String(e) }); } finally { setBusy(null); }
  };
  return <>
    <P dim>אוטומציה יומית מקבלת תזכורת בשעה שלה, ורצה ברגע שפותחים את האפליקציה. עבודה כשהטלפון כבוי: “לתור הלילה” שולח אותה לעבודת הלילה בענן.</P>
    <Card title="אוטומציה יומית חדשה">
      <Field label="שם" value={name} onChangeText={setName} />
      <Field label="שעה" value={time} onChangeText={setTime} placeholder="08:00" />
      <Field label="מה הסוכן יעשה" value={prompt} onChangeText={setPrompt} multiline />
      <Button small title="הוספה" onPress={add} />
    </Card>
    {msg ? <P style={{ color: msg.ok ? C.success : C.danger }}>{msg.text}</P> : null}
    {list.length === 0 ? <Empty text="אין עדיין אוטומציות." /> : null}
    {list.map((a) => (
      <Card key={a.id} title={a.name} right={<Badge text={a.enabled ? 'פעילה' : 'כבויה'} tone={a.enabled ? 'good' : 'neutral'} />}>
        <P dim>{a.kind === 'daily' ? `כל יום ב־${a.time}` : 'בכל פתיחה'} · ריצה אחרונה: {a.last_run ? new Date(a.last_run).toLocaleString('he-IL') : 'עדיין לא'}</P>
        <P>{a.prompt}</P>
        {a.kind === 'daily' ? <Row>
          <View style={{ flex: 1 }}><Field value={times[a.id] ?? a.time} onChangeText={(v) => setTimes({ ...times, [a.id]: v })} placeholder="08:00" accessibilityLabel={`שעה חדשה ל${a.name}`} /></View>
          <Button small kind="quiet" title="שינוי שעה" disabled={busy === a.id || (times[a.id] ?? a.time) === a.time} onPress={() => act(a.id, async () => {
            const t = (times[a.id] ?? a.time).trim();
            if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new Error('השעה צריכה להיות בפורמט 08:00');
            await setAutomationEnabled(device, a, !!a.enabled, t);
            return `השעה של "${a.name}" עודכנה ל־${t}.`;
          })} />
        </Row> : null}
        <Row>
          <Button small title={busy === a.id ? 'רץ…' : 'הרצה עכשיו'} disabled={busy !== null} onPress={() => act(a.id, async () => `"${a.name}" רצה: ${await runAutomation(a)}. התוצאה בשיחה “אוטומציות”.`)} />
          <Button small kind="quiet" title={a.enabled ? 'עצירה' : 'הפעלה'} disabled={busy === a.id} onPress={() => act(a.id, async () => {
            const r = await setAutomationEnabled(device, a, !a.enabled);
            return a.enabled ? `"${a.name}" נעצרה והתזכורת בוטלה.` : r.reminder || a.kind !== 'daily' ? `"${a.name}" פעילה שוב.` : `"${a.name}" פעילה, אבל התזכורת לא נקבעה.`;
          })} />
          <Button small kind="quiet" title="לתור הלילה" disabled={busy === a.id} onPress={() => act(a.id, async () => {
            const cloud = await getCloud();
            if (!cloud) throw new Error('הענן לא מחובר. מחברים בהגדרות › ענן ועבודת לילה.');
            await enqueueNight(cloud, a.prompt);
            return `"${a.name}" נוספה לתור הלילה בענן. התוצאה תגיע בדוח הבוקר.`;
          })} />
          <Button small kind="ghost" title="מחיקה" disabled={busy === a.id} onPress={async () => {
            if (!(await confirmAsk('למחוק את האוטומציה?', `"${a.name}" תימחק והתזכורת שלה תבוטל.`))) return;
            if (a.notification_id) await device.cancelNotification(a.notification_id).catch(() => {});
            await repo.deleteAutomation(await initServices(), a.id); emitChange();
          }} />
        </Row>
      </Card>
    ))}
  </>;
}

function Phone() {
  const [s, reload_s, err_s] = useData(() => loadSettings());
  if (!s) return <LoadState error={err_s} onRetry={reload_s} />;
  const modes: Record<string, string> = { view: 'צפייה בלבד', approve: 'ביצוע אחרי אישור', auto: 'אוטומטי לפי הכללים שלך' };
  const phoneTools = TOOLS.filter((t) => t.category === 'phone');
  return <>
    <Card title="מצב השליטה הנוכחי" right={<Badge text={modes[s.phoneMode]} tone="info" />}>
      <P dim>משנים את המצב ואת הכללים במסך ההגדרות. שליחה, שיתוף ומייל תמיד מחכים לאישור, בכל מצב.</P>
    </Card>
    <Card title="מה הסוכן יכול לעשות בטלפון">
      {phoneTools.map((t) => <Row key={t.name}><Badge text={t.risk === 'always_approval' ? 'תמיד באישור' : s.autoAllowed.includes(t.name) && s.phoneMode === 'auto' ? 'אוטומטי' : t.risk === 'safe' ? 'עצמאי' : 'באישור'} tone={t.risk === 'safe' ? 'good' : 'warn'} /><P style={{ flex: 1 }}>{t.label}</P></Row>)}
    </Card>
    <Card title="מה Android לא מאפשר">
      <P dim>אפליקציה רגילה לא יכולה להקליד או ללחוץ בתוך אפליקציות אחרות, לקרוא מסכים של אפליקציות אחרות או לעקוף נעילה. SUPER AGENT לא מנסה לעקוף את ההגנות האלה.</P>
    </Card>
  </>;
}

function Connections() {
  const [s, reload_s, err_s] = useData(() => loadSettings());
  if (!s) return <LoadState error={err_s} onRetry={reload_s} />;
  return <>
    <Card title="Gemini (מנוע ה־AI)" right={<Badge text={s.apiKey ? 'מחובר' : 'לא מחובר'} tone={s.apiKey ? 'good' : 'bad'} />}>
      <P dim>מפתח חינמי מ־Google AI Studio, שמור מוצפן בטלפון. אם בפרויקט של המפתח בגוגל לא מוגדר חיוב, אין שום עלות.</P>
    </Card>
    {CAPABILITIES.filter((c) => c.tone === 'bad').map((c) => (
      <Card key={c.name} title={c.name} right={<Badge text={c.status} tone="bad" />}><P dim>{c.note}</P></Card>
    ))}
  </>;
}

function Log() {
  const [list, reload_list, err_list] = useData((db) => repo.listActivity(db, 100), [], 3000);
  if (!list) return <LoadState error={err_list} onRetry={reload_list} />;
  return list.length === 0 ? <Empty text="אין פעילות." /> : <Card>{list.map((a) => <Text key={a.id} style={{ color: C.textDim, fontSize: 13, lineHeight: 20 }}>{new Date(a.created_at).toLocaleString('he-IL')} · {a.text}</Text>)}</Card>;
}
