import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Card, P, Button } from './kit';
import { FIRST_MINUTE } from '../core/firstMinute';

/** אבן 2: מסך הערך בדקה הראשונה. דוגמה ממלאת את הצ׳אט, לא שולחת. */
export function FirstMinuteCard({ hasModel }: { hasModel: boolean }) {
  return (
    <Card title={FIRST_MINUTE.title}>
      <P>{FIRST_MINUTE.what}</P>
      <P dim>{FIRST_MINUTE.why}</P>
      {FIRST_MINUTE.steps.map((s, i) => (
        <P key={s} dim>{i + 1}. {s}</P>
      ))}
      <P>{FIRST_MINUTE.firstStep}</P>
      <View style={{ gap: 8 }}>
        {FIRST_MINUTE.examples.map((ex) => (
          <Button
            key={ex}
            small
            kind="ghost"
            title={ex}
            onPress={() => router.push({ pathname: '/chat', params: { prompt: ex } })}
          />
        ))}
      </View>
      {!hasModel && <P dim>{FIRST_MINUTE.needsModel}</P>}
    </Card>
  );
}
