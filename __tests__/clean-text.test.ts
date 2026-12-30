import { cleanProviderText } from '../src/agent/cleanText';

test('unwraps a chat-completion JSON wrapped inside text', () => {
  const wrapped = JSON.stringify({ choices: [{ message: { content: 'תשובה נקייה' } }] });
  expect(cleanProviderText(wrapped)).toBe('תשובה נקייה');
});

test('unwraps fenced JSON and leaves plain text alone', () => {
  expect(cleanProviderText('```json\n{"text":"שלום"}\n```')).toBe('שלום');
  expect(cleanProviderText('טקסט רגיל')).toBe('טקסט רגיל');
});
