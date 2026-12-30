import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/ui/theme';
import { useData } from '../../src/ui/useData';
import * as repo from '../../src/db/repo';

export default function TabsLayout() {
  const [pending] = useData((db) => repo.listApprovals(db, 'pending'));
  const icon = (name: keyof typeof Ionicons.glyphMap) => ({ color, size }: { color: any; size: number }) => <Ionicons name={name} color={color} size={size} />;
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarStyle: { backgroundColor: C.surface, borderTopColor: C.border, height: 64, paddingBottom: 8 },
      tabBarActiveTintColor: C.accent, tabBarInactiveTintColor: C.muted, tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
    }}>
      <Tabs.Screen name="index" options={{ title: 'בית', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="chat" options={{ title: 'צ׳אט', tabBarIcon: icon('chatbubbles') }} />
      <Tabs.Screen name="hub" options={{ title: 'מרכז משימות', tabBarIcon: icon('git-network') }} />
      <Tabs.Screen name="suppliers" options={{ title: 'ספקים', tabBarIcon: icon('pricetags') }} />
      <Tabs.Screen name="studio" options={{ title: 'סטודיו', tabBarIcon: icon('construct') }} />
      <Tabs.Screen name="control" options={{ title: 'בקרה', tabBarIcon: icon('grid'), tabBarBadge: pending?.length ? pending.length : undefined }} />
      <Tabs.Screen name="settings" options={{ title: 'הגדרות', tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}
