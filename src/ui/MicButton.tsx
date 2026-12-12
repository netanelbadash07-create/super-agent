import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { C } from './theme';

/** Hold-free dictation in Hebrew: tap to start, tap again to stop. Uses the phone's own speech service, only after permission. */
export function MicButton({ onText, onError }: { onText: (t: string, final: boolean) => void; onError: (msg: string) => void }) {
  const [on, setOn] = useState(false);
  useSpeechRecognitionEvent('result', (e) => { const t = e.results?.[0]?.transcript ?? ''; if (t) onText(t, !!e.isFinal); });
  useSpeechRecognitionEvent('end', () => setOn(false));
  useSpeechRecognitionEvent('error', (e) => {
    setOn(false);
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    onError(e.error === 'not-allowed' ? 'אין הרשאה למיקרופון.' : e.error === 'language-not-supported' ? 'זיהוי דיבור בעברית לא זמין במכשיר הזה.' : 'זיהוי הדיבור נכשל.');
  });
  const toggle = async () => {
    if (on) { ExpoSpeechRecognitionModule.stop(); return; }
    try {
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) { onError('זיהוי דיבור לא זמין במכשיר הזה.'); return; }
      const p = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!p.granted) { onError('צריך לאשר גישה למיקרופון כדי להכתיב.'); return; }
      ExpoSpeechRecognitionModule.start({ lang: 'he-IL', interimResults: true, continuous: false });
      setOn(true);
    } catch { onError('זיהוי הדיבור לא זמין כאן.'); }
  };
  return (
    <Pressable onPress={toggle} accessibilityLabel={on ? 'עצירת הקלטה' : 'הכתבה בקול'} style={{ padding: 10 }}>
      <Ionicons name={on ? 'stop-circle' : 'mic'} size={26} color={on ? C.danger : C.textDim} />
    </Pressable>
  );
}
