import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { Card, P, Button, Field, Badge, Row, Empty, LoadState } from './kit';
import { C } from './theme';
import { useData } from './useData';
import * as repo from '../db/repo';
import { initServices, loadSettings, hasAi, saveProvider } from '../core/services';
import { providerInfo } from '../ai/providers';
import { SERVICES, testConnection, disconnect, type ServiceId } from '../core/connections';
import { checkAllPublicConnectors, connectPublicConnectors, formatConnectorStatusLine, loadConnectorHealth, HEALTH_LABEL, healthTone, type ConnectorHealthEntry, type PublicConnectResult } from '../core/connectorHealth';
import { lastBackgroundRun } from '../core/backgroundTick';
import { tokenStore } from '../core/tokenStore';
import { cloudSetup } from '../core/cloud';
import { emitChange } from '../core/bus';
import { router } from 'expo-router';

/** Status, test and disconnect for every connection. */
export function ConnectionsPanel() {
  const [d, reload_d, err_d] = useData(async (db) => {
    const s = await loadSettings();
    const conns = await repo.listConnections(db);
    const cloud = await cloudSetup();
    const proven = await repo.freshProvenProviders(db);
    const usage = Object.fromEntries(await Promise.all(SERVICES.map(async (sv) => [sv.id, { summary: await repo.connectorUsageSummary(db, sv.id), recent: await repo.listConnectorUsage(db, sv.id, 5) }])));
    const health = await loadConnectorHealth(db);
    const bgLast = await lastBackgroundRun(db);
    return { s, conns, cloud, proven, usage, health, bgLast };
  });
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [connectingPublic, setConnectingPublic] = useState(false);
  const [publicResults, setPublicResults] = useState<PublicConnectResult[] | null>(null);
  if (!d) return <LoadState error={err_d} onRetry={reload_d} />;
  const aiActive = hasAi(d.s);
  const primaryProven = !!d.proven[d.s.primary];
  return <>
    <Card title="מנוע ה־AI" right={<Badge text={!aiActive ? 'לא מחובר' : primaryProven ? `פעיל: ${providerInfo(d.s.primary)?.name ?? ''}` : 'מוכן, טרם שימש'} tone={!aiActive ? 'bad' : primaryProven ? 'good' : 'info'} />}>
      <P dim>Gemini, Groq, OpenRouter, Cohere, Mistral, Ollama, OpenAI או Anthropic. מעבר אוטומטי רק לספק חינמי עם הוכחה חיה טרייה. המפתחות שמורים מוצפנים בטלפון.</P>
      {primaryProven ? <P dim>הוכחה חיה אחרונה ({providerInfo(d.s.primary)?.name}): {new Date(d.proven[d.s.primary].at).toLocaleString('he-IL')} · {(d.proven[d.s.primary].latencyMs / 1000).toFixed(1)} שניות</P> : null}
      <Button small kind="quiet" title="למנהל המודלים" onPress={() => router.push('/settings')} />
    </Card>
    <Card title="ענן Supabase" right={<Badge text={d.cloud.enabled && d.cloud.connected ? 'מחובר' : 'כבוי'} tone={d.cloud.enabled ? 'good' : 'neutral'} />}>
      <P dim>גיבוי, סנכרון, עבודת לילה ודוח בוקר. מנהלים בהגדרות.</P>
      <Button small kind="quiet" title="להגדרות הענן" onPress={() => router.push('/settings')} />
    </Card>
    <Card title="בדיקת תפקוד מחברים ציבוריים" right={<Badge text={d.health.entries.some((e) => e.status === 'blocked') ? 'יש חסומים' : d.health.entries.length ? 'נבדק' : 'ממתין'} tone={d.health.entries.some((e) => e.status === 'blocked') ? 'bad' : d.health.entries.length ? 'good' : 'info'} />}>
      <P dim>בודקת זמינות אמתית של מחברים ציבוריים (GitHub, Notion) בלי לסמן חסום כמחובר.</P>
      {d.health.entries.map((h) => (
        <Row key={h.id} style={{ justifyContent: 'space-between' }}>
          <P style={{ flex: 1 }}>{h.name}: {formatConnectorStatusLine(h)}</P>
          <Badge text={HEALTH_LABEL[h.status]} tone={healthTone(h.status)} />
        </Row>
      ))}
      {publicResults?.map((r) => (
        <Row key={`pub-${r.id}`} style={{ justifyContent: 'space-between' }}>
          <P style={{ flex: 1, color: r.status === 'blocked' ? C.danger : C.text }}>{r.name}: {formatConnectorStatusLine(r)}</P>
          <Badge text={HEALTH_LABEL[r.status]} tone={healthTone(r.status)} />
        </Row>
      ))}
      <P dim>בדיקה אחרונה: {d.health.lastCheckedAt ? new Date(d.health.lastCheckedAt).toLocaleString('he-IL') : 'טרם נבדק'}</P>
      {d.bgLast ? <P dim>סבב רקע אחרון (כל 15 דקות באנדרואיד): {new Date(d.bgLast.at).toLocaleString('he-IL')}</P> : null}
      <Row>
        <Button small kind="quiet" title="הרץ בדיקת תפקוד" busy={checkingHealth} disabled={connectingPublic} onPress={async () => { setCheckingHealth(true); try { await checkAllPublicConnectors(await initServices(), tokenStore, { force: true }); } finally { setCheckingHealth(false); reload_d(); emitChange(); } }} />
        <Button small title="חיבור הכול (ציבוריים בלבד)" busy={connectingPublic} disabled={checkingHealth} onPress={async () => { setConnectingPublic(true); try { const r = await connectPublicConnectors({ enableProvider: async (id) => { await saveProvider(id, { enabled: true }); } }); setPublicResults(r.results); } finally { setConnectingPublic(false); reload_d(); emitChange(); } }} />
      </Row>
      <P dim>הכפתור "חיבור הכול" מפעיל רק שירותים ציבוריים חינמיים ללא חשבון אישי (כמו Kilo ו־Pollinations). חשבונות אישיים (GitHub, Notion, Google, Supabase) לא נוגעים בהם כאן.</P>
    </Card>
    {SERVICES.map((s) => <ServiceCard key={s.id} id={s.id} conn={d.conns.find((c) => c.service === s.id)} usage={d.usage[s.id]} health={d.health.entries.find((h) => h.id === s.id)} />)}
    <Card title="Gmail, יומן Google ו־Drive" right={<Badge text="לא זמין עדיין" tone="warn" />}>
      <P dim>חיבור ישיר לחשבון Google דורש רישום אפליקציה אצל Google (OAuth) עם בדיקת אבטחה שלהם. בינתיים הסוכן מכין מייל באפליקציית המייל, פותח את היומן עם אירוע מוכן ומשתף קבצים ל־Drive, ואת מאשרת ושולחת.</P>
    </Card>
  </>;
}

