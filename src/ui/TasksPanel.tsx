import { hebrewError } from '../core/hebrewError';
import React, { useState } from 'react';
import { View, Pressable } from 'react-native';
import { confirmAsk } from './confirm';
import { Card, P, Button, Field, Badge, Row, Chip, Empty, he, statusTone, LoadState } from './kit';
import { C } from './theme';
import { useData } from './useData';
import * as repo from '../db/repo';
import { initServices } from '../core/services';
import { emitChange } from '../core/bus';
import { ROLES, roleById } from '../agent/roles';
import { PROJECT_STATUSES, SPACES, SPACE_HE, type Task, type TaskStatus, type Space } from '../db/types';

const PRI = ['', 'דחוף', 'רגיל', 'נמוך'];

/** Projects with progress reports, and tasks with owner role, success criteria, pause/resume and stuck detection. */
export function TasksPanel() {
  const [project, setProject] = useState<number | null>(null);
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [title, setTitle] = useState('');
  const [pname, setPname] = useState('');
  const [pgoal, setPgoal] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [space, setSpace] = useState<Space | 'all'>('all');
  const [newSpace, setNewSpace] = useState<Space>('personal');
  const [err, setErr] = useState<string | null>(null);
  const [d, reload_d, err_d] = useData(async (db) => {
    const projects = await repo.listProjects(db);
    const reports = await Promise.all(projects.map(async (p) => ({ p, r: await repo.projectReport(db, p.id) })));
    return { reports, tasks: await repo.listTasks(db, project != null ? { project_id: project } : {}), stuck: await repo.stuckTasks(db), queue: await repo.taskQueue(db, project ?? undefined) };
  }, [project]);
  const inSpace = (pid: number | null) => space === 'all' || (pid != null && d?.reports.find((x) => x.p.id === pid)?.p.space === space) || (pid == null && space === 'personal');
  const run = async (f: (db: Awaited<ReturnType<typeof initServices>>) => Promise<unknown>) => {
    setErr(null);
    try { await f(await initServices()); } catch (e: any) { setErr(hebrewError(e)); }
    emitChange();
  };
  if (!d) return <LoadState error={err_d} onRetry={reload_d} />;
  const tasks = (filter === 'open' ? d.tasks.filter((t) => t.status !== 'done' && t.status !== 'cancelled') : d.tasks).filter((t) => inSpace(t.project_id));
  const next = d.queue.ready.filter((t) => inSpace(t.project_id)).slice(0, 3);
  return <>
    {next.length || d.queue.waiting.length ? <Card title="מה עכשיו (מנהל המשימות)">
      {next.map((t, i) => <P key={t.id}>{i + 1}. #{t.id} {t.title}{t.status === 'doing' ? ' · בביצוע' : ''}{t.due ? ` · עד ${t.due.slice(0, 10)}` : ''}{t.assignee ? '' : ` · מתאים ל${roleById(repo.suggestRole(`${t.title} ${t.details}`))?.name ?? 'מנהל פרויקטים'}`}</P>)}
      {d.queue.waiting.length ? <P dim>{d.queue.waiting.length} משימות מחכות שמשימות אחרות יסתיימו: {d.queue.waiting.slice(0, 3).map((t) => `#${t.id} (מחכה ל־${t.blockers.map((b) => `#${b}`).join(', ')})`).join(' · ')}</P> : null}
    </Card> : null}
    <Card title="פרויקטים">
      <Row style={{ flexWrap: 'wrap' }}><Chip text="כל המרחבים" active={space === 'all'} onPress={() => setSpace('all')} />{SPACES.map((sp) => <Chip key={sp} text={SPACE_HE[sp]} active={space === sp} onPress={() => setSpace(sp)} />)}</Row>
      {d.reports.filter(({ p }) => space === 'all' || p.space === space).length === 0 ? <Empty text="עוד אין פרויקטים במרחב הזה." /> : d.reports.filter(({ p }) => space === 'all' || p.space === space).map(({ p, r }) => (
        <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`פרויקט ${p.name}, ${r.percent} אחוז הושלם`} onPress={() => setProject(project === p.id ? null : p.id)}
          style={{ gap: 4, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}><P style={{ fontWeight: '700', flex: 1 }}>{p.name}</P><Badge text={`${r.percent}%`} tone={r.percent === 100 ? 'good' : 'info'} /></Row>
          {p.goal ? <P dim>מטרה: {p.goal}</P> : null}
          <View style={{ height: 6, backgroundColor: C.surface2, borderRadius: 3, overflow: 'hidden' }}><View style={{ width: `${r.percent}%`, height: 6, backgroundColor: C.accent }} /></View>
          <Row><Badge text={he(p.status)} tone={statusTone(p.status)} /><P dim style={{ flex: 1 }}>{r.done} מתוך {r.total} הושלמו{r.failed ? ` · ${r.failed} נכשלו` : ''}{r.stuck.length ? ` · ${r.stuck.length} תקועות` : ''}{project === p.id ? ' · מסונן לפי הפרויקט' : ''}</P></Row>
          {project === p.id ? <View style={{ gap: 4 }}>
            <P dim>מצב הפרויקט:</P>
            <Row style={{ flexWrap: 'wrap' }}>{PROJECT_STATUSES.map((ps) => <Chip key={ps} text={he(ps)} active={p.status === ps} onPress={() => run((db) => repo.updateProject(db, p.id, { status: ps }))} />)}</Row>
            <P dim>מרחב:</P>
            <Row>{SPACES.map((sp) => <Chip key={sp} text={SPACE_HE[sp]} active={p.space === sp} onPress={() => run((db) => repo.updateProject(db, p.id, { space: sp }))} />)}</Row>
            <Milestones projectId={p.id} />
          </View> : null}
        </Pressable>
      ))}
      <Field label="פרויקט חדש" value={pname} onChangeText={setPname} placeholder="שם הפרויקט" />
      <Field value={pgoal} onChangeText={setPgoal} placeholder="מטרה (לא חובה)" accessibilityLabel="מטרת הפרויקט" />
      <Row><P dim>מרחב:</P>{SPACES.map((sp) => <Chip key={sp} text={SPACE_HE[sp]} active={newSpace === sp} onPress={() => setNewSpace(sp)} />)}</Row>
      <Button small title="יצירת פרויקט" disabled={!pname.trim()} onPress={() => run(async (db) => { await repo.createProject(db, pname.trim(), pgoal.trim(), newSpace); setPname(''); setPgoal(''); })} />
    </Card>

    {d.stuck.length ? <Card title="משימות תקועות" right={<Badge text={String(d.stuck.length)} tone="warn" />}>
      {d.stuck.map((t) => <P key={t.id}>• {t.title}: <P dim>{t.reason}</P></P>)}
    </Card> : null}

    <Card title={project != null ? `משימות · ${d.reports.find((x) => x.p.id === project)?.p.name ?? ''}` : 'משימות'} right={<Row><Chip text="פתוחות" active={filter === 'open'} onPress={() => setFilter('open')} /><Chip text="הכול" active={filter === 'all'} onPress={() => setFilter('all')} /></Row>}>
      <Row><View style={{ flex: 1 }}><Field value={title} onChangeText={setTitle} placeholder="משימה חדשה" accessibilityLabel="משימה חדשה" /></View>
        <Button small title="הוספה" disabled={!title.trim()} onPress={() => run(async (db) => { await repo.createTask(db, { title: title.trim(), project_id: project }); setTitle(''); })} /></Row>
      {err ? <P style={{ color: C.danger }}>{err}</P> : null}
      {tasks.length === 0 ? <Empty text={filter === 'open' ? 'אין משימות פתוחות.' : 'אין משימות.'} /> : tasks.map((t) => <TaskRow key={t.id} t={t} expanded={open === t.id} onToggle={() => setOpen(open === t.id ? null : t.id)} run={run} />)}
    </Card>
  </>;
}

function TaskRow({ t, expanded, onToggle, run }: { t: Task; expanded: boolean; onToggle: () => void; run: (f: (db: any) => Promise<unknown>) => Promise<void> }) {
  const [crit, setCrit] = useState(t.success_criteria);
  const [expected, setExpected] = useState(t.expected_result);
  const [actual, setActual] = useState(t.actual_result);
  const [files, setFiles] = useState(t.files);
  const [sub, setSub] = useState('');
  const set = (status: TaskStatus, note?: string) => run((db) => repo.updateTask(db, t.id, { status, actual_result: actual.trim() }, note));
  const role = t.assignee ? roleById(t.assignee) : null;
  const dirty = crit !== t.success_criteria || expected !== t.expected_result || actual !== t.actual_result || files !== t.files;
  return (
    <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8, marginStart: t.parent_id ? 12 : 0 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${t.title}, ${he(t.status)}, לפרטים`} onPress={onToggle}>
        <Row style={{ justifyContent: 'space-between' }}>
          <P style={{ flex: 1 }}>{t.parent_id ? '↳ ' : ''}{t.priority === 1 ? '🔴 ' : ''}{t.milestone ? '🏁 ' : ''}#{t.id} {t.title}</P>
          <Badge text={he(t.status)} tone={statusTone(t.status)} />
        </Row>
        <P dim>{role ? `אחראי: ${role.name} · ` : ''}{t.due ? `יעד: ${t.due.slice(0, 10)} · ` : ''}{t.depends_on ? `תלויה ב־${t.depends_on}` : ''}</P>
        {t.status === 'failed' && t.actual_result ? <P style={{ color: C.danger }}>מה קרה: {t.actual_result}</P> : null}
      </Pressable>
      {expanded ? <TaskDetails t={t} run={run}>
        {t.details ? <P dim>{t.details}</P> : null}
        <Row style={{ flexWrap: 'wrap' }}>
          {t.status !== 'doing' && t.status !== 'done' ? <Button small title={t.status === 'paused' ? 'להמשיך' : 'להתחיל'} onPress={() => set('doing')} /> : null}
          {t.status === 'doing' ? <Button small kind="quiet" title="להשהות" onPress={() => set('paused')} /> : null}
          {t.status !== 'done' ? <Button small kind="quiet" title="הושלם" onPress={() => set('done')} /> : <Button small kind="quiet" title="לפתוח מחדש" onPress={() => set('todo')} />}
          {t.status !== 'blocked' && t.status !== 'done' ? <Button small kind="ghost" title="חסום" onPress={() => set('blocked')} /> : null}
          {t.status !== 'failed' && t.status !== 'done' ? <Button small kind="ghost" title="נכשלה" onPress={() => set('failed')} /> : null}
          {t.status !== 'cancelled' ? <Button small kind="ghost" title="ביטול" onPress={() => set('cancelled')} /> : null}
        </Row>
        <Row><P dim>עדיפות:</P>{[1, 2, 3].map((p) => <Chip key={p} text={PRI[p]} active={t.priority === p} onPress={() => run((db) => repo.updateTask(db, t.id, { priority: p }))} />)}</Row>
        <Row><Chip text="אבן דרך בפרויקט" active={!!t.milestone} onPress={() => run((db) => repo.updateTask(db, t.id, { milestone: t.milestone ? 0 : 1 }))} /></Row>
        <P dim>אחראי מהצוות:</P>
        <Row style={{ flexWrap: 'wrap' }}>
          <Chip text="ללא" active={!t.assignee} onPress={() => run((db) => repo.updateTask(db, t.id, { assignee: '' }))} />
          {ROLES.map((r) => <Chip key={r.id} text={r.name} active={t.assignee === r.id} onPress={() => run((db) => repo.updateTask(db, t.id, { assignee: r.id }))} />)}
        </Row>
        <Field label="תוצאה צפויה: מה אמור לצאת מהמשימה?" value={expected} onChangeText={setExpected} multiline />
        <Field label="תנאי הצלחה: מתי המשימה נחשבת גמורה?" value={crit} onChangeText={setCrit} multiline />
        <Field label="תוצאה בפועל: מה יצא, או למה נכשלה" value={actual} onChangeText={setActual} multiline />
        <Field label="קבצים מצורפים (שם או קישור בכל שורה)" value={files} onChangeText={setFiles} multiline />
        <Row>
          <Button small kind="quiet" title="שמירת הפרטים" disabled={!dirty} onPress={() => run((db) => repo.updateTask(db, t.id, { success_criteria: crit.trim(), expected_result: expected.trim(), actual_result: actual.trim(), files: files.trim() }))} />
          <Button small kind="danger" title="מחיקה" onPress={async () => { if (await confirmAsk('מחיקת משימה', `למחוק את "${t.title}"? אי אפשר לבטל.`)) await run((db) => repo.deleteTask(db, t.id)); }} />
        </Row>
        <Row><View style={{ flex: 1 }}><Field value={sub} onChangeText={setSub} placeholder="תת־משימה חדשה" accessibilityLabel={`תת־משימה חדשה ל${t.title}`} /></View>
          <Button small title="הוספת תת־משימה" disabled={!sub.trim()} onPress={() => run(async (db) => { await repo.createTask(db, { title: sub.trim(), parent_id: t.id }); setSub(''); })} /></Row>
      </TaskDetails> : null}
    </View>
  );
}

/** The project's milestones, each with how far the tasks before it have come. */
function Milestones({ projectId }: { projectId: number }) {
  const [ms] = useData((db) => repo.projectMilestones(db, projectId), [projectId]);
  if (!ms) return null;
  if (!ms.length) return <P dim>אין עדיין אבני דרך. פותחים משימה ובוחרים "אבן דרך בפרויקט".</P>;
  return <View style={{ gap: 2 }}>
    <P dim>אבני דרך:</P>
    {ms.map((m) => <P key={m.task.id}>{m.reached ? '✓' : '🏁'} {m.task.title}{m.task.due ? ` · עד ${m.task.due.slice(0, 10)}` : ''}{m.totalBefore ? ` · ${m.doneBefore} מתוך ${m.totalBefore} משימות לפניה הושלמו` : ''}</P>)}
  </View>;
}

/** Subtasks and the task's activity log, loaded when a task is opened. */
function TaskDetails({ t, children }: { t: Task; run: (f: (db: any) => Promise<unknown>) => Promise<void>; children: React.ReactNode }) {
  const [d] = useData(async (db) => ({ subs: await repo.subtasks(db, t.id), log: await repo.taskLog(db, t.id) }), [t.id, t.updated_at]);
  return <View style={{ gap: 8 }}>
    {children}
    {d?.subs.length ? <View style={{ gap: 2 }}>
      <P dim>תת־משימות ({d.subs.filter((x) => x.status === 'done').length} מתוך {d.subs.length} הושלמו):</P>
      {d.subs.map((x) => <P key={x.id}>• #{x.id} {x.title} · {he(x.status)}</P>)}
    </View> : null}
    {d?.log.length ? <View style={{ gap: 2 }}>
      <P dim>יומן המשימה:</P>
      {d.log.map((l) => <P key={l.id} dim>{new Date(l.created_at).toLocaleString('he-IL')} · {l.text}</P>)}
    </View> : null}
  </View>;
}
