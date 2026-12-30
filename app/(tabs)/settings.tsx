import { hebrewError } from '../../src/core/hebrewError';
import React, { useEffect, useState } from 'react';
import { View, Linking } from 'react-native';
import { Screen, H1, P, Card, Button, Field, Badge, Row, Chip } from '../../src/ui/kit';
import { C } from '../../src/ui/theme';
import { loadSettings, saveSettings, initServices, isWeb } from '../../src/core/services';
import { ModelManager } from '../../src/ui/ModelManager';
import { NetworkCheckCard } from '../../src/ui/NetworkCheckCard';
import { AllKeysCard } from '../../src/ui/AllKeysCard';
import { TOOLS } from '../../src/agent/tools';
import type { PhoneMode } from '../../src/agent/device';
import * as repo from '../../src/db/repo';
import { emitChange } from '../../src/core/bus';
import { CloudCard } from '../../src/ui/CloudCard';
import { SystemCheckCard } from '../../src/ui/SystemCheckCard';
import Constants from 'expo-constants';
import { useLocalSearchParams } from 'expo-router';
import { exportBackupFile, importBackupFile } from '../../src/core/backup';
import { confirmAsk } from '../../src/ui/confirm';
import { GlossaryCard } from '../../src/ui/Glossary';
import { PhoneControlCard } from '../../src/ui/PhoneControlCard';

export default function Settings() {
  const [mode, setMode] = useState<PhoneMode>('approve');
  const [auto, setAuto] = useState<string[]>([]);
  const [timeout, setTimeoutSec] = useState('60');
  const [saved, setSaved] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState<'in' | 'out' | null>(null);
  const params = useLocalSearchParams<{ provider?: string }>();
  const focus = typeof params.provider === 'string' ? params.provider : undefined;

  useEffect(() => { loadSettings().then((s) => { setMode(s.phoneMode); setAuto(s.autoAllowed); setTimeoutSec(String(s.timeoutSec)); }); }, []);

  const setPhoneMode = async (m: PhoneMode) => { setMode(m); await saveSettings({ phoneMode: m }); };
  const toggleAuto = async (name: string) => { const n = auto.includes(name) ? auto.filter((x) => x !== name) : [...auto, name]; setAuto(n); await saveSettings({ autoAllowed: n }); };

  const phoneTools = TOOLS.filter((t) => t.category === 'phone' && t.risk === 'approval');

  return (
    <Screen>
      <H1>הגדרות</H1>

      {focus ? <ModelManager focus={focus} /> : null}
      <AllKeysCard />
      <NetworkCheckCard />
      {focus ? null : <ModelManager />}

      <PhoneControlCard />

      <Card title="זמן המתנה לתשובה">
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
          <Button small title="גיבוי לקובץ" busy={backupBusy === 'out'} onPress={async () => { setBackupBusy('out'); try { setSaved(await exportBackupFile()); } catch (e: any) { setSaved(`הגיבוי נכשל: ${hebrewError(e)}`); } finally { setBackupBusy(null); } }} />
          <Button small kind="quiet" title="שחזור מקובץ" busy={backupBusy === 'in'} onPress={async () => {
            if (!(await confirmAsk('שחזור מגיבוי', 'רשומות מהגיבוי יחליפו רשומות עם אותו מספר בטלפון. רשומות אחרות יישארו.', 'שחזור'))) return;
            setBackupBusy('in'); try { const m = await importBackupFile(); if (m) setSaved(m); } catch (e: any) { setSaved(`השחזור נכשל: ${hebrewError(e)}`); } finally { setBackupBusy(null); }
          }} />
        </Row>
        {saved ? <P dim>{saved}</P> : null}
      </Card>

      <Card title="פרטיות ונתונים">
        <P dim>הנתונים נשמרים בטלפון, ואם חיברת את הענן, גם בפרויקט Supabase הפרטי שלך. רק הטקסט שאת שולחת לסוכן, והקבצים שאת מצרפת, נשלחים לספק ה־AI שבחרת במנהל המודלים כדי לקבל תשובה.</P>
        <Button small kind="danger" title="מחיקת כל השיחות וההיסטוריה" onPress={async () => {
          if (!(await confirmAsk('מחיקת היסטוריה', 'כל השיחות, הריצות, האישורים ורישומי הפעילות יימחקו מהמכשיר. אי אפשר לשחזר אותם בלי גיבוי.', 'מחיקה לצמיתות'))) return;
          setSaved(null);
          const db = await initServices();
          for (const t of ['messages', 'conversations', 'agent_runs', 'agent_steps', 'approvals', 'activity', 'ai_calls']) await db.run(`DELETE FROM ${t}`);
          await repo.logActivity(db, 'privacy', 'ההיסטוריה נמחקה');
          emitChange(); setSaved('ההיסטוריה נמחקה.');
        }} />
      </Card>

      <SystemCheckCard />

      <GlossaryCard />

      <Card title="על האפליקציה">
        <P dim>SUPER AGENT גרסה {Constants.expoConfig?.version ?? '1.1.0'} · תקציב 0 ש״ח · אין חיובים, אין רכישות ואין שירות בתשלום.</P>
      </Card>
      <View style={{ height: 20 }} />
    </Screen>
  );
}