function ServiceCard({ id, conn, usage, health }: { id: ServiceId; conn?: { status: string; account: string; last_check: string | null; last_error: string | null }; usage?: { summary: { count: number; lastAt: string | null; lastAction: string | null }; recent: { id: number; action: string; ok: number; latency_ms: number; ref_id: string; detail: string; created_at: string }[] }; health?: ConnectorHealthEntry }) {
  const s = SERVICES.find((x) => x.id === id)!;
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const status = conn?.status ?? 'disconnected';
  const isBlocked = health?.status === 'blocked' || status === 'error';
  const badge = isBlocked
    ? { label: 'חסום', tone: 'bad' as const }
    : repo.connectorDisplayStatus(status, usage?.summary.count ?? 0);
  const check = async (save: boolean) => {
    setBusy(true); setMsg(null);
    try {
      if (save) { await tokenStore.set(id, token.trim()); setToken(''); }
      const acc = await testConnection(await initServices(), tokenStore, id);
      setMsg({ ok: true, text: (usage?.summary.count ?? 0) > 0 ? `מאומת בתור ${acc}.` : `מוכן, טרם שימש (מאומת בתור ${acc}).` });
    } catch (e: any) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); emitChange(); }
  };
  return (
    <Card title={s.name} right={<Badge text={!isBlocked && status === 'connected' && conn?.account ? `${badge.label} · ${conn.account}` : badge.label} tone={badge.tone} />}>
      <P dim>{s.how}</P>
      <Button small kind="ghost" title={`ליצירת token ב־${s.name}`} onPress={() => Linking.openURL(s.url)} />
      <Field label="Token" value={token} onChangeText={setToken} placeholder={s.placeholder} secureTextEntry autoCapitalize="none" autoCorrect={false} />
      <Row>
        <Button small title="שמירה ובדיקה" busy={busy} disabled={!token.trim()} onPress={() => check(true)} />
        {status !== 'disconnected' ? <Button small kind="quiet" title="בדיקה" disabled={busy} onPress={() => check(false)} /> : null}
        {status !== 'disconnected' ? <Button small kind="ghost" title="ניתוק" onPress={async () => { await disconnect(await initServices(), tokenStore, id); setMsg({ ok: true, text: 'נותק, וה־token נמחק מהטלפון.' }); emitChange(); }} /> : null}
      </Row>
      {isBlocked && (health?.reason || conn?.last_error) ? <P style={{ color: C.danger }}>סיבת החסימה: {health?.reason || conn?.last_error}</P> : null}
      {conn?.last_check ? <P dim>בדיקה אחרונה: {new Date(conn.last_check).toLocaleString('he-IL')}{conn.last_error ? ` · ${conn.last_error}` : ''}</P> : null}
      {usage?.recent?.length ? (
        <View style={{ borderTopWidth: 1, borderColor: C.border, paddingTop: 6, gap: 2 }}>
          <P dim>יומן שימוש אחרון:</P>
          {usage.recent.map((u) => <P key={u.id} dim>• {u.action} {u.ok ? '✓' : '✗'} · {(u.latency_ms / 1000).toFixed(1)} שניות{u.ref_id ? ` · ${u.ref_id}` : ''}{u.detail ? ` · ${u.detail}` : ''}</P>)}
        </View>
      ) : status === 'connected' ? <P dim>יומן שימוש: טרם בוצעו פעולות דרך המחבר הזה.</P> : null}
      {msg ? <P style={{ color: msg.ok ? C.success : C.danger }}>{msg.text}</P> : null}
      <View />
    </Card>
  );
}
