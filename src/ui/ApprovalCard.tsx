import { hebrewError } from '../core/hebrewError';
import React, { useState } from 'react';
import { View } from 'react-native';
import { P, Button, Badge, Row, Field } from './kit';
import { C } from './theme';
import type { Approval } from '../db/types';
import { TOOL_MAP } from '../agent/tools';
import { resolveApproval, cancelPendingApproval, rememberApprover, savedApprover } from '../core/actions';
import { approvalFacts } from '../core/approvalFacts';
import { useData } from './useData';
import * as repo from '../db/repo';

const LEVEL: Record<number, { text: string; tone: 'warn' | 'bad'; risk: string }> = {
  2: { text: 'רמה 2 · פעולה חיצונית', tone: 'warn', risk: 'משפיע על דבר מחוץ ל־SUPER AGENT' },
  3: { text: 'רמה 3 · בלתי הפיכה', tone: 'bad', risk: 'אי אפשר לבטל אחרי הביצוע' },
};
const CONFIRM_WORD = 'מאשרת';

/** One pending action: what, where, impact, risk; level 3 needs the confirmation word typed. */
export function ApprovalCard({ a }: { a: Approval }) {
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [change, setChange] = useState('');
  const [who, setWho] = useState('');
  React.useEffect(() => { savedApprover().then(setWho).catch(() => {}); }, []);
  const [run] = useData(async (db) => (a.run_id ? repo.getRun(db, a.run_id) : null), [a.run_id]);
  const f = approvalFacts(a, run?.goal);
  const lv = LEVEL[a.level] ?? LEVEL[2];
  const tool = TOOL_MAP[a.tool];
  const act = async (ok: boolean, changeText?: string) => {
    setBusy(true); setErr(null);
    try { const name = await rememberApprover(who); await resolveApproval(a.id, ok, name, changeText); } catch (e: any) { setErr(hebrewError(e)); } finally { setBusy(false); }
  };
  const needsWord = a.level >= 3;
  return (
    <View style={{ gap: 8, borderWidth: 1, borderColor: a.level >= 3 ? C.danger : C.warning, borderRadius: 14, padding: 12, backgroundColor: C.surface }} accessibilityLabel={`בקשת אישור: ${a.summary}`}>
      <Row style={{ justifyContent: 'space-between' }}><Badge text={lv.text} tone={lv.tone} /><P dim>{new Date(a.created_at).toLocaleString('he-IL')}</P></Row>
      <P style={{ fontWeight: '700' }}>{f.what}</P>
      <P dim><P style={{ fontWeight: '700' }}>למה: </P>{f.why}</P>
      <P dim><P style={{ fontWeight: '700' }}>מה יקרה: </P>{f.result}</P>
      <P dim><P style={{ fontWeight: '700' }}>אפשר לבטל? </P>{f.reversible}</P>
      <P dim><P style={{ fontWeight: '700' }}>עלות: </P>{f.cost}</P>
      <P dim><P style={{ fontWeight: '700' }}>אילו נתונים יוצאים: </P>{f.data}</P>
      <P dim><P style={{ fontWeight: '700' }}>אם לא תאשרי: </P>{f.ifDeclined}</P>
      <P dim>סיכון: {lv.risk}</P>
      <Field label="מי מחליט/ה? (נרשם ביומן)" value={who} onChangeText={setWho} autoCorrect={false} />
      {needsWord ? <Field label={`כדי לאשר, כתבי "${CONFIRM_WORD}"`} value={typed} onChangeText={setTyped} autoCorrect={false} /> : null}
      {err ? <P style={{ color: C.danger }}>{err}</P> : null}
      <Row>
        <View style={{ flex: 1 }}><Button small kind={a.level >= 3 ? 'danger' : 'primary'} title="לאשר ולבצע" busy={busy} disabled={!who.trim() || (needsWord && typed.trim() !== CONFIRM_WORD)} onPress={() => act(true)} /></View>
        <View style={{ flex: 1 }}><Button small kind="ghost" title="לדחות" disabled={busy || !who.trim()} onPress={() => act(false)} /></View>
      </Row>
      <Button small kind="quiet" title="לבטל את הבקשה (לא דחייה)" disabled={busy || !who.trim()} onPress={async () => { setBusy(true); setErr(null); try { await cancelPendingApproval(a.id, await rememberApprover(who)); } catch (e: any) { setErr(hebrewError(e)); } finally { setBusy(false); } }} />
      {changing ? <View style={{ gap: 6 }}>
        <Field label="מה לשנות לפני שהסוכן מבקש שוב?" value={change} onChangeText={setChange} multiline />
        <Button small kind="quiet" title="לשלוח בקשת שינוי" busy={busy} disabled={!change.trim()} onPress={() => act(false, change)} />
      </View> : <Button small kind="quiet" title="לבקש שינוי" disabled={busy} onPress={() => setChanging(true)} />}
    </View>
  );
}
