import React, { useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { Card, P, Button, Field, Badge, Row, Chip, Empty, LoadState } from './kit';
import { C } from './theme';
import { useData } from './useData';
import * as repo from '../db/repo';
import { initServices, loadSettings, hasAi, saveProvider } from '../core/services';
import { providerInfo } from '../ai/providers';
import { SERVICES, testConnection, disconnect, type ServiceId } from '../core/connections';
import {
  checkAllPublicConnectors,
  connectPublicConnectors,
  formatConnectorStatusLine,
  loadConnectorHealth,
  HEALTH_LABEL,
  healthTone,
  type ConnectorHealthEntry,
  type PublicConnectResult,
} from '../core/connectorHealth';
import {
  buildConnectorCatalog,
  searchConnectors,
  countCatalogStatuses,
  CATEGORY_LABELS,
  HONEST_STATUS_LABELS,
  type CatalogCategory,
  type HonestStatus,
} from '../core/connectorCatalog';
import { lastBackgroundRun } from '../core/backgroundTick';
import { tokenStore } from '../core/tokenStore';
import { cloudSetup } from '../core/cloud';
import { emitChange } from '../core/bus';
import { router } from 'expo-router';

const CATEGORIES: CatalogCategory[] = ['all', 'ai_public', 'ai_free', 'personal', 'ai_paid'];

const honestTone = (st: HonestStatus) =>
  st === 'connected' ? 'good' : st === 'blocked' ? 'bad' : st === 'ready_unused' ? 'info' : 'neutral';

/** Full Hebrew connectors screen: search, categories, live honest status, usage log, and public-only connect-all. */
export function ConnectionsPanel() {
  const [d, reload_d, err_d] = useData(async (db) => {
    const s = await loadSettings();
    const conns = await repo.listConnections(db);
    const cloud = await cloudSetup();
    const proven = await repo.freshProvenProviders(db);
    const aiUsage = await repo.aiUsageByProvider(db);
    const usage = Object.fromEntries(
      await Promise.all(
        SERVICES.map(async (sv) => [
          sv.id,
          {
            summary: await repo.connectorUsageSummary(db, sv.id),
            recent: await repo.listConnectorUsage(db, sv.id, 5),
          },
        ]),
      ),
    );
    const health = await loadConnectorHealth(db);
    const bgLast = await lastBackgroundRun(db);
    return { s, conns, cloud, proven, aiUsage, usage, health, bgLast };
  });

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CatalogCategory>('all');
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [connectingPublic, setConnectingPublic] = useState(false);
  const [publicResults, setPublicResults] = useState<PublicConnectResult[] | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const catalog = useMemo(() => buildConnectorCatalog(), []);
  const filtered = useMemo(() => searchConnectors(catalog, query, category), [catalog, query, category]);

  if (!d) return <LoadState error={err_d} onRetry={reload_d} />;

  const statusOf = (id: string, kind: 'ai' | 'service'): HonestStatus => {
    if (kind === 'service') {
      const conn = d.conns.find((c) => c.service === id);
      const h = d.health.entries.find((e) => e.id === id);
      if (h?.status === 'blocked' || conn?.status === 'error') return 'blocked';
      if (conn?.status !== 'connected') return 'waiting';
      return (d.usage[id]?.summary.count ?? 0) > 0 ? 'connected' : 'ready_unused';
    }
    const pub = publicResults?.find((r) => r.id === id);
    if (pub?.status === 'blocked') return 'blocked';
    const cfg = d.s.providers.find((p) => p.id === id);
    const info = providerInfo(id);
    const enabled = !!cfg?.enabled && (!info?.needsKey || !!cfg?.key);
    if (!enabled) return 'waiting';
    if (d.proven[id]) return (d.aiUsage[id]?.ok ?? 0) > 0 ? 'connected' : 'ready_unused';
    if (d.aiUsage[id]?.lastError && !d.proven[id]) return 'blocked';
    return 'ready_unused';
  };

  const totals = countCatalogStatuses(catalog.map((item) => statusOf(item.id, item.kind)));
  const aiActive = hasAi(d.s);
  const primaryProven = !!d.proven[d.s.primary];

  return <>
    <Card title="מנוע ה־AI" right={<Badge text={!aiActive ? 'לא מחובר' : primaryProven ? `פעיל: ${providerInfo(d.s.primary)?.name ?? ''}` : 'מוכן, טרם שימש'} tone={!aiActive ? 'bad' : primaryProven ? 'good' : 'info'} />}>
      <P dim>Gemini, Groq, OpenRouter, Cohere, Mistral, Ollama, OpenAI או Anthropic. מעבר אוטומטי רק לספק חינמי עם הוכחה חיה טרייה. המפתחות שמורים מוצפנים בטלפון.</P>
      {primaryProven ? <P dim>הוכחה חיה אחרונה ({providerInfo(d.s.primary)?.name}): {new Date(d.proven[d.s.primary].at).toLocaleString('he-IL')} · {(d.proven[d.s.primary].latencyMs / 1000).toFixed(1)} שניות</P> : null}
      <Button small kind="quiet" title="למנהל המודלים" onPress={() => router.push('/settings')} />
    </Card>

    <Card title="סיכום סטטוס חי">
      <Row style={{ flexWrap: 'wrap' }}>
        <Badge text={`${HONEST_STATUS_LABELS.connected}: ${totals.connected}`} tone="good" />
        <Badge text={`${HONEST_STATUS_LABELS.ready_unused}: ${totals.readyUnused}`} tone="info" />
        <Badge text={`${HONEST_STATUS_LABELS.waiting}: ${totals.waiting}`} tone="neutral" />
        <Badge text={`${HONEST_STATUS_LABELS.blocked}: ${totals.blocked}`} tone={totals.blocked > 0 ? 'bad' : 'neutral'} />
      </Row>
      <P dim>מחבר חסום לעולם לא נספר כמחובר. שימוש נרשם רק אחרי קריאה אמיתית.</P>
    </Card>

    <Card title="בדיקת תפקוד מחברים ציבוריים" right={<Badge text={d.health.entries.some((e) => e.status === 'blocked') ? 'יש חסומים' : d.health.entries.length ? 'נבדק' : 'ממתין'} tone={d.health.entries.some((e) => e.status === 'blocked') ? 'bad' : d.health.entries.length ? 'good' : 'info'} />}>
      <P dim>בודקת זמינות אמיתית של מחברים ציבוריים בלי לסמן חסום כמחובר.</P>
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
      {actionErr ? <P style={{ color: C.danger }}>{actionErr}</P> : null}
      <Row>
        <Button
          small
          kind="quiet"
          title="הרץ בדיקת תפקוד"
          busy={checkingHealth}
          disabled={connectingPublic}
          onPress={async () => {
            setCheckingHealth(true); setActionErr(null);
            try { await checkAllPublicConnectors(await initServices(), tokenStore, { force: true }); }
            catch { setActionErr('בדיקת התפקוד נכשלה. בדקי חיבור לרשת ונסי שוב.'); }
            finally { setCheckingHealth(false); reload_d(); emitChange(); }
          }}
        />
        <Button
          small
          title="חיבור הכול (ציבוריים בלבד)"
          busy={connectingPublic}
          disabled={checkingHealth}
          onPress={async () => {
            setConnectingPublic(true); setActionErr(null);
            try {
              const r = await connectPublicConnectors({ enableProvider: async (id) => { await saveProvider(id, { enabled: true }); } });
              setPublicResults(r.results);
            } catch {
              setActionErr('החיבור הציבורי נכשל. בדקי חיבור לרשת ונסי שוב.');
            } finally {
              setConnectingPublic(false); reload_d(); emitChange();
            }
          }}
        />
      </Row>
      <P dim>הכפתור "חיבור הכול" מפעיל רק שירותים ציבוריים חינמיים ללא חשבון אישי (Kilo ו־Pollinations). חשבונות אישיים (GitHub, Notion, Google, Supabase) לא נוגעים בהם כאן.</P>
    </Card>

    <Card title="ענן Supabase" right={<Badge text={d.cloud.enabled && d.cloud.connected ? 'מחובר' : 'כבוי'} tone={d.cloud.enabled ? 'good' : 'neutral'} />}>
      <P dim>גיבוי, סנכרון, עבודת לילה ודוח בוקר. מנהלים בהגדרות.</P>
      <Button small kind="quiet" title="להגדרות הענן" onPress={() => router.push('/settings')} />
    </Card>

    <Card title="קטלוג וחיפוש מחברים">
      <Field label="חיפוש מחברים" value={query} onChangeText={setQuery} placeholder="חפשי לפי שם: Cohere, GitHub, קוהיר, חינמי…" autoCapitalize="none" autoCorrect={false} />
      <Row style={{ flexWrap: 'wrap' }}>
        {CATEGORIES.map((cat) => (
          <Chip key={cat} text={CATEGORY_LABELS[cat]} active={category === cat} onPress={() => setCategory(cat)} />
        ))}
      </Row>
      {filtered.length === 0 ? (
        <Empty text="לא נמצאו מחברים תואמים לחיפוש." />
      ) : (
        filtered.map((item) => {
          const st = statusOf(item.id, item.kind);
          const provenInfo = item.kind === 'ai' ? d.proven[item.id] : null;
          const pubBlock = publicResults?.find((r) => r.id === item.id && r.status === 'blocked');
          return (
            <View key={item.id} style={{ borderTopWidth: 1, borderColor: C.border, paddingTop: 6, gap: 3 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <P style={{ flex: 1 }}>{item.name} · {item.categoryLabel}</P>
                <Badge text={HONEST_STATUS_LABELS[st]} tone={honestTone(st)} />
              </Row>
              <P dim>{item.description}</P>
              {provenInfo ? <P dim>הוכחה חיה: {new Date(provenInfo.at).toLocaleString('he-IL')} · {(provenInfo.latencyMs / 1000).toFixed(1)} שניות</P> : null}
              {pubBlock ? <P style={{ color: C.danger }}>סיבת החסימה: {pubBlock.reason}</P> : null}
            </View>
          );
        })
      )}
    </Card>

    {SERVICES.map((s) => (
      <ServiceCard
        key={s.id}
        id={s.id}
        conn={d.conns.find((c) => c.service === s.id)}
        usage={d.usage[s.id]}
        health={d.health.entries.find((h) => h.id === s.id)}
      />
    ))}

    <Card title="Gmail, יומן Google ו־Drive" right={<Badge text="לא זמין עדיין" tone="warn" />}>
      <P dim>חיבור ישיר לחשבון Google דורש רישום אפליקציה אצל Google (OAuth) עם בדיקת אבטחה שלהם. בינתיים הסוכן מכין מייל באפליקציית המייל, פותח את היומן עם אירוע מוכן ומשתף קבצים ל־Drive, ואת מאשרת ושולחת.</P>
    </Card>
  </>;
}

function ServiceCard({
  id,
  conn,
  usage,
  health,
}: {
  id: ServiceId;
  conn?: { status: string; account: string; last_check: string | null; last_error: string | null };
  usage?: {
    summary: { count: number; lastAt: string | null; lastAction: string | null };
    recent: { id: number; action: string; ok: number; latency_ms: number; ref_id: string; detail: string; created_at: string }[];
  };
  health?: ConnectorHealthEntry;
}) {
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
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message || 'הבדיקה נכשלה. בדקי חיבור לרשת ונסי שוב.' });
    } finally {
      setBusy(false); emitChange();
    }
  };

  return (
    <Card title={s.name} right={<Badge text={!isBlocked && status === 'connected' && conn?.account ? `${badge.label} · ${conn.account}` : badge.label} tone={badge.tone} />}>
      <P dim>{s.how}</P>
      <Button small kind="ghost" title={`ליצירת token ב־${s.name}`} onPress={() => Linking.openURL(s.url).catch(() => {})} />
      <Field label="Token" value={token} onChangeText={setToken} placeholder={s.placeholder} secureTextEntry autoCapitalize="none" autoCorrect={false} />
      <Row>
        <Button small title="שמירה ובדיקה" busy={busy} disabled={!token.trim()} onPress={() => check(true)} />
        {status !== 'disconnected' ? <Button small kind="quiet" title="בדיקה" disabled={busy} onPress={() => check(false)} /> : null}
        {status !== 'disconnected' ? <Button small kind="ghost" title="ניתוק" onPress={async () => { try { await disconnect(await initServices(), tokenStore, id); setMsg({ ok: true, text: 'נותק, וה־token נמחק מהטלפון.' }); } catch { setMsg({ ok: false, text: 'הניתוק נכשל. נסי שוב.' }); } emitChange(); }} /> : null}
      </Row>
      {isBlocked && (health?.reason || conn?.last_error) ? <P style={{ color: C.danger }}>סיבת החסימה: {health?.reason || conn?.last_error}</P> : null}
      {conn?.last_check ? <P dim>בדיקה אחרונה: {new Date(conn.last_check).toLocaleString('he-IL')}{conn.last_error && !isBlocked ? ` · ${conn.last_error}` : ''}</P> : null}
      {usage?.recent?.length ? (
        <View style={{ borderTopWidth: 1, borderColor: C.border, paddingTop: 6, gap: 2 }}>
          <P dim>יומן שימוש אחרון:</P>
          {usage.recent.map((u) => (
            <P key={u.id} dim>• {u.action} {u.ok ? '✓' : '✗'} · {(u.latency_ms / 1000).toFixed(1)} שניות{u.ref_id ? ` · ${u.ref_id}` : ''}{u.detail ? ` · ${u.detail}` : ''}</P>
          ))}
        </View>
      ) : status === 'connected' ? <P dim>יומן שימוש: טרם בוצעו פעולות דרך המחבר הזה.</P> : null}
      {msg ? <P style={{ color: msg.ok ? C.success : C.danger }}>{msg.text}</P> : null}
      <View />
    </Card>
  );
}
