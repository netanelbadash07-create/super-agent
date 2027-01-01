import { FIRST_MINUTE } from '../src/core/firstMinute';

describe('stone 2 first minute', () => {
  test('answers what, why and first step in plain Hebrew', () => {
    expect(FIRST_MINUTE.what.length).toBeGreaterThan(20);
    expect(FIRST_MINUTE.why.length).toBeGreaterThan(20);
    expect(FIRST_MINUTE.firstStep).toContain('הצעד הראשון');
    expect(FIRST_MINUTE.steps).toHaveLength(3);
  });

  test('states approval gate and zero-cost default, no inflated promise', () => {
    const all = [FIRST_MINUTE.what, FIRST_MINUTE.why, ...FIRST_MINUTE.steps].join(' ');
    expect(all).toContain('לאישורך');
    expect(all).toContain('אפס עלות');
    expect(all).not.toMatch(/הכול|מובטח|בלי מגבלה|לנצח/);
  });

  test('examples are distinct short prompts that only fill the chat', () => {
    expect(new Set(FIRST_MINUTE.examples).size).toBe(FIRST_MINUTE.examples.length);
    for (const ex of FIRST_MINUTE.examples) expect(ex.split(' ').length).toBeLessThanOrEqual(10);
    expect(FIRST_MINUTE.firstStep).toContain('בלי להישלח');
  });
});
