import React, { useState } from 'react';
import { View } from 'react-native';
import { P, Button, Badge, Row, Field } from './kit';
import { C } from './theme';
import type { Approval } from '../db/types';
import { TOOL_MAP } from '../agent/tools';
import { resolveApproval } from '../core/actions';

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
  const lv = LEVEL[a.level] ?? LEVEL[2];
  const tool = TOOL_MAP[a.tool];
  const act = async (ok: boolean) => {
    setBusy(true); setErr(null);
    try { await resolveApproval(a.id, ok); } catch (e: any) { setErr(String(e?.message ?? e)); } finally { setBusy(false); }
  };
  const needsWord = a.level >= 3;
  return (
    <View style={{ gap: 8, borderWidth: 1, borderColor: a.level >= 3 ? C.danger : C.warning, borderRadius: 14, padding: 12, backgroundColor: C.surface }} accessibilityLabel={`בקשת אישור: ${a.summary}`}>
      <Row style={{ justifyContent: 'space-between' }}><Badge text={lv.text} tone={lv.tone} /><P dim>{new Date(a.created_at).toLocaleString('he-IL')}</P></Row>
      <P style={{ fontWeight: '700' }}>{a.summary}</P>
      <P dim>פעולה: {tool?.label ?? a.tool}</P>
      {a.impact ? <P dim>השפעה: {a.impact}</P> : null}
      <P dim>סיכון: {lv.risk}</P>
      {needsWord ? <Field label={`כדי לאשר, כתבי "${CONFIRM_WORD}"`} value={typed} onChangeText={setTyped} autoCorrect={false} /> : null}
      {err ? <P style={{ color: C.danger }}>{err}</P> : null}
      <Row>
        <View style={{ flex: 1 }}><Button small kind={a.level >= 3 ? 'danger' : 'primary'} title="לאשר ולבצע" busy={busy} disabled={needsWord && typed.trim() !== CONFIRM_WORD} onPress={() => act(true)} /></View>
        <View style={{ flex: 1 }}><Button small kind="ghost" title="לא לבצע" disabled={busy} onPress={() => act(false)} /></View>
      </Row>
    </View>
  );
}
