import { hebrewError } from '../../src/core/hebrewError';
import React, { useState } from 'react';
import { Alert, Platform, View, Pressable } from 'react-native';
import { router } from 'expo-router';
import { Screen, H1, P, Card, Button, Field, Badge, Row, Empty, Chip, he, statusTone } from '../../src/ui/kit';
import { useData } from '../../src/ui/useData';
import * as repo from '../../src/db/repo';
import { initServices, kickJobs, loadSettings, freeStudioEngine, freeStudioProviderInfo } from '../../src/core/services';
import { clarifyingQuestions, freeformDescriptionIssue, withAnswers } from '../../src/builder/pipeline';
import { emitChange } from '../../src/core/bus';
import { C } from '../../src/ui/theme';

const EXAMPLES = ['אפליקציה לניהול עסק עם לקוחות, הכנסות, הוצאות, משימות ודוחות', 'יומן אימונים עם מעקב התקדמות וגרפים', 'רשימת קניות משפחתית עם קטגוריות'];

export default function Studio() {
  const [desc, setDesc] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [qs, setQs] = useState<{ q: string; a: string }[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [projects] = useData((db) => repo.listBuilderProjects(db), [], 3000);

  const approveFreeProvider = async (approvedSelection?: string): Promise<string | null> => {
    await loadSettings();
    const provider = freeStudioProviderInfo();
    if (!provider) {
      setErr('לבנייה נדרש ספק שמסווג Free או Local. פתחו „בדיקת ספק ומכסה”; ספקים בתשלום או Free Limited לא יופעלו כאן.');
      return null;
    }
    const selection = `${provider.id}:${provider.models.join(',')}`;
    if (selection === approvedSelection) return selection;
    const message = `הטקסט שתיארת יישלח אל ${provider.name}.\nהמודל/ים שנבחרו: ${provider.models.join(', ')}.\nתנאי ספק: ${provider.costNote}.\nהמערכת אינה יכולה לבדוק את מצב Billing או את העלות של המודל בחשבונך. המשך רק אחרי שווידאת בעצמך שכל המודלים חינמיים ו-Billing כבוי. לא ייעשה מעבר לספק אחר. אל תכלול מידע אישי או סודות.`;
    const approved = Platform.OS === 'web'
      ? (typeof window !== 'undefined' && window.confirm(`אישור בנייה עם AI\n\n${message}\n\nלהמשיך?`))
      : await new Promise<boolean>((resolve) => Alert.alert('אישור בנייה עם AI', message, [
        { text: 'ביטול', style: 'cancel', onPress: () => resolve(false) },
        { text: 'בדקתי, להמשיך', onPress: () => resolve(true) },
      ], { cancelable: true, onDismiss: () => resolve(false) }));
    if (!approved) { setErr('הבקשה בוטלה; לא נשלח טקסט ולא התחילה בנייה.'); return null; }
    return selection;
  };

  const ask = async () => {
    setErr(null);
    const descriptionIssue = freeformDescriptionIssue(desc);
    if (descriptionIssue) { setErr(descriptionIssue); return; }
    setAsking(true);
    try {
      const approved = await approveFreeProvider();
      if (!approved) return;
      const list = await clarifyingQuestions(freeStudioEngine(), desc.trim());
      if (!list.length) { setQs(null); await create(approved); return; }
      setQs(list.map((q) => ({ q, a: '' })));
    } catch (e: any) { setErr(`לא הצלחתי לנסח שאלות: ${e?.hebrew ?? e?.message ?? e}. אפשר ללחוץ "לבנות בלי שאלות".`); } finally { setAsking(false); }
  };

  const create = async (approvedSelection?: string) => {
    setErr(null);
    const descriptionIssue = freeformDescriptionIssue(desc);
    if (descriptionIssue) { setErr(descriptionIssue); return; }
    if (!await approveFreeProvider(approvedSelection)) return;
    const db = await initServices();
    const p = await repo.createBuilderProject(db, name.trim() || 'אפליקציה חדשה', withAnswers(desc.trim(), qs ?? []));
    setQs(null);
    await repo.enqueueJob(db, 'builder_build', { projectId: p.id }, p.id);
    await repo.logActivity(db, 'builder', `התחילה בניית אפליקציה: ${p.name}`);
    setDesc(''); setName(''); emitChange(); kickJobs();
    router.push(`/studio/${p.id}`);
  };

  return (
    <Screen>
      <H1>סטודיו לבניית אפליקציות</H1>
      <P dim>SUPER AGENT הופך בקשה חופשית לאפליקציה ייחודית, בונה ומריץ בדיקות, ואז נותן לך Preview שאפשר לנסות ולשפר.</P>
      <P>הצעד הראשון: כתבו תיאור ממוקד של 5–10 מילים → לחצו „לבנות” → כשהגרסה מוכנה פתחו „תצוגה מקדימה” ונסו את הכפתורים.</P>
      <P dim>הבנייה משתמשת רק בספק Free או Local יחיד, ללא מעבר לספק בתשלום. לפני שליחת הבקשה יוצגו הספק והמודלים; מצב Billing והעלות בפועל אינם נבדקים באפליקציה.</P>
      <Button small kind="ghost" title="בדיקת ספק ומכסה" onPress={() => router.push('/settings/models')} />
      <Card title="אפליקציה חדשה">
        <Field label="מה לבנות?" value={desc} onChangeText={setDesc} multiline placeholder="למשל: מערכת להזמנות תורים וניהול לקוחות למספרה" />
        <Row style={{ flexWrap: 'wrap' }}>{EXAMPLES.map((e) => <Chip key={e} text={e.slice(0, 32) + '…'} active={desc === e} onPress={() => setDesc(e)} />)}</Row>
        <Field label="שם (לא חובה)" value={name} onChangeText={setName} placeholder="השם ייבחר לבד אם משאירים ריק" />
        {qs ? <View style={{ gap: 6 }}>
          <P style={{ fontWeight: '700' }}>כמה שאלות לפני שבונים (אפשר לדלג על כל שאלה):</P>
          {qs.map((x, i) => <Field key={i} label={x.q} value={x.a} onChangeText={(t) => setQs(qs.map((y, j) => (j === i ? { ...y, a: t } : y)))} />)}
        </View> : null}
        {err ? <P style={{ color: C.danger }}>{err}</P> : null}
        {qs ? <Button title="לבנות עם התשובות" onPress={create} /> : <Row>
          <View style={{ flex: 1 }}><Button title="לבנות" busy={asking} onPress={ask} /></View>
          <View style={{ flex: 1 }}><Button kind="ghost" title="לבנות בלי שאלות" disabled={asking} onPress={create} /></View>
        </Row>}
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
