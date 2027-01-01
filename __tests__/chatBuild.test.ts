import { builderProjectIdsFromSteps, buildPhase, canOpenPreview, lastLogLines } from '../src/core/chatBuild';

const step = (tool: string, input: string, output: string, ok = 1) => ({ tool, input, output, ok });

describe('builder progress inside chat', () => {
  it('finds created projects from tool output, in order, without duplicates', () => {
    const ids = builderProjectIdsFromSteps([
      step('builder_create_app', '{"description":"יומן פטריות"}', 'פרויקט אפליקציה #7 נוצר והבנייה נכנסה לתור'),
      step('builder_create_product', '{"description":"מתכנן קמפינג"}', 'מוצר "קמפינג" נוצר בפרויקט #9, עבודת בנייה #3'),
      step('builder_create_app', '{"description":"שוב"}', 'פרויקט אפליקציה #7 נוצר והבנייה נכנסה לתור'),
    ]);
    expect(ids).toEqual([7, 9]);
  });

  it('finds a changed project from the tool input and ignores failures and other tools', () => {
    const ids = builderProjectIdsFromSteps([
      step('builder_change_app', '{"project_id":12,"request":"להוסיף דוח"}', 'בקשת השינוי נכנסה לתור (עבודה #5)'),
      step('builder_create_app', '{"description":"x"}', 'פרויקט אפליקציה #13 נוצר', 0),
      step('list_apps', '{}', '3 אפליקציות'),
      step('builder_create_app', 'not json', 'אין מספר כאן'),
    ]);
    expect(ids).toEqual([12]);
  });

  it('maps project and job status to one honest phase', () => {
    expect(buildPhase('new', 'queued')).toBe('queued');
    expect(buildPhase('coding', 'running')).toBe('working');
    expect(buildPhase('testing', null)).toBe('working');
    expect(buildPhase('ready', 'done')).toBe('ready');
    expect(buildPhase('needs_fix', 'done')).toBe('needs_fix');
    expect(buildPhase('needs_integration', 'done')).toBe('needs_integration');
    expect(buildPhase('coding', 'failed')).toBe('failed');
    expect(buildPhase('cancelled', null)).toBe('cancelled');
    expect(buildPhase('weird', null)).toBe('unknown');
  });

  it('keeps only the last progress lines and opens preview only with a saved version', () => {
    expect(lastLogLines('[10:00] אחד\n\n[10:01] שניים\n[10:02] שלוש\n[10:03] ארבע\n')).toEqual([
      '[10:01] שניים', '[10:02] שלוש', '[10:03] ארבע',
    ]);
    expect(lastLogLines(null)).toEqual([]);
    expect(canOpenPreview(0)).toBe(false);
    expect(canOpenPreview(1)).toBe(true);
  });
});
