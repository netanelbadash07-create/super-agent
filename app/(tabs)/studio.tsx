import React, { useState } from 'react';
import { View, Pressable } from 'react-native';
import { router } from 'expo-router';
import { Screen, H1, P, Card, Button, Field, Badge, Row, Empty, he, statusTone } from '../../src/ui/kit';
import { useData } from '../../src/ui/useData';
import * as repo from '../../src/db/repo';
import { initServices, kickJobs, loadSettings, hasAi } from '../../src/core/services';
import { emitChange } from '../../src/core/bus';
import { C } from '../../src/ui/theme';

const EXAMPLES = ['אפליקציה לניהול עסק עם לקוחות, הכנסות, הוצאות, משימות ודוחות', 'יומן אימונים עם מעקב התקדמות וגרפים', 'רשימת קניות משפחתית עם קטגוריות'];

export default function Studio() {
  const [desc, setDesc] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [projects] = useData((db) => repo.listBuilderProjects(db), [], 3000);

  const create = async () => {
    setErr(null);
    if (desc.trim().length < 10) { setErr('כדאי לתאר את האפליקציה במשפט או שניים לפחות.'); return; }
    if (!hasAi(await loadSettings())) { setErr('צריך קודם לחבר מודל במנהל המודלים בהגדרות.'); return; }
    const db = await initServices();
    const p = await repo.createBuilderProject(db, name.trim() || 'אפליקציה חדשה', desc.trim());
    await repo.enqueueJob(db, 'builder_build', { projectId: p.id }, p.id);
    await repo.logActivity(db, 'builder', `התחילה בניית אפליקציה: ${p.name}`);
    setDesc(''); setName(''); emitChange(); kickJobs();
    router.push(`/studio/${p.id}`);
  };

  return (
    <Screen>
      <H1>סטודיו לבניית אפליקציות</H1>
      <P dim>תארי בעברית מה האפליקציה צריכה לעשות. הסטודיו מתכנן, כותב את כל הקבצים, מריץ אותם בבדיקה מבודדת, מתקן, ומראה תצוגה מקדימה שאפשר לייצא כ־ZIP.</P>
      <Card title="אפליקציה חדשה">
        <Field label="מה לבנות?" value={desc} onChangeText={setDesc} multiline placeholder="למשל: אפליקציה לניהול לקוחות, הכנסות, הוצאות ודוחות" />
        <Row>{EXAMPLES.map((e) => <Pressable key={e} onPress={() => setDesc(e)}><Badge text={e.slice(0, 32) + '…'} tone="info" /></Pressable>)}</Row>
        <Field label="שם (לא חובה)" value={name} onChangeText={setName} placeholder="השם ייבחר לבד אם משאירים ריק" />
        {err ? <P style={{ color: C.danger }}>{err}</P> : null}
        <Button title="לבנות" onPress={create} />
      </Card>
      <H1>הפרויקטים שלי</H1>
      {!projects?.length ? <Empty text="עדיין לא נבנו אפליקציות." /> : projects.map((p) => (
        <Pressable key={p.id} onPress={() => router.push(`/studio/${p.id}`)} accessibilityRole="button">
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <P style={{ fontWeight: '700', flex: 1 }}>{p.name}</P>
              <Badge text={he(p.status)} tone={statusTone(p.status)} />
            </Row>
            <P dim>{p.description.slice(0, 120)}</P>
            <P dim>גרסה {p.current_version || '—'} · עודכן {new Date(p.updated_at).toLocaleString('he-IL')}</P>
          </Card>
        </Pressable>
      ))}
      <View style={{ height: 20 }} />
    </Screen>
  );
}
