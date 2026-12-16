import React, { useState } from 'react';
import { Card, P, Button, Badge, Row } from './kit';
import { C } from './theme';
import { initServices, loadSettings, engine, hasAi } from '../core/services';
import { systemCheck, checkSummary, type CheckItem } from '../core/systemCheck';
import { cloudOverview, cloudSetup, connectCloud, syncCloud } from '../core/cloud';
import { diagnoseNetwork, providerInfo } from '../ai/providers';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { device } from '../agent/deviceImpl';

/** "בדיקת מערכת": checks everything the app relies on, right now. */
export function SystemCheckCard() {
  const [items, setItems] = useState<CheckItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const s = await loadSettings();
      setItems(await systemCheck(await initServices(), {
        hasAiKey: hasAi(s),
        pingAi: async () => {
          const t0 = Date.now();
          try {
            const r = await engine().generate({ contents: [{ role: 'user', parts: [{ text: 'ענה במילה אחת: תקין' }] }], maxOutputTokens: 20 });
            return `${r.model} ענה תוך ${((Date.now() - t0) / 1000).toFixed(1)} שניות`;
          } catch (e: any) {
            if (e?.kind === 'network' || e?.kind === 'timeout') e.network = await diagnoseNetwork(providerInfo(s.primary)?.baseUrl ?? 'https://generativelanguage.googleapis.com');
            throw e;
          }
        },
        cloud: async () => { if (!(await cloudSetup()).enabled) return null; const o = await cloudOverview(); if (o.error) throw Object.assign(new Error(o.error), { hebrew: o.error }); return `${o.status?.records ?? 0} רשומות בענן, ${o.status?.jobs_queued ?? 0} עבודות בתור`; },
        phone: Platform.OS === 'android' ? () => ({ present: !!device.control?.available, enabled: !!device.control?.enabled() }) : undefined,
        notifications: Platform.OS === 'web' ? undefined : async () => (await Notifications.getPermissionsAsync()).granted,
      }));
    } finally { setBusy(false); }
  };
  const [cloudMsg, setCloudMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const connect = async () => {
    setBusy(true); setCloudMsg(null);
    try {
      const cs = await cloudSetup();
      const m = await connectCloud(cs.url, cs.anonKey);
      const r = await syncCloud();
      setCloudMsg({ ok: true, text: `${m}${r ? ` סונכרנו ${r.pushed} רשומות.` : ''}` });
    } catch (e: any) {
      const cs = await cloudSetup();
      const net = e?.kind === 'network' ? ` ${await diagnoseNetwork(cs.url)}` : '';
      setCloudMsg({ ok: false, text: `${e?.hebrew ?? e?.message ?? String(e)}${net}` });
    } finally { setBusy(false); }
    run();
  };
  const cloudOff = items?.some((i) => i.name === 'ענן Supabase' && i.ok === null);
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
      {cloudOff ? <Button small kind="quiet" title="לחבר את הענן עכשיו" busy={busy} onPress={connect} /> : null}
      {cloudMsg ? <P selectable style={{ color: cloudMsg.ok ? C.success : C.danger }}>{cloudMsg.text}</P> : null}
    </Card>
  );
}
