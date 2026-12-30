import { hebrewError } from '../src/core/hebrewError';

describe('hebrewError: user-facing errors are Hebrew only', () => {
  test('known English provider errors map to Hebrew', () => {
    expect(hebrewError(new Error('Network request failed'))).toContain('אין חיבור');
    expect(hebrewError(new Error('API key not valid'))).toContain('המפתח');
    expect(hebrewError(new Error('429 rate limit'))).toContain('עמוס');
    expect(hebrewError(new Error('run not found'))).toContain('הריצה לא נמצאה');
  });
  test('unknown English never leaks through', () => {
    const out = hebrewError(new Error('something exploded internally xyz'));
    expect(out).not.toContain('exploded');
    expect(/[\u0590-\u05FF]/.test(out)).toBe(true);
  });
  test('mixed Hebrew and English provider text is replaced with a Hebrew-safe fallback', () => {
    const out = hebrewError(new Error('הפעולה נכשלה: upstream connection reset by peer'));
    expect(out).toMatch(/[\\u0590-\\u05FF]/);
    expect(out).not.toContain('upstream');
    expect(out).not.toContain('connection reset');
  });
  test('Hebrew errors and .hebrew pass through', () => {
    expect(hebrewError(new Error('הענן לא מחובר.'))).toBe('הענן לא מחובר.');
    expect(hebrewError({ hebrew: 'אין חיבור לענן.', message: 'network' })).toBe('אין חיבור לענן.');
  });
});
