import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Card, P, Badge, Row, Button, he, statusTone } from './kit';
import { C } from './theme';
import { useData } from './useData';
import * as repo from '../db/repo';
import { TOOL_MAP } from '../agent/tools';
import { cancelRun } from '../agent/agent';
import { initServices } from '../core/services';
import { ApprovalCard } from './ApprovalCard';
import { emitChange } from '../core/bus';
import { providerInfo } from '../ai/providers';
import { resumeAgentRun } from '../core/actions';
import { MAX_AGENT_GENERATIONS_PER_RUN } from '../agent/agent';
import { builderProjectIdsFromSteps } from '../core/chatBuild';
import { ChatBuildCard } from './ChatBuildCard';

/** Shows what the agent planned, did, verified and is waiting for, for one run. */
export function RunCard({ runId }: { runId: number }) {
  const [open, setOpen] = useState(false);
  const [d] = useData(async (db) => {
    const run = await repo.getRun(db, runId);
    const steps = await repo.listSteps(db, runId);
    const approvals = (await repo.listApprovals(db)).filter((a) => a.run_id === runId);
    const ai = run ? await repo.aiCallsBetween(db, run.created_at, new Date(Math.max(Date.now(), Date.parse(run.updated_at))).toISOString()) : null;
    return { run, steps, approvals, ai };
  }, [runId], 1500);
  if (!d?.run) return null;
  const plan: { title: string; status: string; note: string }[] = JSON.parse(d.run.plan || '[]');
  const toolSteps = d.steps.filter((s) => s.kind !== 'answer');
  const pending = d.approvals.filter((a) => a.status === 'pending');

  return (
    <Card style={{ backgroundColor: C.surface2, padding: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Badge text={he(d.run.status)} tone={statusTone(d.run.status)} />
        <Pressable onPress={() => setOpen(!open)} accessibilityRole="button"><Text style={{ color: C.accent, fontSize: 14 }}>{open ? 'הסתר פרטים' : `פרטים (${toolSteps.length} צעדים)`}</Text></Pressable>
      </Row>
      <P dim>יצירות מודל בריצה: {d.run.ai_generations}/{MAX_AGENT_GENERATIONS_PER_RUN} · מונה שימוש, לא תקרת חיוב כספית</P>
      {d.ai?.answered.length ? <P dim>ענה: {d.ai.answered.map((x) => { const [pv, m] = x.split('|'); return `${providerInfo(pv)?.name ?? pv} · ${m}`; }).join(', ')}{d.ai.failed ? ` · ${d.ai.failed} ניסיונות נכשלו והאפליקציה עברה למודל הבא` : ''}</P> : null}
      {plan.length > 0 && (
        <View style={{ gap: 2 }}>
          {plan.map((p, i) => <P key={i} dim={p.status === 'pending'}>{p.status === 'done' ? '✓' : p.status === 'failed' ? '✗' : p.status === 'in_progress' ? '◐' : '○'} {p.title}</P>)}
        </View>
      )}
      {open && toolSteps.map((s) => (
        <View key={s.id} style={{ borderTopWidth: 1, borderTopColor: C.border, paddingTop: 6 }}>
          <Row>
            <Text style={{ color: s.ok ? (s.verified ? C.success : C.warning) : C.danger, fontWeight: '700' }}>
              {s.kind === 'approval' ? '⏸' : s.ok ? (s.verified ? '✓ אומת' : '• בוצע, לא אומת') : '✗ נכשל'}
            </Text>
            <Text style={{ color: C.text, fontWeight: '600' }}>{TOOL_MAP[s.tool ?? '']?.label ?? s.tool ?? s.kind}</Text>
          </Row>
          <P dim>{s.output.slice(0, 300)}</P>
        </View>
      ))}
      {builderProjectIdsFromSteps(d.steps).map((id) => <ChatBuildCard key={id} projectId={id} />)}
      {pending.map((a) => <ApprovalCard key={a.id} a={a} />)}
      {(d.run.status === 'running' || d.run.status === 'waiting_approval') && (
        <Button small kind="quiet" title="לעצור את המשימה" onPress={async () => { await cancelRun(await initServices(), runId); emitChange(); }} />
      )}
      {d.run.status === 'failed' && pending.length === 0 ? (
        d.run.ai_generations < MAX_AGENT_GENERATIONS_PER_RUN
          ? <Button small title="לחדש מהנקודה השמורה" onPress={async () => { await resumeAgentRun(runId); emitChange(); }} />
          : <Button small title={`להמשיך מהנקודה השמורה (עוד ${MAX_AGENT_GENERATIONS_PER_RUN} יצירות)`} onPress={async () => { await resumeAgentRun(runId, { renew: true }); emitChange(); }} />
      ) : null}
      {d.run.error && d.run.status === 'failed' ? <P style={{ color: C.danger }}>{d.run.error}</P> : null}
    </Card>
  );
}
