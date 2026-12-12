import { Alert, Platform } from 'react-native';
/** Ask before something that can't be undone. Works on the phone and in the web preview. */
export function confirmAsk(title: string, message: string, ok = 'מחיקה'): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(`${title}\n${message}`) : true);
  return new Promise((res) => Alert.alert(title, message, [
    { text: 'ביטול', style: 'cancel', onPress: () => res(false) }, { text: ok, style: 'destructive', onPress: () => res(true) },
  ], { cancelable: true, onDismiss: () => res(false) }));
}
