import * as SecureStore from 'expo-secure-store';
export const getSecret = (k: string) => SecureStore.getItemAsync(k);
export const setSecret = (k: string, v: string) => (v ? SecureStore.setItemAsync(k, v) : SecureStore.deleteItemAsync(k));
