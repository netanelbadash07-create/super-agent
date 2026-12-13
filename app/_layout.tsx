import React, { useEffect, useState } from 'react';
import { I18nManager, Platform, View, Text, ActivityIndicator, AppState } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { initServices, loadSettings, kickJobs } from '../src/core/services';
import { runDueAutomations } from '../src/core/automations';
import { startCloudLoop, syncCloud } from '../src/core/cloud';
import { QaHost } from '../src/ui/QaHost';
import { registerBackground } from '../src/core/background';
import { C } from '../src/ui/theme';

if (Platform.OS !== 'web' && !I18nManager.isRTL) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
}
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  document.documentElement.dir = 'rtl';
  document.documentElement.lang = 'he';
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      try {
        await initServices();
        await loadSettings();
        setReady(true);
        runDueAutomations().catch(() => {});
        startCloudLoop();
        registerBackground().catch(() => {});
      } catch (e: any) { setError(String(e?.message ?? e)); }
    })();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') { kickJobs(); runDueAutomations().catch(() => {}); syncCloud().catch(() => {}); } else if (s === 'background') { syncCloud().catch(() => {}); } });
    return () => sub.remove();
  }, []);
  if (error) return <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'center', padding: 24 }}><Text style={{ color: C.danger, fontSize: 16 }}>שגיאה בפתיחת האפליקציה: {error}</Text></View>;
  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'center', alignItems: 'center' }}><ActivityIndicator color={C.accent} size="large" /></View>;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {Platform.OS === 'web' ? (
        <View style={{ backgroundColor: C.warning, paddingVertical: 6, paddingHorizontal: 12 }}>
          <Text style={{ color: '#1a1200', fontSize: 13, fontWeight: '600' }}>גרסת תצוגה באינטרנט. בתצוגה בתוך Claude החיבור ל־Gemini ולענן חסום, ולכן הסוכן, הסטודיו והענן עובדים רק באפליקציה בטלפון.</Text>
        </View>
      ) : null}
      <Stack screenOptions={{ headerStyle: { backgroundColor: C.surface }, headerTintColor: C.text, contentStyle: { backgroundColor: C.bg }, headerTitleStyle: { fontWeight: '700' } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="studio/[id]" options={{ title: 'פרויקט בסטודיו' }} />
      </Stack>
      <QaHost />
    </SafeAreaProvider>
  );
}
