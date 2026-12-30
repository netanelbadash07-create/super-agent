import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Card, P, Button, Field, Badge, Row, LoadState } from './kit';
import { C } from './theme';
import { cloudSetup, connectCloud, disconnectCloud, syncCloud, restoreFromCloud, cloudOverview, setNightAiKey, deleteCloudData, DEFAULT_CLOUD_URL, DEFAULT_CLOUD_KEY } from '../core/cloud';
import { rememberApprover, savedApprover } from '../core/actions';
import { CloudError } from '../cloud/client';
import { useData } from './useData';
import * as repo from '../db/repo';

/** Settings card: connect the free Supabase cloud, sync, restore and night work. */
export function CloudCard() {
  const [url, setUrl] = useState(DEFAULT_CLOUD_URL);
  const [anon, setAnon] = useState(DEFAULT_CLOUD_KEY);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [consent, setConsent] = useState(false);
  const [who, setWho] = useState('');
  const [delText, setDelText] = useState('');
  React.useEffect(() => { savedApprover().then(setWho).catch(() => {}); }, []);
  const [st, reload, err_st] = useData(async (db) => {
    const s = await cloudSetup();
    const ov = s.enabled ? await cloudOverview() : { status: null, jobs: [], error: null };
    return { s, ov, last: await repo.getSetting(db, 'cloud_last_sync', ''), err: await repo.getSetting(db, 'cloud_last_error', '') };
  }, []);
  useEffect(() => { if (st?.s) { setUrl(st.s.url || DEFAULT_CLOUD_URL); setAnon(st.s.anonKey || DEFAULT_CLOUD_KEY); } }, [st?.s.url, st?.s.anonKey]);

  const act = async (name: string, f: () => Promise<string>) => {
    setBusy(name); setMsg(null);
    try { setMsg({ ok: true, text: await f() }); } catch (e) { setMsg({ ok: false, text: e instanceof CloudError ? e.hebrew : String((e as any)?.message ?? e) }); }
    finally { setBusy(null); reload(); }
  };

  if (!st) return <Card title="ענן ועבודת לילה"><LoadState error={err_st} onRetry={reload} /></Card>;
  const on = st.s.enabled && st.s.connected;
  const s = st.ov.status;
  return (
    <Card title="ענן ועבודת לילה" right={<Badge text={on ? (st.ov.error ? 'אין חיבור' : 'מחובר') : 'כבוי'} tone={on ? (st.ov.error ? 'warn' : 'good') : 'neutral'} />}>
      <P dim>הענן הוא פרויקט Supabase חינמי שלך. הוא שומר גיבוי של הנתונים, מסנכרן בין מכשירים, ומריץ עבודות לילה גם כשהטלפון סגור. דוח בוקר מוכן כל יום ב־07:00.</P>
      {!on ? <>
        <Field label="כתובת הפרויקט" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} />
        <Field label="מפתח ציבורי (Publishable)" value={anon} onChangeText={setAnon} autoCapitalize="none" autoCorrect={false} />
        <P dim>הכתובת והמפתח הציבורי כבר ממולאים לפרויקט שלך. זה מפתח ציבורי שמותר שיהיה באפליקציה; הנתונים מוגנים במפתח פרטי שנוצר בטלפון.</P>
        <Field label="מי מאשר/ת את הסנכרון?" value={who} onChangeText={setWho} autoCorrect={false} />
        <Button small kind="quiet" title={consent ? '✓ אני מסכים/ה לסנכרון הנתונים לענן' : 'אני מסכים/ה לסנכרון הנתונים לענן'} onPress={() => setConsent(!consent)} />
        <Button title="לחבר את הענן" busy={busy === 'connect'} disabled={!url.trim() || !anon.trim() || !consent || !who.trim()} onPress={() => act('connect', async () => { const name = await rememberApprover(who); const t = await connectCloud(url, anon, { sync: true, decidedBy: { id: name, label: name }, at: new Date().toISOString() }); await syncCloud(); return t; })} />
      </> : <>
        {s ? <P dim>בענן: {s.records} רשומות · {s.jobs_queued} עבודות בתור · {s.jobs_done} הסתיימו · {s.approvals_pending} מחכות לאישור</P> : null}
        <P dim>{st.last ? `סנכרון אחרון: ${new Date(st.last).toLocaleString('he-IL')}` : 'עוד לא סונכרן.'} הסנכרון רץ לבד כל 5 דקות ובכל פתיחה.</P>
        {st.err ? <P style={{ color: C.warning }}>{st.err}</P> : null}
        <Row>
          <Button small title="לסנכרן עכשיו" busy={busy === 'sync'} onPress={() => act('sync', async () => { const r = await syncCloud(); if (!r) throw new Error((await cloudSetup()).enabled ? 'הסנכרון לא הצליח; הסיבה מופיעה למעלה.' : 'הענן כבוי'); return `סונכרן: נשלחו ${r.pushed}, התקבלו ${r.pulled}.`; })} />
          <Button small kind="quiet" title="שחזור מהענן" busy={busy === 'restore'} onPress={() => act('restore', async () => `שוחזרו ${await restoreFromCloud()} רשומות מהענן.`)} />
          <Button small kind="ghost" title="ניתוק" onPress={() => act('off', async () => { await disconnectCloud(); return 'הענן נותק. הנתונים נשארים בטלפון ובענן.'; })} />
        </Row>
        <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}><P>עבודת לילה עם Gemini</P><Badge text={s?.ai_key_set ? 'פעילה' : 'כבויה'} tone={s?.ai_key_set ? 'good' : 'neutral'} /></Row>
          <P dim>כדי שהענן יעבוד בלילה הוא צריך את מפתח Gemini שלך. המפתח נשמר מוצפן בכספת של הפרויקט שלך ב־Supabase, והאפליקציה לא יכולה לקרוא אותו בחזרה. בלילה מתבצעת רק עבודה פנימית; כל פעולה כלפי חוץ מחכה לאישורך.</P>
          <Row>
            {!s?.ai_key_set ? <Button small title="להפעיל עבודת לילה" busy={busy === 'ai'} onPress={() => act('ai', async () => { await setNightAiKey(true); return 'עבודת הלילה הופעלה.'; })} />
              : <Button small kind="ghost" title="לכבות ולמחוק את המפתח מהענן" busy={busy === 'ai'} onPress={() => act('ai', async () => { await setNightAiKey(false); return 'המפתח נמחק מהענן.'; })} />}
          </Row>
        </View>
      </>}
      {on ? <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
        <P dim>מחיקת כל נתוני הענן של המכשיר. כדי לאשר, הקלידו בדיוק: מחק נתוני ענן</P>
        <Field label="מי מוחק/ת?" value={who} onChangeText={setWho} autoCorrect={false} />
        <Field label="אישור מחיקה" value={delText} onChangeText={setDelText} autoCorrect={false} />
        <Button small kind="danger" title="למחוק את נתוני הענן" busy={busy === 'delcloud'} disabled={delText.trim() !== 'מחק נתוני ענן' || !who.trim()} onPress={() => act('delcloud', async () => { await deleteCloudData(await rememberApprover(who), delText); setDelText(''); return 'נתוני הענן נמחקו ואומתו בשרת.'; })} />
      </View> : null}
      {msg ? <P style={{ color: msg.ok ? C.success : C.danger }}>{msg.text}</P> : null}
    </Card>
  );
}
