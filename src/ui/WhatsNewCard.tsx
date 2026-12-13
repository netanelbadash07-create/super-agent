import { notesBetween } from '../core/releaseNotes';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import Constants from 'expo-constants';
import { Card, P, Button, Badge } from './kit';
import { initServices } from '../core/services';
import * as repo from '../db/repo';

type News = Awaited<ReturnType<typeof repo.whatsNew>> & { since: string; newVersion: string | null; fromVersion?: string };

/** Shown by itself each time the app opens: what changed since the last visit, with nothing to type. */
export function WhatsNewCard() {
  const [n, setN] = useState<News | null>(null);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      const db = await initServices();
      const since = await repo.getSetting(db, 'last_visit', '');
      const lastVersion = await repo.getSetting(db, 'last_visit_version', '');
      const version = Constants.expoConfig?.version ?? '';
      await repo.setSetting(db, 'last_visit', new Date().toISOString());
      await repo.setSetting(db, 'last_visit_version', version);
      if (!since) return; // first open: nothing to compare with
      const news = await repo.whatsNew(db, since);
      if (alive) setN({ ...news, since, newVersion: lastVersion && lastVersion !== version ? version : null, fromVersion: lastVersion });
    })().catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!n || hidden) return null;
  const lines: string[] = [];
  if (n.newVersion) { lines.push(`הותקנה גרסה חדשה: ${n.newVersion}.`); lines.push(...notesBetween(n.fromVersion ?? '0', n.newVersion)); }
  if (n.pending.length) lines.push(`${n.pending.length} פעולות מחכות לאישור שלך: ${n.pending.slice(0, 3).map((a) => a.summary).join('; ')}.`);
  if (n.runsDone.length) lines.push(`הסוכן סיים ${n.runsDone.length} משימות: ${n.runsDone.slice(0, 3).map((r) => r.goal.slice(0, 50)).join('; ')}.`);
  if (n.runsFailed.length) lines.push(`${n.runsFailed.length} משימות של הסוכן נכשלו: ${n.runsFailed.slice(0, 2).map((r) => r.goal.slice(0, 50)).join('; ')}.`);
  if (n.done.length) lines.push(`הושלמו ${n.done.length} משימות ברשימה: ${n.done.slice(0, 3).map((t) => t.title).join(', ')}.`);
  if (n.failedTasks.length) lines.push(`${n.failedTasks.length} משימות סומנו כנכשלו: ${n.failedTasks.slice(0, 3).map((t) => t.title).join(', ')}.`);
  if (n.docs.length) lines.push(`נוצרו ${n.docs.length} מסמכים: ${n.docs.slice(0, 3).map((d) => d.title).join(', ')}.`);
  if (n.builds.length) lines.push(`בסטודיו: ${n.builds.map((b) => `${b.name} (${b.status === 'ready' ? 'מוכנה' : b.status === 'failed' ? 'נכשלה' : 'בעבודה'})`).join(', ')}.`);
  const other = n.activity.filter((a) => ['night', 'cloud', 'automation', 'backup'].includes(a.kind)).slice(0, 3);
  for (const a of other) lines.push(a.text);
  return (
    <Card title="מה חדש מאז הביקור הקודם" right={<Badge text={new Date(n.since).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} />}>
      {lines.length ? lines.map((l, i) => <P key={i}>• {l}</P>) : <P dim>שום דבר לא השתנה מאז שנכנסת בפעם הקודמת.</P>}
      <View><Button small kind="quiet" title="הבנתי" onPress={() => setHidden(true)} /></View>
    </Card>
  );
}
