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
import type { Task, TaskStatus } from '../db/types';

const PRI = ['', 'דחוף', 'רגיל', 'נמוך'];

/** Projects with progress reports, and tasks with owner role, success criteria, pause/resume and stuck detection. */
export function TasksPanel() {
  const [project, setProject] = useState<number | null>(null);
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [title, setTitle] = useState('');
  const [pname, setPname] = useState('');
  const [pgoal, setPgoal] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [d, reload_d, err_d] = useData(async (db) => {
    const projects = await repo.listProjects(db);
    const reports = await Promise.all(projects.map(async (p) => ({ p, r: await repo.projectReport(db, p.id) })));
    return { reports, tasks: await repo.listTasks(db, project != null ? { project_id: project } : {}), stuck: await repo.stuckTasks(db) };
  }, [project]);
  const run = async (f: (db: Awaited<ReturnType<typeof initServices>>) => Promise<unknown>) => {
    setErr(null);
    try { await f(await initServices()); } catch (e: any) { setErr(String(e?.message ?? e)); }
    emitChange();
  };
  if (!d) return <LoadState error={err_d} onRetry={reload_d} />;
  const tasks = filter === 'open' ? d.tasks.filter((t) => t.status !== 'done' && t.status !== 'cancelled') : d.tasks;
  return <>
    <Card title="פרויקטים">
      {d.reports.length === 0 ? <Empty text="עוד אין פרויקטים." /> : d.reports.map(({ p, r }) => (
        <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`פרויקט ${p.name}, ${r.percent} אחוז הושלם`} onPress={() => setProject(project === p.id ? null : p.id)}
          style={{ gap: 4, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}><P style={{ fontWeight: '700', flex: 1 }}>{p.name}</P><Badge text={`${r.percent}%`} tone={r.percent === 100 ? 'good' : 'info'} /></Row>
          {p.goal ? <P dim>מטרה: {p.goal}</P> : null}
          <View style={{ height: 6, backgroundColor: C.surface2, borderRadius: 3, overflow: 'hidden' }}><View style={{ width: `${r.percent}%`, height: 6, backgroundColor: C.accent }} /></View>
          <P dim>{r.done} מתוך {r.total} הושלמו{r.stuck.length ? ` · ${r.stuck.length} תקועות` : ''}{project === p.id ? ' · מסונן לפי הפרויקט' : ''}</P>
        </Pressable>
      ))}
      <Field label="פרויקט חדש" value={pname} onChangeText={setPname} placeholder="שם הפרויקט" />
      <Field value={pgoal} onChangeText={setPgoal} placeholder="מטרה (לא חובה)" accessibilityLabel="מטרת הפרויקט" />
      <Button small title="יצירת פרויקט" disabled={!pname.trim()} onPress={() => run(async (db) => { await repo.createProject(db, pname.trim(), pgoal.trim()); setPname(''); setPgoal(''); })} />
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
  const set = (status: TaskStatus) => run((db) => repo.updateTask(db, t.id, { status }));
  const role = t.assignee ? roleById(t.assignee) : null;
  return (
    <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${t.title}, ${he(t.status)}, לפרטים`} onPress={onToggle}>
        <Row style={{ justifyContent: 'space-between' }}>
          <P style={{ flex: 1 }}>{t.priority === 1 ? '🔴 ' : ''}{t.title}</P>
          <Badge text={he(t.status)} tone={statusTone(t.status)} />
        </Row>
        <P dim>{role ? `אחראי: ${role.name} · ` : ''}{t.due ? `יעד: ${t.due.slice(0, 10)} · ` : ''}{t.depends_on ? `תלויה ב־${t.depends_on}` : ''}</P>
      </Pressable>
      {expanded ? <View style={{ gap: 8 }}>
        {t.details ? <P dim>{t.details}</P> : null}
        <Row>
          {t.status !== 'doing' && t.status !== 'done' ? <Button small title={t.status === 'paused' ? 'להמשיך' : 'להתחיל'} onPress={() => set('doing')} /> : null}
          {t.status === 'doing' ? <Button small kind="quiet" title="להשהות" onPress={() => set('paused')} /> : null}
          {t.status !== 'done' ? <Button small kind="quiet" title="הושלם" onPress={() => set('done')} /> : <Button small kind="quiet" title="לפתוח מחדש" onPress={() => set('todo')} />}
          {t.status !== 'blocked' && t.status !== 'done' ? <Button small kind="ghost" title="חסום" onPress={() => set('blocked')} /> : null}
          {t.status !== 'cancelled' ? <Button small kind="ghost" title="ביטול" onPress={() => set('cancelled')} /> : null}
        </Row>
        <Row><P dim>עדיפות:</P>{[1, 2, 3].map((p) => <Chip key={p} text={PRI[p]} active={t.priority === p} onPress={() => run((db) => repo.updateTask(db, t.id, { priority: p }))} />)}</Row>
        <P dim>אחראי מהצוות:</P>
        <Row>
          <Chip text="ללא" active={!t.assignee} onPress={() => run((db) => repo.updateTask(db, t.id, { assignee: '' }))} />
          {ROLES.map((r) => <Chip key={r.id} text={r.name} active={t.assignee === r.id} onPress={() => run((db) => repo.updateTask(db, t.id, { assignee: r.id }))} />)}
        </Row>
        <Field label="תנאי הצלחה: מתי המשימה נחשבת גמורה?" value={crit} onChangeText={setCrit} multiline />
        <Row>
          <Button small kind="quiet" title="שמירת תנאי הצלחה" disabled={crit === t.success_criteria} onPress={() => run((db) => repo.updateTask(db, t.id, { success_criteria: crit.trim() }))} />
          <Button small kind="danger" title="מחיקה" onPress={async () => { if (await confirmAsk('מחיקת משימה', `למחוק את "${t.title}"? אי אפשר לבטל.`)) await run((db) => repo.deleteTask(db, t.id)); }} />
        </Row>
      </View> : null}
    </View>
  );
}
