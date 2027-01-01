import React from 'react';
import { View, Text } from 'react-native';
import { router } from 'expo-router';
import { Screen, H1, H2, P, Card, Button, Badge, Row, Empty, he, statusTone, LoadState } from '../../src/ui/kit';
import { C } from '../../src/ui/theme';
import { useData } from '../../src/ui/useData';
import * as repo from '../../src/db/repo';
import { loadSettings, hasAi, MAX_DAILY_MODEL_GENERATIONS } from '../../src/core/services';
import { CAPABILITIES } from '../../src/core/capabilities';
import { MorningReportCard, NightQueue } from '../../src/ui/NightCards';
import { StopCard } from '../../src/ui/StopCard';
import { WhatsNewCard } from '../../src/ui/WhatsNewCard';
import { FirstMinuteCard } from '../../src/ui/FirstMinuteCard';
import { providerInfo } from '../../src/ai/providers';

export default function Home() {
  const [d, reload_d, err_d] = useData(async (db) => {
    const s = await loadSettings();
    const [approvals, jobs, runs, activity, tasks, ai, dailyGenerations] = await Promise.all([
      repo.listApprovals(db, 'pending'), repo.listJobs(db, 20), repo.listRuns(db, 10), repo.listActivity(db, 8),
      repo.listTasks(db, { status: 'open' }), repo.aiStatsToday(db), repo.dailyGenerationUsage(db),
    ]);
    return { s, approvals, jobs, runs, activity, tasks, ai, dailyGenerations };
  }, [], 4000);
  if (!d) return <Screen><LoadState error={err_d} onRetry={reload_d} /></Screen>;
  const running = d.jobs.filter((j) => j.status === 'running' || j.status === 'queued');
  const failed = d.jobs.filter((j) => j.status === 'failed').slice(0, 3);
  const activeRuns = d.runs.filter((r) => r.status === 'running');
  const attention = (hasAi(d.s) ? 0 : 1) + d.approvals.length + failed.length;
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'בוקר טוב' : hour < 18 ? 'צהריים טובים' : 'ערב טוב';

  return (
    <Screen>
      <H1>{greet}</H1>
      <P dim>SUPER AGENT · השותף האישי שמתכנן, בונה ומבצע</P>

      <FirstMinuteCard hasModel={hasAi(d.s)} />

      <WhatsNewCard />

      <Card title="דורש תשומת לב" right={<Badge text={String(attention)} tone={attention ? 'warn' : 'good'} />}>
        {!hasAi(d.s) && <View style={{ gap: 8 }}><P>כדי שהסוכן יעבוד צריך לחבר מודל. Gemini חינמי, ובמנהל המודלים יש עוד ספקים.</P><Button small title="להגדרות" onPress={() => router.push('/settings')} /></View>}
        {d.approvals.map((a) => (
          <Row key={a.id} style={{ justifyContent: 'space-between' }}>
            <P style={{ flex: 1 }}>ממתין לאישורך: {a.summary}</P>
            <Button small kind="quiet" title="לאישורים" onPress={() => router.push('/control')} />
          </Row>
        ))}
        {failed.map((j) => <P key={j.id}>עבודה #{j.id} נכשלה: {j.error}</P>)}
        {attention === 0 && <P dim>אין כרגע משהו שמחכה לך.</P>}
      </Card>

      <MorningReportCard />

      <Card title="קורה עכשיו">
        {running.length === 0 && activeRuns.length === 0 ? <P dim>שום דבר לא רץ כרגע.</P> : null}
        {activeRuns.map((r) => <Row key={`r${r.id}`}><Badge text="הסוכן עובד" tone="info" /><P style={{ flex: 1 }}>{r.goal.slice(0, 80)}</P></Row>)}
        {running.map((j) => <Row key={j.id}><Badge text={he(j.status)} tone={statusTone(j.status)} /><P style={{ flex: 1 }}>{j.type === 'builder_build' ? 'בניית אפליקציה' : 'שינוי באפליקציה'} #{j.ref_id}: {j.log.trim().split('\n').pop()?.replace(/^\[[^\]]*\]\s*/, '')}</P></Row>)}
      </Card>

      <Row>
        <View style={{ flex: 1 }}><Button title="משימה חדשה לסוכן" onPress={() => router.push('/chat')} /></View>
        <View style={{ flex: 1 }}><Button kind="ghost" title="לבנות אפליקציה" onPress={() => router.push('/studio')} /></View>
      </Row>

      <StopCard />

      <NightQueue compact />

      <Card title="הושלם לאחרונה">
        {d.activity.length === 0 ? <P dim>עדיין אין פעילות.</P> : d.activity.map((a) => <P key={a.id} dim>• {a.text}</P>)}
      </Card>

      <Card title="משימות פתוחות" right={<Badge text={String(d.tasks.length)} />}>
        {d.tasks.slice(0, 5).map((t) => <Row key={t.id}><Badge text={he(t.status)} tone={statusTone(t.status)} /><P style={{ flex: 1 }}>{t.title}</P></Row>)}
        {d.tasks.length === 0 && <P dim>אין משימות פתוחות.</P>}
      </Card>

      <Card title="מנוע ה־AI היום">
        <P dim>{d.ai.total} בקשות, {d.ai.ok} הצליחו{d.ai.avgLatency ? `, זמן תגובה ממוצע ${(d.ai.avgLatency / 1000).toFixed(1)} שניות` : ''}.</P>
        <P dim>ספק ראשי: {providerInfo(d.s.primary)?.name ?? d.s.primary} · ספקים פעילים: {d.s.providers.filter((p) => p.enabled).map((p) => providerInfo(p.id)?.name ?? p.id).join(', ') || 'אין'}.</P>
        <P dim>מכסה פנימית יומית: {d.dailyGenerations}/{MAX_DAILY_MODEL_GENERATIONS} יצירות מודל. זו אינה תקרת עלות: חיוב חשבון הספק לא אומת.</P>
      </Card>

      <H2>מה עובד עכשיו, בכנות</H2>
      {CAPABILITIES.map((c) => (
        <Card key={c.name}>
          <Row style={{ justifyContent: 'space-between' }}><Text style={{ color: C.text, fontWeight: '700', fontSize: 15, flex: 1 }}>{c.name}</Text><Badge text={c.status} tone={c.tone} /></Row>
          <P dim>{c.note}</P>
        </Card>
      ))}
    </Screen>
  );
}
