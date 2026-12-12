import React, { useEffect, useState } from 'react';
import { View, Linking } from 'react-native';
import { Screen, H1, P, Card, Button, Field, Badge, Row, Chip } from '../../src/ui/kit';
import { C } from '../../src/ui/theme';
import { loadSettings, saveSettings, engine, initServices, isWeb } from '../../src/core/services';
import { listModels, pickDefaultModels, AiError, DEFAULT_MODELS } from '../../src/ai/gemini';
import { TOOLS } from '../../src/agent/tools';
import type { PhoneMode } from '../../src/agent/device';
import * as repo from '../../src/db/repo';
import { emitChange } from '../../src/core/bus';
import { CloudCard } from '../../src/ui/CloudCard';
import { SystemCheckCard } from '../../src/ui/SystemCheckCard';
import Constants from 'expo-constants';
import { exportBackupFile, importBackupFile } from '../../src/core/backup';
import { confirmAsk } from '../../src/ui/confirm';

export default function Settings() {
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [models, setModels] = useState<string[]>(DEFAULT_MODELS);
  const [studioModels, setStudioModels] = useState<string[]>([]);
  const [available, setAvailable] = useState<string[]>([]);
  const [mode, setMode] = useState<PhoneMode>('approve');
  const [auto, setAuto] = useState<string[]>([]);
  const [timeout, setTimeoutSec] = useState('60');
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState<'in' | 'out' | null>(null);

  useEffect(() => { loadSettings().then((s) => { setHasKey(!!s.apiKey); setModels(s.models); setStudioModels(s.studioModels); setMode(s.phoneMode); setAuto(s.autoAllowed); setTimeoutSec(String(s.timeoutSec)); }); }, []);

  const saveKey = async () => {
    await saveSettings({ apiKey: key });
    setHasKey(!!key.trim()); setKey(''); setSaved('המפתח נשמר בצורה מוצפנת בטלפון.');
    if (key.trim()) runTest();
  };
  const runTest = async () => {
    setTesting(true); setTest(null);
    try {
      const s = await loadSettings();
      const av = await listModels(s.apiKey);
      setAvailable(av);
      let use = s.models;
      if (!s.models.every((m) => av.includes(m))) {
        use = pickDefaultModels(av);
        await saveSettings({ models: use });
        setModels(use);
      }
      const t0 = Date.now();
      const r = await engine().generate({ contents: [{ role: 'user', parts: [{ text: 'ענה במילה אחת: תקין' }] }], maxOutputTokens: 50 });
      setTest({ ok: true, text: `החיבור תקין. המודל ${r.model} ענה תוך ${((Date.now() - t0) / 1000).toFixed(1)} שניות. ${av.length} מודלים זמינים למפתח.` });
    } catch (e) {
      setTest({ ok: false, text: e instanceof AiError ? e.hebrew : String(e) });
    } finally { setTesting(false); }
  };
  const toggleModel = async (m: string) => {
    const next = models.includes(m) ? models.filter((x) => x !== m) : [...models, m];
    if (!next.length) return;
    setModels(next); await saveSettings({ models: next });
  };
  const toggleStudioModel = async (m: string) => {
    const next = studioModels.includes(m) ? studioModels.filter((x) => x !== m) : [...studioModels, m];
    setStudioModels(next); await saveSettings({ studioModels: next });
  };
  const setPhoneMode = async (m: PhoneMode) => { setMode(m); await saveSettings({ phoneMode: m }); };
  const toggleAuto = async (name: string) => { const n = auto.includes(name) ? auto.filter((x) => x !== name) : [...auto, name]; setAuto(n); await saveSettings({ autoAllowed: n }); };

  const phoneTools = TOOLS.filter((t) => t.category === 'phone' && t.risk === 'approval');

  return (
    <Screen>
      <H1>הגדרות</H1>

      <Card title="מנוע ה־AI: Gemini" right={<Badge text={hasKey ? 'מפתח שמור' : 'אין מפתח'} tone={hasKey ? 'good' : 'bad'} />}>
        <P dim>יוצרים מפתח חינמי ב־Google AI Studio ומדביקים כאן. כדי שיישאר חינמי לגמרי, לא מפעילים חיוב (Billing) בפרויקט של המפתח בגוגל. בלי חיוב, הגבלת השימוש היא רק מספר בקשות לדקה וליום.</P>
        <Button small kind="ghost" title="לפתוח את Google AI Studio" onPress={() => Linking.openURL('https://aistudio.google.com/apikey')} />
        <Field label="מפתח API" value={key} onChangeText={setKey} placeholder={hasKey ? '•••••••• (שמור)' : 'AIza…'} secureTextEntry autoCapitalize="none" autoCorrect={false} />
        <Row>
          <Button small title="שמירה" disabled={!key.trim()} onPress={saveKey} />
          <Button small kind="quiet" title="בדיקת חיבור" busy={testing} disabled={!hasKey} onPress={runTest} />
          {hasKey ? <Button small kind="ghost" title="מחיקת המפתח" onPress={async () => { await saveSettings({ apiKey: '' }); setHasKey(false); }} /> : null}
        </Row>
        {saved ? <P dim>{saved}</P> : null}
        {test ? <P style={{ color: test.ok ? C.success : C.danger }}>{test.text}</P> : null}
        {isWeb ? <P style={{ color: C.warning }}>בגרסת האינטרנט המפתח נשמר בדפדפן הזה בלבד. באפליקציה בטלפון הוא נשמר מוצפן.</P> : null}
      </Card>

      <Card title="מודלים (לפי סדר ניסיון)">
        <P dim>אם המודל הראשון עמוס או לא עונה, המנוע עובר לבא אחריו. אין מעבר לשום ספק אחר או שירות בתשלום.</P>
        <Row>{(available.length ? available : models).map((m) => <Chip key={m} text={m} active={models.includes(m)} onPress={() => toggleModel(m)} />)}</Row>
        <P dim>מודלים לסטודיו (בניית אפליקציות). בלי בחירה: אותם מודלים כמו בצ׳אט.</P>
        <Row>{(available.length ? available : Array.from(new Set([...models, ...studioModels]))).map((m) => <Chip key={`s-${m}`} text={m} active={studioModels.includes(m)} onPress={() => toggleStudioModel(m)} />)}</Row>
        {studioModels.length ? <Button small kind="ghost" title="הסטודיו כמו הצ׳אט" onPress={async () => { setStudioModels([]); await saveSettings({ studioModels: [] }); }} /> : null}
        <Field label="זמן המתנה מרבי לתשובה (שניות)" value={timeout} onChangeText={setTimeoutSec} keyboardType="numeric" onEndEditing={() => saveSettings({ timeoutSec: Math.max(15, Math.min(180, Number(timeout) || 60)) })} />
      </Card>

      <Card title="שליטה בטלפון">
        <Row>
          <Chip text="צפייה בלבד" active={mode === 'view'} onPress={() => setPhoneMode('view')} />
          <Chip text="ביצוע אחרי אישור" active={mode === 'approve'} onPress={() => setPhoneMode('approve')} />
          <Chip text="אוטומטי לפי כללים" active={mode === 'auto'} onPress={() => setPhoneMode('auto')} />
        </Row>
        {mode === 'auto' ? <>
          <P dim>בחרי אילו פעולות הסוכן רשאי לבצע בלי לשאול. שליחה, שיתוף, מייל ומחיקה תמיד מחכים לאישור.</P>
          {phoneTools.map((t) => <Row key={t.name}><Chip text={auto.includes(t.name) ? '✓ מותר' : 'באישור'} active={auto.includes(t.name)} onPress={() => toggleAuto(t.name)} /><P style={{ flex: 1 }}>{t.label}</P></Row>)}
        </> : <P dim>{mode === 'view' ? 'הסוכן לא יבצע שום פעולה בטלפון.' : 'כל פעולה בטלפון תחכה לאישור שלך.'}</P>}
      </Card>

      <CloudCard />

      <Card title="גיבוי ושחזור">
        <P dim>גיבוי לקובץ אחד עם כל הפרויקטים, המשימות, השיחות, המסמכים, הלקוחות וההגדרות. מפתחות וסיסמאות לא נכנסים לגיבוי.</P>
        <Row>
          <Button small title="גיבוי לקובץ" busy={backupBusy === 'out'} onPress={async () => { setBackupBusy('out'); try { setSaved(await exportBackupFile()); } catch (e: any) { setSaved(`הגיבוי נכשל: ${e?.message ?? e}`); } finally { setBackupBusy(null); } }} />
          <Button small kind="quiet" title="שחזור מקובץ" busy={backupBusy === 'in'} onPress={async () => {
            if (!(await confirmAsk('שחזור מגיבוי', 'רשומות מהגיבוי יחליפו רשומות עם אותו מספר בטלפון. רשומות אחרות יישארו.', 'שחזור'))) return;
            setBackupBusy('in'); try { const m = await importBackupFile(); if (m) setSaved(m); } catch (e: any) { setSaved(`השחזור נכשל: ${e?.message ?? e}`); } finally { setBackupBusy(null); }
          }} />
        </Row>
      </Card>

      <Card title="פרטיות ונתונים">
        <P dim>הנתונים נשמרים בטלפון, ואם חיברת את הענן, גם בפרויקט Supabase הפרטי שלך. רק הטקסט שאת שולחת לסוכן, והקבצים שאת מצרפת, נשלחים ל־Gemini כדי לקבל תשובה.</P>
        <Button small kind="danger" title="מחיקת כל השיחות וההיסטוריה" onPress={async () => {
          const db = await initServices();
          for (const t of ['messages', 'conversations', 'agent_runs', 'agent_steps', 'approvals', 'activity', 'ai_calls']) await db.run(`DELETE FROM ${t}`);
          await repo.logActivity(db, 'privacy', 'ההיסטוריה נמחקה');
          emitChange(); setSaved('ההיסטוריה נמחקה.');
        }} />
      </Card>

      <SystemCheckCard />

      <Card title="על האפליקציה">
        <P dim>SUPER AGENT גרסה {Constants.expoConfig?.version ?? '1.1.0'} · תקציב 0 ש״ח · אין חיובים, אין רכישות ואין שירות בתשלום.</P>
      </Card>
      <View style={{ height: 20 }} />
    </Screen>
  );
}
