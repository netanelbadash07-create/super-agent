import { IMAGE_HOST } from '../core/images';
import React, { useEffect, useState } from 'react';
import { View, Linking } from 'react-native';
import { Card, P, Button, Field, Badge, Row, Chip, LoadState } from './kit';
import { C } from './theme';
import { useData } from './useData';
import { loadSettings, saveProvider, saveSettings, moveProvider, recordProviderTest } from '../core/services';
import { DEFAULT_CLOUD_URL } from '../core/cloud';
import { PROVIDERS, COST_LABEL, providerInfo, testProvider, keyProblem, orderProviders, type ProviderConfig } from '../ai/providers';
import { sanitizeKey } from '../ai/gemini';
import * as repo from '../db/repo';
import { roleById } from '../agent/roles';

const ERR_SHORT: Record<string, string> = { quota: 'הגיע למגבלת הבקשות', auth: 'המפתח נדחה', network: 'השירות לא ענה', timeout: 'לא ענה בזמן', overloaded: 'השרת עמוס', payment: 'אין יתרה או מסלול חינמי', model_not_found: 'מודל לא קיים', no_key: 'אין מפתח', empty: 'תשובה ריקה', blocked: 'נחסם לפי מדיניות', bad_request: 'בקשה לא תקינה', unsupported: 'לא נתמך', unknown: 'שגיאה לא מוכרת' };
import { confirmAsk } from './confirm';

const tone = (c: string) => (c === 'paid' ? 'warn' : c === 'local' ? 'info' : 'good');

/** Model manager: pick a provider, paste a key, press Test, see a real result. */
const SPECIALISTS = ['manager', 'pm', 'planner', 'researcher', 'designer', 'architect', 'developer', 'ai_engineer', 'qa', 'security', 'business', 'content', 'automation'];

