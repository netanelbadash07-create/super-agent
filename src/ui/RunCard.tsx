import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Card, P, Badge, Row, Button, he, statusTone } from './kit';
import { C } from './theme';
import { useData } from './useData';
import * as repo from '../db/repo';
import { TOOL_MAP } from '../agent/tools';
import { cancelRun } from '../agent/agent';
import { initServices } from '../core/services';
import { resolveApproval } from '../core/actions';
import { emitChange } from '../core/bus';

/** Shows what the agent planned, did, verified and is waiting for, for one run. */
export function RunCard({ runId }: { runId: number }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [d] = useData(async (db) => {
    const run = await repo.getRun(db, runId);
    const steps = await repo.listSteps(db, runId);
    const approvals = (await repo.listApprovals(db)).filter((a) => a.run_id === runId);
    return { run, steps, approvals };
  }, [runId], 1500);
  if (!d?.run) return null;
  const plan: { title: string; status: string; note: string }[] = JSON.parse(d.run.plan || '[]');
  const toolSteps = d.steps.filter((s) => s.kind !== 'answer');
  const pending = d.approvals.filter((a) => a.status === 'pending');

  const decide = async (id: number, ok: boolean) => {
    setBusy(id);
    try {
      await resolveApproval(id, ok);
    } finally { setBusy(null); emitChange(); }
  };

  return (
    <Card style={{ backgroundColor: C.surface2, padding: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Badge text={he(d.run.status)} tone={statusTone(d.run.status)} />
        <Pressable onPress={() => setOpen(!open)} accessibilityRole="button"><Text style={{ color: C.accent, fontSize: 14 }}>{open ? 'הסתר פרטים' : `פרטים (${toolSteps.length} צעדים)`}</Text></Pressable>
      </Row>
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
      {pending.map((a) => (
        <View key={a.id} style={{ gap: 8, borderWidth: 1, borderColor: C.warning, borderRadius: 12, padding: 10 }}>
          <P>ממתין לאישורך: {a.summary}</P>
          <Row>
            <View style={{ flex: 1 }}><Button small title="לאשר" busy={busy === a.id} onPress={() => decide(a.id, true)} /></View>
            <View style={{ flex: 1 }}><Button small kind="ghost" title="לא לבצע" onPress={() => decide(a.id, false)} /></View>
          </Row>
        </View>
      ))}
      {(d.run.status === 'running' || d.run.status === 'waiting_approval') && (
        <Button small kind="quiet" title="לעצור את המשימה" onPress={async () => { await cancelRun(await initServices(), runId); emitChange(); }} />
      )}
      {d.run.error && d.run.status === 'failed' ? <P style={{ color: C.danger }}>{d.run.error}</P> : null}
    </Card>
  );
}
