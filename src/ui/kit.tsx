import React, { useEffect, useRef } from 'react';
import { View, Text, Pressable, StyleSheet, Animated, AccessibilityInfo, ActivityIndicator, TextInput, ScrollView, type ViewStyle, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C, R, S } from './theme';

export function Screen({ children, scroll = true, padded = true }: { children: React.ReactNode; scroll?: boolean; padded?: boolean }) {
  const inner = <View style={[{ gap: S.md }, padded && { padding: S.lg }]}>{children}</View>;
  return (
    <SafeAreaView style={st.screen} edges={['top']}>
      {scroll ? <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">{inner}</ScrollView> : <View style={[{ flex: 1 }, padded && { padding: S.lg }]}>{children}</View>}
    </SafeAreaView>
  );
}

export const H1 = ({ children }: { children: React.ReactNode }) => <Text style={st.h1} accessibilityRole="header">{children}</Text>;
export const H2 = ({ children }: { children: React.ReactNode }) => <Text style={st.h2} accessibilityRole="header">{children}</Text>;
export const P = ({ children, dim, style, selectable }: { children: React.ReactNode; dim?: boolean; style?: any; selectable?: boolean }) => <Text selectable={selectable} style={[st.p, dim && { color: C.textDim }, style]}>{children}</Text>;

export function Card({ children, style, title, right }: { children?: React.ReactNode; style?: ViewStyle; title?: string; right?: React.ReactNode }) {
  return (
    <FadeIn style={[st.card, style]}>
      {title ? <View style={st.cardHead}><Text style={st.cardTitle}>{title}</Text>{right}</View> : null}
      {children}
    </FadeIn>
  );
}

/** A gentle fade and rise when a card first appears; skipped when the phone asks for less motion. */
function FadeIn({ children, style }: { children?: React.ReactNode; style: any }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let done = false;
    (typeof AccessibilityInfo.isReduceMotionEnabled === 'function' ? AccessibilityInfo.isReduceMotionEnabled() : Promise.resolve(false)).then((reduce) => { if (done) return; if (reduce) v.setValue(1); else Animated.timing(v, { toValue: 1, duration: 220, useNativeDriver: true }).start(); }).catch(() => v.setValue(1));
    return () => { done = true; };
  }, [v]);
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }]}>{children}</Animated.View>;
}

export function Button({ title, onPress, kind = 'primary', disabled, busy, small, icon }: { title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger' | 'quiet'; disabled?: boolean; busy?: boolean; small?: boolean; icon?: React.ReactNode }) {
  const bg = kind === 'primary' ? C.accent : kind === 'danger' ? C.danger : kind === 'quiet' ? C.surface2 : 'transparent';
  const fg = kind === 'primary' || kind === 'danger' ? C.accentText : C.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }} onPress={onPress} disabled={disabled || busy} hitSlop={4}
      style={({ pressed }) => [st.btn, small && st.btnSmall, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }, kind === 'ghost' && { borderWidth: 1, borderColor: C.border }]}>
      {busy ? <ActivityIndicator color={fg} /> : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{icon}<Text style={[st.btnText, { color: fg }, small && { fontSize: 14 }]}>{title}</Text></View>}
    </Pressable>
  );
}

export function Badge({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'good' | 'bad' | 'warn' | 'info' }) {
  const color = { neutral: C.textDim, good: C.success, bad: C.danger, warn: C.warning, info: C.info }[tone];
  return <View style={[st.badge, { borderColor: color }]}><Text style={[st.badgeText, { color }]}>{text}</Text></View>;
}