export function ModelManager({ focus }: { focus?: string } = {}) {
  const [s, reload, err] = useData(() => loadSettings());
  const [usage] = useData((db) => repo.aiUsageByProvider(db), [], 30000);
  const [proven] = useData((db) => repo.freshProvenProviders(db), [], 30000);
  const focusId = focus && providerInfo(focus) ? focus : undefined;
  const [open, setOpen] = useState<string | null>(focusId ?? null);
  useEffect(() => { if (focusId) setOpen(focusId); }, [focusId]);
  const list = focusId ? [providerInfo(focusId)!, ...PROVIDERS.filter((p) => p.id !== focusId)] : PROVIDERS;
  if (!s) return <Card title="מנהל מודלים"><LoadState error={err} onRetry={reload} /></Card>;
  const primary = s.providers.find((p) => p.id === s.primary && p.enabled) ?? s.providers.find((p) => p.enabled);
  const usable = (c: ProviderConfig) => c.enabled && (!providerInfo(c.id)?.needsKey || !!c.key);
  return (
    <Card title="מנהל מודלים" right={<Badge text={primary && usable(primary) ? `ראשי: ${providerInfo(primary.id)?.name}` : 'אין מודל פעיל'} tone={primary && usable(primary) ? 'good' : 'bad'} />}>
      <P dim>בוחרים ספק, מדביקים מפתח ולוחצים "בדיקה". כשמודל נכשל, מכל סיבה, האפליקציה עוברת לבד למודל הבא ולספק הבא לפי הסדר כאן. ספק בתשלום נכנס לסדר רק אם הפעלת אותו בעצמך.</P>
      <ChainView s={s} proven={proven ?? {}} reload={reload} />
      {focusId ? <P>הכנסת מפתח ל־{providerInfo(focusId)!.name}: מדביקים בשדה למטה ולוחצים "שמירה והפעלה" ואז "בדיקה".</P> : null}
      {list.map((p) => {
        const c = s.providers.find((x) => x.id === p.id);
        const on = !!c && usable(c);
        return (
          <View key={p.id} style={{ borderTopWidth: 1, borderColor: C.border, paddingTop: 8, gap: 6 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <P style={{ flex: 1 }}>{on ? '✓ ' : ''}{p.name}{s.primary === p.id && on ? ' · ראשי' : ''}</P>
              <Badge text={COST_LABEL[p.cost]} tone={tone(p.cost) as any} />
              <Button small kind="quiet" title={open === p.id ? 'סגירה' : on ? 'הגדרות' : 'חיבור'} onPress={() => setOpen(open === p.id ? null : p.id)} />
            </Row>
            {c?.enabled ? <P dim>{p.costNote}</P> : null}
            {on && !usage?.[p.id] && !proven?.[p.id] ? <P dim>סטטוס: מוכן, טרם שימש</P> : null}
            {usage?.[p.id] ? <P dim>היום: {usage[p.id].total} בקשות, {usage[p.id].ok} הצליחו{usage[p.id].avgLatency ? ` · זמן תשובה ממוצע ${(usage[p.id].avgLatency! / 1000).toFixed(1)} שניות` : ''}{usage[p.id].lastError ? ` · שגיאה אחרונה: ${ERR_SHORT[usage[p.id].lastError!] ?? usage[p.id].lastError} (${new Date(usage[p.id].lastErrorAt!).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })})` : ''}</P> : null}
            {proven?.[p.id] ? <P dim>הוכחה חיה טרייה: {new Date(proven[p.id].at).toLocaleString('he-IL')} · {(proven[p.id].latencyMs / 1000).toFixed(1)} שניות</P> : null}
            {open === p.id ? <ProviderEditor id={p.id} cfg={c} isPrimary={s.primary === p.id} onSaved={reload} autoFocusKey={focusId === p.id} /> : null}
          </View>
        );
      })}
      <View style={{ borderTopWidth: 1, borderColor: C.border, paddingTop: 8, gap: 6 }}>
        <P>הסטודיו (בניית אפליקציות) משתמש ב:</P>
        <Row>
          <Chip text="כמו הצ׳אט" active={!s.studioProvider} onPress={async () => { await saveSettings({ studioProvider: '' }); reload(); }} />
          {s.providers.filter(usable).map((c) => <Chip key={c.id} text={providerInfo(c.id)!.name} active={s.studioProvider === c.id} onPress={async () => { await saveSettings({ studioProvider: c.id }); reload(); }} />)}
        </Row>
      </View>
      <View style={{ borderTopWidth: 1, borderColor: C.border, paddingTop: 8, gap: 6 }}>
        <P>מודל לכל תפקיד בצוות ולניתוב משימות:</P>
        <P dim>אפשר לתת לכל מומחה ספק אחר. הצ׳אט מנתב משימות תכנות למפתח, מחקר לחוקר, תכנון למתכנן, משימות AI למומחה AI ועוד — ורק לספקים שהפעלת ובחרת לתפקיד. אם הספק של תפקיד נכשל, התפקיד עובר לשרשרת הגיבוי המותרת.</P>
        {SPECIALISTS.map((rid) => (
          <View key={rid} style={{ gap: 2 }}>
            <P dim>{roleById(rid)?.name}:</P>
            <Row style={{ flexWrap: 'wrap' }}>
              <Chip text="כמו הצ׳אט" active={!s.roleProviders[rid]} onPress={async () => { const next = { ...s.roleProviders }; delete next[rid]; await saveSettings({ roleProviders: next }); reload(); }} />
              {s.providers.filter(usable).map((c) => <Chip key={c.id} text={providerInfo(c.id)!.name} active={s.roleProviders[rid] === c.id} onPress={async () => { await saveSettings({ roleProviders: { ...s.roleProviders, [rid]: c.id } }); reload(); }} />)}
            </Row>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** The failover order she can see and change. */
function ChainView({ s, proven, reload }: { s: Awaited<ReturnType<typeof loadSettings>>; proven: Record<string, { at: string; latencyMs: number; model: string }>; reload: () => void }) {
  const chain = orderProviders(s.providers, s.primary);
  const [help, setHelp] = useState(false);
  const hosts = Array.from(new Set([...chain.map((c) => { try { return new URL(c.baseUrl || providerInfo(c.id)!.baseUrl).host; } catch { return ''; } }), (() => { try { return new URL(DEFAULT_CLOUD_URL).host; } catch { return ''; } })(), IMAGE_HOST].filter((h) => h && !/^(192\.168|10\.|127\.)/.test(h))));
  return (
    <View style={{ gap: 6, borderTopWidth: 1, borderColor: C.border, paddingTop: 8 }}>
      <P style={{ fontWeight: '700' }}>סדר הגיבוי ({chain.length} ספקים, {chain.reduce((n, c) => n + Math.max(1, c.models.filter(Boolean).length), 0)} מודלים)</P>
      {chain.length === 0 ? <P dim>עוד אין ספק פעיל. מחברים אחד למטה, ואפשר לחבר כמה שרוצים.</P> : chain.map((c, i) => (
        <Row key={c.id} style={{ justifyContent: 'space-between' }}>
          <P style={{ flex: 1 }}>{i + 1}. {providerInfo(c.id)?.name}{i === 0 ? ' (ראשי)' : ''}{proven[c.id] ? ' · ✓ הוכחה חיה' : ' · מוכן, טרם שימש'} · {(c.models.filter(Boolean).length ? c.models.filter(Boolean) : [providerInfo(c.id)!.defaultModel]).join(', ')}</P>
          <Button small kind="ghost" title="▲" disabled={i === 0} onPress={async () => { if (i === 1) await saveSettings({ primary: c.id }); else await moveProvider(c.id, -1); reload(); }} />
          <Button small kind="ghost" title="▼" disabled={i === chain.length - 1} onPress={async () => { if (i === 0) await saveSettings({ primary: chain[1].id }); else await moveProvider(c.id, 1); reload(); }} />
        </Row>
      ))}
      <Button small kind="quiet" title={help ? 'סגירת ההסבר על סינון' : 'יש סינון אינטרנט (רימון, נטפרי)?'} onPress={() => setHelp(!help)} />
      {help ? <View style={{ gap: 4 }}>
        <P dim>סינון כמו רימון או נטפרי יכול לחסום את האפליקציה גם כש־Chrome עובד. שני דברים עוזרים:</P>
        <P dim>1. לפנות לשירות הלקוחות של רימון (או של ספק הסינון שלך) ולבקש לפתוח לאפליקציה את הכתובות שלמטה. אפשר להעתיק אותן ולשלוח כמו שהן.</P>
        <P dim>2. אם רימון ביקשו להתקין בטלפון תעודת אבטחה, לוודא שהיא מותקנת (הגדרות הטלפון › אבטחה › הצפנה ופרטי כניסה). האפליקציה סומכת על תעודה כזאת.</P>
        <P dim>הכתובות (האחרונה היא לתמונות, אפשר לוותר עליה):</P>
        <P selectable>{hosts.join('\n') || 'generativelanguage.googleapis.com'}</P>
      </View> : null}
    </View>
  );
}

function ProviderEditor({ id, cfg, isPrimary, onSaved, autoFocusKey }: { id: string; cfg?: ProviderConfig; isPrimary: boolean; onSaved: () => void; autoFocusKey?: boolean }) {
  const p = providerInfo(id)!;
  const [key, setKey] = useState('');
  const [model, setModel] = useState((cfg?.models ?? []).join(', ') || p.defaultModel);
  const [base, setBase] = useState(cfg?.baseUrl || p.baseUrl);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const [models, setModels] = useState<string[]>([]);
  useEffect(() => { setRes(null); }, [id]);
  const hasKey = !!cfg?.key;
  const current = (): ProviderConfig => ({ id, enabled: true, models: model.split(',').map((m) => m.trim()).filter(Boolean), baseUrl: p.id === 'ollama' || p.id === 'custom' || p.id === 'cloudflare' ? base : undefined, key: key ? key : cfg?.key ?? '' });
  const test = async () => {
    setBusy(true); setRes(null);
    try {
      const r = await testProvider(current());
      await recordProviderTest(id, r).catch(() => {});
      setRes({ ok: r.ok, text: r.text });
      onSaved();
      if (r.models?.length) setModels(r.models);
    } finally { setBusy(false); }
  };
  const save = async (enable: boolean) => {
    setRes(null);
    if (key) { const prob = keyProblem(p, key); if (prob) { setRes({ ok: false, text: prob }); return; } }
    if (enable && p.cost === 'paid' && !(await confirmAsk(`להפעיל את ${p.name}?`, `${p.costNote}. SUPER AGENT ישתמש בו רק כי הפעלת אותו, ולא יעבור אליו לבד מספק חינמי.`, 'להפעיל'))) return;
    setBusy(true);
    try {
      await saveProvider(id, { key: key ? key : undefined, enabled: enable, models: model.split(','), baseUrl: base });
      setKey('');
      setRes({ ok: true, text: enable ? `${p.name} נשמר והופעל. כדאי ללחוץ "בדיקה".` : `${p.name} כובה.` });
      onSaved();
    } catch (e: any) { setRes({ ok: false, text: e?.message ?? String(e) }); } finally { setBusy(false); }
  };
  const cleaned = key ? sanitizeKey(key) : '';
  return (
    <View style={{ gap: 6 }}>
      <P dim>{p.costNote}</P>
      {p.keyUrl ? <Button small kind="ghost" title="ליצירת מפתח אצל הספק" onPress={() => Linking.openURL(p.keyUrl!).catch(() => setRes({ ok: false, text: 'לא הצלחתי לפתוח את הקישור בדפדפן.' }))} /> : null}
      {p.needsKey || p.id === 'custom' ? <Field label="מפתח API" autoFocus={!!autoFocusKey} value={key} onChangeText={setKey} placeholder={hasKey ? '•••••••• (שמור)' : p.keyHint ?? ''} secureTextEntry autoCapitalize="none" autoCorrect={false} /> : null}
      {cleaned && cleaned.length !== key.length ? <P dim>הוסרו מהמפתח רווחים או סימני כיוון נסתרים שנוספו בהדבקה.</P> : null}
      {p.id === 'ollama' || p.id === 'custom' || p.id === 'cloudflare' ? <Field label="כתובת השרת" value={base} onChangeText={setBase} autoCapitalize="none" autoCorrect={false} placeholder="http://192.168.1.10:11434/v1" /> : null}
      <Field label="מודל (אפשר כמה, מופרדים בפסיק, לפי סדר ניסיון)" value={model} onChangeText={setModel} autoCapitalize="none" autoCorrect={false} />
      {models.length ? <Row>{models.slice(0, 12).map((m) => <Chip key={m} text={m} active={model.split(',').map((x) => x.trim()).includes(m)} onPress={() => { const cur = model.split(',').map((x) => x.trim()).filter(Boolean); setModel((cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]).join(', ')); }} />)}</Row> : null}
      <Row>
        <Button small title="בדיקה" busy={busy} disabled={p.needsKey && !key && !hasKey} onPress={test} />
        <Button small kind="quiet" title={cfg?.enabled ? 'שמירה' : 'שמירה והפעלה'} disabled={busy || (p.needsKey && !key && !hasKey)} onPress={() => save(true)} />
        {cfg?.enabled ? <Button small kind="ghost" title="כיבוי" disabled={busy} onPress={() => save(false)} /> : null}
        {cfg?.enabled && !isPrimary ? <Button small kind="quiet" title="להפוך לראשי" disabled={busy} onPress={async () => {
          if (p.cost === 'paid' && !(await confirmAsk(`להפוך את ${p.name} לראשי?`, `${p.costNote}.`, 'להפוך לראשי'))) return;
          await saveSettings({ primary: id }); setRes({ ok: true, text: `${p.name} הוא עכשיו הספק הראשי.` }); onSaved();
        }} /> : null}
        {hasKey ? <Button small kind="ghost" title="מחיקת המפתח" disabled={busy} onPress={async () => { try { await saveProvider(id, { key: '', enabled: false }); setRes({ ok: true, text: 'המפתח נמחק מהטלפון.' }); onSaved(); } catch (e: any) { setRes({ ok: false, text: e?.message || 'מחיקת המפתח נכשלה.' }); } }} /> : null}
      </Row>
      {models.length ? <P dim>לחיצה על מודל מוסיפה אותו לרשימה או מוציאה ממנה. כל המודלים ברשימה נוסו לפי הסדר.</P> : null}
      {p.cost === 'paid' && cfg?.enabled && !isPrimary ? <Row><Chip text={cfg.paidBackup ? '✓ משמש גם כגיבוי (בתשלום)' : 'לא משמש כגיבוי'} active={!!cfg.paidBackup} onPress={async () => {
        if (!cfg.paidBackup && !(await confirmAsk(`להשתמש ב־${p.name} כגיבוי?`, `${p.costNote}. כשכל הספקים שלפניו נכשלים, הבקשה תעבור אליו ותחויב בחשבון שלך שם.`, 'לאשר גיבוי בתשלום'))) return;
        await saveProvider(id, { paidBackup: !cfg.paidBackup }); onSaved();
      }} /></Row> : null}
      {res ? <P selectable style={{ color: res.ok ? C.success : C.danger }}>{res.text}</P> : null}
    </View>
  );
}
