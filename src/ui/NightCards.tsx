import React, { useState } from 'react';
import { View } from 'react-native';
import { Card, P, Button, Field, Badge, Row, Empty, he, statusTone, LoadState } from './kit';
import { C } from './theme';
import { useData } from './useData';
import { cachedMorningReport, cloudOverview, getCloud, syncCloud, cloudSetup } from '../core/cloud';
import { enqueueNight, cancelCloudJob, cloudApprovals, decideCloudApproval } from '../cloud/night';
import { CloudError } from '../cloud/client';
import { router } from 'expo-router';

/** Home: this morning's report from the cloud. */
export function MorningReportCard() {
  const [rep] = useData(() => cachedMorningReport(), [], 60000);
  if (!rep) return null;
  const lines = rep.content.split('\n').filter((l) => l.trim() && !l.startsWith('# '));
  return (
    <Card title={`דוח בוקר · ${rep.day}`} right={<Badge text={`${rep.stats.done ?? 0} הושלמו`} tone="good" />}>
      {lines.slice(0, 14).map((l, i) => l.startsWith('## ') ? <P key={i} style={{ fontWeight: '700', marginTop: 4 }}>{l.slice(3)}</P> : <P key={i} dim={l.startsWith('- ')}>{l.startsWith('- ') ? `• ${l.slice(2)}` : l}</P>)}
    </Card>
  );
}

/** Send a job to the night queue and follow it. */
export function NightQueue({ compact = false }: { compact?: boolean }) {
  const [goal, setGoal] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [d, reload, err_d] = useData(async () => {
    const s = await cloudSetup();
    if (!s.enabled) return { on: false, jobs: [], approvals: [], error: null as string | null };
    const ov = await cloudOverview();
    const c = await getCloud();
    const approvals = c && !ov.error ? (await cloudApprovals(c).catch(() => [])).filter((a) => a.status === 'pending') : [];
    return { on: true, jobs: ov.jobs, approvals, error: ov.error };
  }, [], 30000);
  if (!d) return <Card title="עבודת לילה"><LoadState error={err_d} onRetry={reload} /></Card>;
  if (!d.on) return (
    <Card title="עבודת לילה" right={<Badge text="הענן כבוי" />}>
      <P dim>אפשר להשאיר לסוכן עבודה ארוכה שתרוץ בלילה בענן, גם כשהטלפון סגור, ולקבל דוח בבוקר. קודם מחברים את הענן בהגדרות.</P>
      <Button small kind="quiet" title="להגדרות הענן" onPress={() => router.push('/settings')} />
    </Card>
  );
  const send = async (now: boolean) => {
    setBusy(true); setMsg(null);
    try {
      const c = await getCloud();
      if (!c) throw new CloudError('config', '', 'הענן לא מחובר.');
      const id = await enqueueNight(c, goal.trim(), { now });
      setGoal(''); setMsg({ ok: true, text: now ? `נשלח לענן (#${id}) ויתחיל תוך כרבע שעה.` : `נכנס לתור הלילה (#${id}) ויתחיל מ־22:00.` });
    } catch (e) { setMsg({ ok: false, text: e instanceof CloudError ? e.hebrew : String(e) }); }
    finally { setBusy(false); reload(); }
  };
  const jobs = compact ? d.jobs.filter((j) => j.status === 'queued' || j.status === 'running').slice(0, 3) : d.jobs;
  return (
    <Card title="עבודת לילה בענן" right={<Badge text={`${d.jobs.filter((j) => j.status === 'queued' || j.status === 'running').length} בתור`} tone="info" />}>
      {d.error ? <P style={{ color: C.warning }}>{d.error}</P> : null}
      <Field label="מה לעשות בלילה?" value={goal} onChangeText={setGoal} placeholder="למשל: לחקור 5 מתחרים ולכתוב טבלת השוואה" multiline />
      <Row>
        <Button small title="לתור הלילה" busy={busy} disabled={!goal.trim()} onPress={() => send(false)} />
        <Button small kind="quiet" title="להתחיל עכשיו" disabled={busy || !goal.trim()} onPress={() => send(true)} />
      </Row>
      {msg ? <P style={{ color: msg.ok ? C.success : C.danger }}>{msg.text}</P> : null}
      {d.approvals.map((a) => (
        <View key={`a${a.id}`} style={{ gap: 4, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 6 }}>
          <Row><Badge text="מחכה לאישור" tone="warn" /><P style={{ flex: 1 }}>{a.action}</P></Row>
          {a.detail ? <P dim>{a.detail}</P> : null}
          <Row>
            <Button small title="לבצע עם הסוכן" onPress={async () => { const c = await getCloud(); if (c) await decideCloudApproval(c, a.id, true); reload(); router.push({ pathname: '/chat', params: { prompt: `${a.action}. ${a.detail}` } }); }} />
            <Button small kind="ghost" title="לדחות" onPress={async () => { const c = await getCloud(); if (c) await decideCloudApproval(c, a.id, false); reload(); }} />
          </Row>
          <P dim>בלילה לא בוצע כלום כלפי חוץ. "לבצע עם הסוכן" פותח את הצ׳אט עם הבקשה, וכל פעולה חיצונית עדיין תבקש את אישורך.</P>
        </View>
      ))}
      {jobs.length === 0 ? <Empty text={compact ? 'אין עבודות בתור.' : 'עוד לא נשלחו עבודות לענן.'} /> : jobs.map((j) => (
        <View key={j.id} style={{ gap: 2, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 6 }}>
          <Row><Badge text={he(j.status)} tone={statusTone(j.status)} /><P style={{ flex: 1 }}>#{j.id} {j.title}</P></Row>
          <P dim>{j.status === 'queued' && new Date(j.run_after) > new Date() ? `יתחיל ב־${new Date(j.run_after).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })} · ` : ''}{j.log[0] ?? ''}</P>
          {j.status === 'done' && j.result?.summary ? <P dim>תוצאה: {j.result.summary} (נשמר כמסמך באפליקציה)</P> : null}
          {j.status === 'failed' ? <P style={{ color: C.danger }}>{j.error === 'no_ai_key' ? 'חסר מפתח Gemini לעבודת לילה: מפעילים בהגדרות הענן.' : j.error}</P> : null}
          {(j.status === 'queued' || j.status === 'running') && !compact ? <Button small kind="danger" title="ביטול" onPress={async () => { const c = await getCloud(); if (c) await cancelCloudJob(c, j.id); reload(); }} /> : null}
        </View>
      ))}
      {!compact ? <Button small kind="ghost" title="לרענן מהענן" onPress={async () => { await syncCloud(); reload(); }} /> : null}
    </Card>
  );
}
