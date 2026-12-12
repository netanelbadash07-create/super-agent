import React, { useState } from 'react';
import { Card, P, Button, Badge, Row } from './kit';
import { C } from './theme';
import { initServices, loadSettings, engine } from '../core/services';
import { systemCheck, checkSummary, type CheckItem } from '../core/systemCheck';
import { cloudOverview, cloudSetup } from '../core/cloud';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

/** "בדיקת מערכת": checks everything the app relies on, right now. */
export function SystemCheckCard() {
  const [items, setItems] = useState<CheckItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const s = await loadSettings();
      setItems(await systemCheck(await initServices(), {
        hasAiKey: !!s.apiKey,
        pingAi: async () => { const t0 = Date.now(); const r = await engine().generate({ contents: [{ role: 'user', parts: [{ text: 'ענה במילה אחת: תקין' }] }], maxOutputTokens: 20 }); return `${r.model} ענה תוך ${((Date.now() - t0) / 1000).toFixed(1)} שניות`; },
        cloud: async () => { if (!(await cloudSetup()).enabled) return null; const o = await cloudOverview(); if (o.error) throw Object.assign(new Error(o.error), { hebrew: o.error }); return `${o.status?.records ?? 0} רשומות בענן, ${o.status?.jobs_queued ?? 0} עבודות בתור`; },
        notifications: Platform.OS === 'web' ? undefined : async () => (await Notifications.getPermissionsAsync()).granted,
      }));
    } finally { setBusy(false); }
  };
  return (
    <Card title="בדיקת מערכת" right={items ? <Badge text={checkSummary(items)} tone={items.some((i) => i.ok === false) ? 'bad' : 'good'} /> : undefined}>
      <P dim>בודק עכשיו את מסד הנתונים, מנוע ה־AI, הענן, החיבורים, העבודות ברקע וההתראות.</P>
      <Button small title={items ? 'לבדוק שוב' : 'להריץ בדיקת מערכת'} busy={busy} onPress={run} />
      {items?.map((i) => (
        <Row key={i.name} style={{ justifyContent: 'space-between' }}>
          <P style={{ flex: 1 }}>{i.ok === true ? '✓' : i.ok === false ? '✗' : '○'} {i.name}</P>
          <P dim style={{ flex: 1.4, color: i.ok === false ? C.danger : C.textDim }}>{i.detail}</P>
        </Row>
      ))}
    </Card>
  );
}
