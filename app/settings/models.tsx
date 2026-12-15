import React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';

/** superagent://settings/models?provider=groq opens Settings with that provider's key field ready. */
export default function ModelsLink() {
  const { provider } = useLocalSearchParams<{ provider?: string }>();
  const id = typeof provider === 'string' && /^[a-z0-9_-]{1,40}$/.test(provider) ? provider : '';
  return <Redirect href={id ? { pathname: '/settings', params: { provider: id } } : '/settings'} />;
}
