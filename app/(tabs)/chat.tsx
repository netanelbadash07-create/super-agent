import { hebrewError } from '../../src/core/hebrewError';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Field, Chip, P, Empty, st } from '../../src/ui/kit';
import { C, S } from '../../src/ui/theme';
import { useData } from '../../src/ui/useData';
import { RunCard } from '../../src/ui/RunCard';
import * as repo from '../../src/db/repo';
import { initServices, device, loadSettings, hasAi } from '../../src/core/services';
import { sendToAgent, sendIncognito } from '../../src/core/actions';
import { cancelRun } from '../../src/agent/agent';
import { pickAttachment, type Picked } from '../../src/core/pick';
import { emitChange } from '../../src/core/bus';
import { MicButton } from '../../src/ui/MicButton';
import { useLocalSearchParams } from 'expo-router';
import { ConversationManager } from '../../src/ui/ConversationManager';

const SUGGESTIONS = [
  'בנה לי אפליקציה לניהול לקוחות והכנסות',
  'תכין לי תוכנית עבודה לשבוע ותיצור משימות',
  'תכין הצעת מחיר כ־PDF',
  'מה המצב של הפרויקטים שלי?',
  'הרץ בדיקת מוצר עם צוות מומחים',
  'תכנון עם צוות מומחים',
  'סקירת אבטחה עם צוות מומחים',
  'סקירת עיצוב עם צוות מומחים',
];

