/** Pure helpers for showing a builder job inside the chat that started it. */

export interface BuilderStepLike {
  tool: string | null;
  input: string;
  output: string;
  ok: number;
}

const BUILDER_TOOLS = new Set(['builder_create_app', 'builder_create_product', 'builder_change_app']);

/**
 * Project ids a run actually started, in order, without duplicates.
 * Reads the tool input first (builder_change_app carries project_id there),
 * then the tool output text ("פרויקט #12" / "בפרויקט #12").
 */
export function builderProjectIdsFromSteps(steps: BuilderStepLike[]): number[] {
  const ids: number[] = [];
  for (const s of steps) {
    if (!s.tool || !BUILDER_TOOLS.has(s.tool) || !s.ok) continue;
    let id: number | null = null;
    try {
      const args = JSON.parse(s.input || '{}');
      const fromInput = Number(args.project_id ?? args.projectId);
      if (Number.isInteger(fromInput) && fromInput > 0) id = fromInput;
    } catch { /* fall through to output text */ }
    if (id == null) {
      const m = (s.output || '').match(/פרויקט[^#\d]{0,20}#(\d+)/);
      if (m) id = Number(m[1]);
    }
    if (id != null && id > 0 && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Last non-empty log lines, newest last, capped so the chat card stays short. */
export function lastLogLines(log: string | null | undefined, max = 3): string[] {
  return (log || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(-max);
}

export type BuildPhase = 'queued' | 'working' | 'ready' | 'needs_fix' | 'needs_integration' | 'failed' | 'cancelled' | 'unknown';

/** One honest phase from the project status and its latest job status. */
export function buildPhase(projectStatus: string, jobStatus?: string | null): BuildPhase {
  if (projectStatus === 'ready') return 'ready';
  if (projectStatus === 'needs_fix') return 'needs_fix';
  if (projectStatus === 'needs_integration') return 'needs_integration';
  if (projectStatus === 'cancelled' || jobStatus === 'cancelled') return 'cancelled';
  if (jobStatus === 'failed') return 'failed';
  if (['planning', 'coding', 'testing'].includes(projectStatus) || jobStatus === 'running') return 'working';
  if (projectStatus === 'new' || jobStatus === 'queued') return 'queued';
  return 'unknown';
}

export const BUILD_PHASE_HE: Record<BuildPhase, string> = {
  queued: 'הבנייה בתור',
  working: 'הבנייה רצה עכשיו',
  ready: 'האפליקציה מוכנה',
  needs_fix: 'הבנייה הסתיימה ונשארו תקלות בבדיקות',
  needs_integration: 'הבנייה הסתיימה, נדרש חיבור תשתית',
  failed: 'הבנייה נכשלה',
  cancelled: 'הבנייה בוטלה',
  unknown: 'מצב הבנייה לא ידוע',
};

/** A preview can open only when a version was actually saved. */
export function canOpenPreview(currentVersion: number): boolean {
  return Number.isInteger(currentVersion) && currentVersion > 0;
}