export function Field(props: TextInputProps & { label?: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={st.label}>{label}</Text> : null}
      <TextInput placeholderTextColor={C.muted} {...rest} accessibilityLabel={label ?? rest.accessibilityLabel ?? rest.placeholder} style={[st.input, rest.multiline && { minHeight: 90, textAlignVertical: 'top' }, style]} />
    </View>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: S.sm, flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Chip({ text, active, onPress }: { text: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={text} accessibilityState={{ selected: !!active }} hitSlop={4} style={[st.chip, active && { backgroundColor: C.accent, borderColor: C.accent }]}>
      <Text style={[st.chipText, active && { color: C.accentText }]}>{text}</Text>
    </Pressable>
  );
}

/** Loading or error state with a retry, used while data is not there yet. */
export function LoadState({ error, onRetry }: { error?: string | null; onRetry?: () => void }) {
  if (error) return (
    <View style={{ gap: S.sm, padding: S.lg, alignItems: 'center' }} accessibilityRole="alert">
      <Text style={[st.p, { color: C.danger, textAlign: 'center' }]}>לא הצלחתי לטעון: {error}</Text>
      {onRetry ? <Button small kind="quiet" title="לנסות שוב" onPress={onRetry} /> : null}
    </View>
  );
  return <View style={{ padding: S.lg, alignItems: 'center', gap: S.sm }} accessibilityLabel="טוען"><ActivityIndicator color={C.accent} /><Text style={[st.p, { color: C.muted }]}>טוען…</Text></View>;
}

export function Empty({ text }: { text: string }) { return <Text style={[st.p, { color: C.muted, textAlign: 'center', padding: S.lg }]}>{text}</Text>; }

export const statusTone = (s: string): 'good' | 'bad' | 'warn' | 'info' | 'neutral' =>
  ['done', 'ready', 'executed', 'approved', 'passed', 'verified'].includes(s) ? 'good'
    : ['failed', 'rejected', 'needs_fix', 'cancelled', 'blocked', 'stuck'].includes(s) ? 'bad'
      : ['pending', 'waiting_approval', 'queued', 'needs_integration'].includes(s) ? 'warn'
        : ['running', 'doing', 'planning', 'coding', 'testing', 'in_progress', 'active'].includes(s) ? 'info' : 'neutral';

export const STATUS_HE: Record<string, string> = {
  todo: 'לביצוע', doing: 'בביצוע', done: 'הושלם', blocked: 'חסום', cancelled: 'בוטל',
  running: 'רץ', waiting_approval: 'ממתין לאישור', failed: 'נכשל',
  queued: 'בתור', pending: 'ממתין', approved: 'אושר', rejected: 'נדחה', executed: 'בוצע',
  new: 'חדש', planning: 'מתכנן', coding: 'כותב קוד', testing: 'בודק', ready: 'מוכן', needs_fix: 'נשארו תקלות', needs_integration: 'נדרש חיבור תשתית',
  in_progress: 'בביצוע', skipped: 'דולג', active: 'בביצוע', paused: 'מושהה', stuck: 'תקוע',
  verified: 'הושלם ונבדק', partial: 'חלקי', planned: 'מתוכנן בלבד', waiting: 'ממתין',
};
export const he = (s: string) => STATUS_HE[s] ?? s;

export const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  h1: { color: C.text, fontSize: 26, fontWeight: '800' },
  h2: { color: C.text, fontSize: 19, fontWeight: '700', marginTop: S.sm },
  p: { color: C.text, fontSize: 15, lineHeight: 22 },
  card: { backgroundColor: C.surface, borderRadius: R.lg, padding: S.lg, gap: S.sm, borderWidth: 1, borderColor: C.border },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: C.text, fontSize: 17, fontWeight: '700' },
  btn: { minHeight: 48, borderRadius: R.md, paddingHorizontal: S.lg, alignItems: 'center', justifyContent: 'center' },
  btnSmall: { minWidth: 44,  minHeight: 44, paddingHorizontal: S.md },
  btnText: { fontSize: 16, fontWeight: '700' },
  badge: { borderWidth: 1, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 2, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '700' },
  label: { color: C.textDim, fontSize: 14 },
  input: { backgroundColor: C.surface2, color: C.text, borderRadius: R.md, borderWidth: 1, borderColor: C.border, padding: S.md, fontSize: 16, writingDirection: 'rtl' },
  chip: { borderWidth: 1, borderColor: C.border, borderRadius: 99, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: 'center', backgroundColor: C.surface },
  chipText: { color: C.text, fontSize: 14 },
});
