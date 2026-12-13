import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { Card, P, Button, Field, Badge, Row, Empty, LoadState } from './kit';
import { C } from './theme';
import { useData } from './useData';
import * as repo from '../db/repo';
import { initServices, loadSettings, hasAi } from '../core/services';
import { providerInfo } from '../ai/providers';
import { SERVICES, testConnection, disconnect, type ServiceId } from '../core/connections';
import { tokenStore } from '../core/tokenStore';
import { cloudSetup } from '../core/cloud';
import { emitChange } from '../core/bus';
import { router } from 'expo-router';

/** Status, test and disconnect for every connection. */
export function ConnectionsPanel() {
  const [d, reload_d, err_d] = useData(async (db) => ({ s: await loadSettings(), conns: await repo.listConnections(db), cloud: await cloudSetup() }));
  if (!d) return <LoadState error={err_d} onRetry={reload_d} />;
  return <>
    <Card title="מנוע ה־AI" right={<Badge text={hasAi(d.s) ? `מחובר: ${providerInfo(d.s.primary)?.name ?? ''}` : 'לא מחובר'} tone={hasAi(d.s) ? 'good' : 'bad'} />}>
      <P dim>Gemini, Groq, OpenRouter, Mistral, Ollama, OpenAI או Anthropic. מחברים ובודקים במנהל המודלים בהגדרות. המפתחות שמורים מוצפנים בטלפון.</P>
      <Button small kind="quiet" title="למנהל המודלים" onPress={() => router.push('/settings')} />
    </Card>
    <Card title="ענן Supabase" right={<Badge text={d.cloud.enabled && d.cloud.connected ? 'מחובר' : 'כבוי'} tone={d.cloud.enabled ? 'good' : 'neutral'} />}>
      <P dim>גיבוי, סנכרון, עבודת לילה ודוח בוקר. מנהלים בהגדרות.</P>
      <Button small kind="quiet" title="להגדרות הענן" onPress={() => router.push('/settings')} />
    </Card>
    {SERVICES.map((s) => <ServiceCard key={s.id} id={s.id} conn={d.conns.find((c) => c.service === s.id)} />)}
    <Card title="Gmail, יומן Google ו־Drive" right={<Badge text="לא זמין עדיין" tone="warn" />}>
      <P dim>חיבור ישיר לחשבון Google דורש רישום אפליקציה אצל Google (OAuth) עם בדיקת אבטחה שלהם. בינתיים הסוכן מכין מייל באפליקציית המייל, פותח את היומן עם אירוע מוכן ומשתף קבצים ל־Drive, ואת מאשרת ושולחת.</P>
    </Card>
  </>;
}

function ServiceCard({ id, conn }: { id: ServiceId; conn?: { status: string; account: string; last_check: string | null; last_error: string | null } }) {
  const s = SERVICES.find((x) => x.id === id)!;
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const status = conn?.status ?? 'disconnected';
  const check = async (save: boolean) => {
    setBusy(true); setMsg(null);
    try {
      if (save) { await tokenStore.set(id, token.trim()); setToken(''); }
      const acc = await testConnection(await initServices(), tokenStore, id);
      setMsg({ ok: true, text: `מחובר בתור ${acc}.` });
    } catch (e: any) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); emitChange(); }
  };
  return (
    <Card title={s.name} right={<Badge text={status === 'connected' ? `מחובר · ${conn?.account}` : status === 'error' ? 'שגיאה' : 'לא מחובר'} tone={status === 'connected' ? 'good' : status === 'error' ? 'bad' : 'neutral'} />}>
      <P dim>{s.how}</P>
      <Button small kind="ghost" title={`ליצירת token ב־${s.name}`} onPress={() => Linking.openURL(s.url)} />
      <Field label="Token" value={token} onChangeText={setToken} placeholder={s.placeholder} secureTextEntry autoCapitalize="none" autoCorrect={false} />
      <Row>
        <Button small title="שמירה ובדיקה" busy={busy} disabled={!token.trim()} onPress={() => check(true)} />
        {status !== 'disconnected' ? <Button small kind="quiet" title="בדיקה" disabled={busy} onPress={() => check(false)} /> : null}
        {status !== 'disconnected' ? <Button small kind="ghost" title="ניתוק" onPress={async () => { await disconnect(await initServices(), tokenStore, id); setMsg({ ok: true, text: 'נותק, וה־token נמחק מהטלפון.' }); emitChange(); }} /> : null}
      </Row>
      {conn?.last_check ? <P dim>בדיקה אחרונה: {new Date(conn.last_check).toLocaleString('he-IL')}{conn.last_error ? ` · ${conn.last_error}` : ''}</P> : null}
      {msg ? <P style={{ color: msg.ok ? C.success : C.danger }}>{msg.text}</P> : null}
      <View />
    </Card>
  );
}