export default function Chat() {
  const [convId, setConvId] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [att, setAtt] = useState<Picked | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [manage, setManage] = useState(false);
  const [incognito, setIncognito] = useState(false);
  const [secretMsgs, setSecretMsgs] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const listRef = useRef<FlatList>(null);
  const params = useLocalSearchParams<{ prompt?: string }>();
  useEffect(() => { if (typeof params.prompt === 'string' && params.prompt) setText(params.prompt); }, [params.prompt]);

  const [convs] = useData((db) => repo.listConversations(db));
  useEffect(() => {
    if (convId == null && convs) {
      if (convs.length) setConvId(convs[0].id);
      else initServices().then((db) => repo.createConversation(db, 'שיחה ראשית')).then((c) => { setConvId(c.id); emitChange(); });
    }
  }, [convs, convId]);
  useEffect(() => {
    if (convId != null && convs) initServices().then((db) => repo.getConversation(db, convId)).then((c) => { if (!c) setConvId(null); });
  }, [convs, convId]);
  const [msgs] = useData(async (db) => (convId ? repo.listMessages(db, convId) : []), [convId]);
  const [activeRun] = useData(async (db) => (convId ? (await repo.listRuns(db, 5)).find((r) => r.conversation_id === convId && r.status === 'running') ?? null : null), [convId], 1500);
  // סטטוס חי של מומחי team_review (ממתין / רץ / סיים / נכשל)
  const [specialistSteps] = useData(async (db) => {
    if (!activeRun) return [];
    const steps = await repo.listSteps(db, activeRun.id);
    // נשאיר רק את הסטטוס האחרון לכל role
    const byRole = new Map<string, { role: string; status: string; attempt: number; output: string }>();
    for (const s of steps.filter((x) => x.kind === 'specialist' && x.tool === 'team_review')) {
      let role = '', status = '', attempt = 0;
      try {
        const inp = JSON.parse(s.input || '{}');
        role = inp.role || '';
        status = inp.status || '';
        attempt = inp.attempt || 0;
      } catch { /* ignore */ }
      const m = (s.detail || '').match(/status=(\w+)\s+role=(\S+)/);
      if (m) { status = status || m[1]; role = role || m[2]; }
      if (!role) continue;
      byRole.set(role, { role, status, attempt, output: (s.output || '').slice(0, 80) });
    }
    return Array.from(byRole.values());
  }, [activeRun?.id], 800);

  const scrollToLatest = (animated = true) => { listRef.current?.scrollToEnd({ animated }); };
  useEffect(() => {
    const t = setTimeout(() => scrollToLatest(false), 120);
    return () => clearTimeout(t);
  }, [convId, incognito, msgs?.length, secretMsgs.length]);

  // Voice mode: a finished dictation is sent by itself, and the agent's answer is read aloud.
  const [voice, setVoice] = useState(false);
  const awaitingSpeech = useRef<number | null>(null);
  useEffect(() => { initServices().then((db) => repo.getSetting(db, 'voice_mode')).then((v) => setVoice(v === '1')).catch(() => {}); }, []);
  const toggleVoice = async () => {
    const v = !voice; setVoice(v);
    if (!incognito) { try { await repo.setSetting(await initServices(), 'voice_mode', v ? '1' : ''); } catch (e: any) { setErr(hebrewError(e)); } }
  };
  useEffect(() => {
    const after = awaitingSpeech.current;
    if (after == null || !msgs?.length) return;
    const reply = msgs.find((m) => m.id > after && m.role === 'assistant');
    if (reply) { awaitingSpeech.current = null; device.speak(reply.text).catch(() => {}); }
  }, [msgs]);

  const send = async (t = text) => {
    const body = t.trim();
    if (!body || sending || (!incognito && !convId)) return;
    setErr(null);
    const s = await loadSettings();
    if (!hasAi(s)) { setErr('צריך קודם לחבר מודל במנהל המודלים בהגדרות.'); return; }
    const a = att;
    if (incognito && a) { setErr('במצב חסוי אי אפשר לצרף קובץ.'); return; }
    setText(''); setAtt(null); setSending(true);
    if (voice && !incognito) awaitingSpeech.current = msgs?.length ? msgs[msgs.length - 1].id : 0;
    try {
      if (incognito) {
        const hist = secretMsgs;
        setSecretMsgs([...hist, { role: 'user', text: body }]);
        const reply = await sendIncognito(hist, body);
        setSecretMsgs([...hist, { role: 'user', text: body }, { role: 'assistant', text: reply }]);
      } else await sendToAgent(convId!, body, a ? [a.part] : [], a ? [a.name] : []);
    }
    catch (e: any) { setErr(hebrewError(e)); }
    finally { setSending(false); }
  };

  const attach = async () => {
    setErr(null);
    try { const p = await pickAttachment(); if (p) setAtt(p); } catch (e: any) { setErr(hebrewError(e)); }
  };

  const newConv = async () => {
    try {
      const db = await initServices();
      const c = await repo.createConversation(db, `שיחה ${new Date().toLocaleDateString('he-IL')}`);
      setConvId(c.id); emitChange();
    } catch (e: any) { setErr(hebrewError(e)); }
  };

  return (
    <SafeAreaView style={st.screen} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingHorizontal: S.lg, paddingTop: S.md, gap: S.sm }}>
          {/* The actions wrap so none is cut off on a 360px phone; only the conversation list scrolls sideways. */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip text={incognito ? '🕶 חסוי פעיל: לא נשמר, לא מסונכרן' : '🕶 מצב חסוי'} active={incognito} onPress={() => { setSecretMsgs([]); setText(''); setAtt(null); setErr(null); awaitingSpeech.current = null; setManage(false); setIncognito(!incognito); }} />
            {!incognito ? <>
              <Chip text="+ שיחה חדשה" onPress={newConv} />
              <Chip text="☰ ניהול שיחות" active={manage} onPress={() => setManage(!manage)} />
            </> : null}
          </View>
          {!incognito && convs?.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {convs.map((c) => <Chip key={c.id} text={c.title} active={c.id === convId} onPress={() => setConvId(c.id)} />)}
          </ScrollView> : null}
          {!incognito && manage ? <ScrollView style={{ maxHeight: 420 }}><ConversationManager current={convId} onOpen={setConvId} onClose={() => setManage(false)} /></ScrollView> : null}
          {incognito ? <P dim>הודעות במצב חסוי לא נשמרות בהיסטוריה המקומית ולא מסתנכרנות לענן. תוכן ההודעה עדיין נשלח לספק ה־AI שבחרת כדי לקבל תשובה; הספק עשוי לשמור אותו לפי המדיניות שלו. צירוף קבצים וניהול שיחות מושבתים במצב זה.</P> : null}
        </View>
        <FlatList
          ref={listRef}
          data={incognito ? secretMsgs.map((m, i) => ({ id: -i - 1, role: m.role, text: m.text, run_id: null })) as any : msgs ?? []}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ padding: S.lg, gap: S.md }}
          ListEmptyComponent={
            <View style={{ gap: S.md }}>
              <Empty text="כתבו לסוכן מה לעשות, בעברית. הוא יתכנן, יבצע עם כלים אמיתיים ויבקש אישור לפני פעולות רגישות." />
              {SUGGESTIONS.map((s) => <Chip key={s} text={s} onPress={() => send(s)} />)}
            </View>
          }
          renderItem={({ item }) => (
            <View style={{ alignItems: item.role === 'user' ? 'flex-start' : 'flex-end', gap: 6 }}>
              <View style={{ maxWidth: '88%', backgroundColor: item.role === 'user' ? C.accent : C.surface, borderRadius: 16, padding: 12, borderWidth: item.role === 'user' ? 0 : 1, borderColor: C.border }}>
                <Text selectable style={{ color: item.role === 'user' ? C.accentText : C.text, fontSize: 16, lineHeight: 23 }}>{item.text}</Text>
                {item.role === 'assistant' && (
                  <Pressable onPress={() => device.speak(item.text).catch(() => setErr('ההקראה בקול אינה זמינה במכשיר הזה.'))} accessibilityLabel="הקראה בקול" style={{ alignSelf: 'flex-end', marginTop: 4 }}>
                    <Ionicons name="volume-high" size={18} color={C.textDim} />
                  </Pressable>
                )}
              </View>
              {item.run_id ? <View style={{ width: '88%' }}><RunCard runId={item.run_id} /></View> : null}
            </View>
          )}
          ListFooterComponent={activeRun ? (
            <View style={{ gap: 6 }}>
              <P dim>הסוכן עובד…</P>
              {specialistSteps && specialistSteps.length > 0 ? (
                <View style={{ backgroundColor: C.surface, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: C.border, gap: 4 }}>
                  <P dim style={{ fontSize: 13 }}>צוות מומחים — סטטוס חי:</P>
                  {specialistSteps.map((s) => {
                    const he = s.status === 'waiting' ? 'ממתין' : s.status === 'running' ? 'רץ' : s.status === 'done' ? 'סיים' : s.status === 'failed' ? 'נכשל' : s.status;
                    const color = s.status === 'done' ? '#2e7d32' : s.status === 'failed' ? C.danger : s.status === 'running' ? C.accent : C.textDim;
                    return (
                      <View key={s.role} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={{ color, fontSize: 14, fontWeight: '600' }}>●</Text>
                        <Text style={{ color: C.text, fontSize: 14, flex: 1 }}>{s.role}: {he}{s.attempt > 0 ? ` (ניסיון ${s.attempt})` : ''}</Text>
                      </View>
                    );
                  })}
                </View>
              ) : null}
              <RunCard runId={activeRun.id} />
            </View>
          ) : sending ? <ActivityIndicator color={C.accent} /> : undefined}
        />
        {err ? <P style={{ color: C.danger, paddingHorizontal: S.lg }}>{err}</P> : null}
        <View style={{ flexDirection: 'row', paddingHorizontal: S.md, paddingTop: 4 }}>
          <Chip text={voice ? '🎙 מצב קולי פעיל: מדברים, והתשובה מוקראת' : '🎙 מצב קולי'} active={voice} onPress={toggleVoice} />
        </View>
        {att ? <P dim style={{ paddingHorizontal: S.lg }}>📎 {att.name} <Text onPress={() => setAtt(null)} style={{ color: C.danger }}> הסרה</Text></P> : null}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: S.md, borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.surface }}>
          {!incognito ? <Pressable onPress={attach} accessibilityLabel="צירוף קובץ" style={{ padding: 10 }}><Ionicons name="attach" size={26} color={C.textDim} /></Pressable> : null}
          <MicButton onText={(t, final) => { setText(t); if (voice && final && t.trim()) send(t); }} onError={setErr} />
          <View style={{ flex: 1 }}><Field value={text} onChangeText={setText} placeholder="מה לעשות?" multiline style={{ minHeight: 48, maxHeight: 140 }} /></View>
          <Pressable onPress={() => send()} disabled={sending || !text.trim()} accessibilityLabel="שליחה" style={{ backgroundColor: C.accent, borderRadius: 24, width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: sending || !text.trim() ? 0.5 : 1 }}>
            {sending ? <ActivityIndicator color={C.accentText} /> : <Ionicons name="send" size={22} color={C.accentText} style={{ transform: [{ scaleX: -1 }] }} />}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
