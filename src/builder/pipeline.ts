import type { Db } from '../db/types';
import * as repo from '../db/repo';
import type { AiEngine } from '../ai/gemini';
import { roleById } from '../agent/roles';
import { parseFileBlocks, staticCheck, securityCheck, runtimeIssues, bundle, TEST_HARNESS, type GenFile, type RuntimeReport, type StaticIssue } from './files';

export interface BuilderDeps {
  db: Db;
  engine: () => AiEngine;
  /** The engine for one role (planner, designer, developer, qa), when she gave that role its own model. */
  engineFor?: (role: string) => AiEngine;
  /** Runs the bundled HTML in an isolated browser and returns the harness report (null on timeout). */
  runtimeTest: (html: string, projectId: number) => Promise<RuntimeReport | null>;
  log: (line: string) => Promise<void>;
  isCancelled: () => Promise<boolean>;
  saveCheckpoint: (cp: Checkpoint) => Promise<void>;
}

export interface Spec {
  name: string; summary: string; users: string[];
  screens: { name: string; purpose: string; elements?: string[] }[];
  data: { entity: string; fields: string[] }[];
  flows: string[];
  design: { primary: string; background: string; style: string; text?: string; accent?: string; font?: string; radius?: number; components?: string[]; screens?: { name: string; layout: string }[] };
  success_criteria: string[]; assumptions: string[];
}

export interface Checkpoint { stage?: 'spec' | 'code' | 'qa' | 'done'; version?: number; fixRounds?: number; report?: QaReport }
export interface QaReport { passed: boolean; issues: StaticIssue[]; runtime: RuntimeReport | null; review: string }

const FILE_FORMAT = `החזר את כל הקבצים בפורמט הזה בדיוק, בלי שום טקסט אחר:
=== FILE: index.html ===
(התוכן המלא)
=== END FILE ===
=== FILE: styles.css ===
...
=== END FILE ===
=== FILE: app.js ===
...
=== END FILE ===`;

const TECH_RULES = `כללים טכניים מחייבים:
- אפליקציית ווב בקבצים index.html, styles.css, app.js (מותר עוד קבצי js/css אם צריך). JavaScript רגיל בלבד, בלי ספריות ובלי קישורים לאינטרנט, כדי שתעבוד גם בלי רשת.
- עברית מלאה, <html lang="he" dir="rtl">, viewport לטלפון, עיצוב מודרני ונקי שמתאים למסך טלפון, נגיש (label לשדות, ניגודיות טובה, כפתורים גדולים).
- כל הנתונים נשמרים ב־localStorage תחת מפתח אחד עם שם האפליקציה, עם טיפול בשגיאות JSON.
- ניווט בין המסכים בתוך העמוד (טאבים או תפריט), בלי טעינת דפים.
- כל כפתור עובד. כל טופס בודק קלט ומציג הודעת שגיאה ברורה. אין alert למשוב רגיל; השתמש בהודעות בתוך העמוד.
- בלי eval, בלי new Function, בלי innerHTML עם קלט משתמש שלא עבר escape.
- קוד מלא ושלם בכל קובץ. אסור לכתוב TODO או "שאר הקוד".`;

function extractJson(text: string): any {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch {
    const m = t.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error('תשובת המודל לא הייתה JSON תקין');
  }
}

/** Section 21, step 1: up to 4 short questions whose answers would change what gets built. Empty when the request is clear. */
export async function clarifyingQuestions(engine: AiEngine, description: string): Promise<string[]> {
  const res = await engine.generate({
    system: roleById('planner')!.system,
    json: true, temperature: 0.3, maxOutputTokens: 1500,
    contents: [{ role: 'user', parts: [{ text: `המשתמשת רוצה לבנות אפליקציה: "${description}"
אילו שאלות קצרות (עד 4) הכי ישנו את מה שנבנה? שאל רק מה שבאמת חסר ואי אפשר להניח בסבירות. אם הבקשה ברורה, החזר רשימה ריקה.
החזר JSON בלבד: {"questions": ["..."]}` }] }],
  });
  const j = extractJson(res.text);
  return (Array.isArray(j?.questions) ? j.questions : []).map(String).map((q: string) => q.trim()).filter(Boolean).slice(0, 4);
}

/** Folds the answers into the request so the plan uses them. */
export function withAnswers(description: string, qa: { q: string; a: string }[]): string {
  const answered = qa.filter((x) => x.a.trim());
  return answered.length ? `${description}\n\nתשובות לשאלות הבהרה:\n${answered.map((x) => `- ${x.q} ${x.a.trim()}`).join('\n')}` : description;
}

const roleEng = (deps: BuilderDeps, role: string) => deps.engineFor?.(role) ?? deps.engine();

export async function makeSpec(deps: BuilderDeps, description: string): Promise<Spec> {
  const planner = roleById('planner')!, designer = roleById('designer')!;
  const res = await roleEng(deps, 'planner').generate({
    system: `${planner.system}\n${designer.system}`,
    json: true, temperature: 0.4, maxOutputTokens: 8000,
    contents: [{ role: 'user', parts: [{ text: `תכנן אפליקציה לפי הבקשה הבאה. אם חסר מידע, הנח הנחות סבירות ורשום אותן ב־assumptions.

הבקשה: ${description}

החזר JSON בלבד במבנה:
{"name": "...", "summary": "...", "users": ["..."], "screens": [{"name": "...", "purpose": "...", "elements": ["..."]}], "data": [{"entity": "...", "fields": ["..."]}], "flows": ["..."], "design": {"primary": "#hex", "background": "#hex", "style": "..."}, "success_criteria": ["קריטריון שאפשר לבדוק"], "assumptions": ["..."]}
עד 6 מסכים, עד 8 קריטריונים.` }] }],
  });
  const s = extractJson(res.text);
  if (!s?.name || !Array.isArray(s.screens) || !s.screens.length) throw new Error('התוכנית שהתקבלה חסרה שם או מסכים');
  return {
    name: String(s.name), summary: String(s.summary ?? ''), users: s.users ?? [], screens: s.screens, data: s.data ?? [],
    flows: s.flows ?? [], design: s.design ?? { primary: '#2563eb', background: '#ffffff', style: '' },
    success_criteria: s.success_criteria ?? [], assumptions: s.assumptions ?? [],
  };
}

const HEX = /^#[0-9a-fA-F]{6}$/;
/** Relative brightness, for checking that text can be read on its background. */
function luminance(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrast(a: string, b: string) { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }

/** The designer's own step: colors, type, spacing and each screen's layout, checked for readable contrast.
 *  If the model's answer is unusable the plan keeps its first design, so a build never stops here. */
export async function designUi(deps: BuilderDeps, spec: Spec): Promise<{ design: Spec['design']; note: string }> {
  const designer = roleById('designer')!;
  try {
    const res = await roleEng(deps, 'designer').generate({
      system: designer.system, json: true, temperature: 0.5, maxOutputTokens: 2500,
      contents: [{ role: 'user', parts: [{ text: `עצב את הממשק לאפליקציה הזאת, לטלפון, מימין לשמאל ונגיש:
${JSON.stringify({ name: spec.name, summary: spec.summary, users: spec.users, screens: spec.screens, first_design: spec.design })}
החזר JSON בלבד: {"primary": "#hex", "background": "#hex", "text": "#hex", "accent": "#hex", "font": "...", "radius": 12, "style": "משפט אחד", "components": ["רכיב חוזר"], "screens": [{"name": "שם מסך מהרשימה", "layout": "איך המסך בנוי, מלמעלה למטה"}]}` }] }],
    });
    const d = extractJson(res.text);
    if (!d || !HEX.test(d.primary ?? '') || !HEX.test(d.background ?? '')) return { design: spec.design, note: 'המעצב לא החזיר עיצוב תקין, נשאר העיצוב מהתוכנית' };
    const text = HEX.test(d.text ?? '') ? d.text : luminance(d.background) > 0.4 ? '#111827' : '#f9fafb';
    const fixedText = contrast(text, d.background) >= 4.5 ? text : luminance(d.background) > 0.4 ? '#111827' : '#f9fafb';
    const design: Spec['design'] = {
      primary: d.primary, background: d.background, text: fixedText, accent: HEX.test(d.accent ?? '') ? d.accent : d.primary,
      font: String(d.font ?? 'system-ui').slice(0, 60), radius: Math.max(0, Math.min(28, Number(d.radius) || 12)),
      style: String(d.style ?? spec.design.style ?? '').slice(0, 300),
      components: Array.isArray(d.components) ? d.components.map(String).slice(0, 10) : [],
      screens: Array.isArray(d.screens) ? d.screens.filter((s: any) => s?.name && s?.layout).map((s: any) => ({ name: String(s.name), layout: String(s.layout).slice(0, 400) })).slice(0, 8) : [],
    };
    const note = fixedText !== text ? 'צבע הטקסט שונה כדי שיהיה קריא על הרקע' : `ניגודיות טקסט ${contrast(fixedText, design.background).toFixed(1)}:1`;
    return { design, note };
  } catch (e: any) {
    return { design: spec.design, note: `שלב העיצוב לא הצליח (${String(e?.message ?? e).slice(0, 80)}), נשאר העיצוב מהתוכנית` };
  }
}

export async function generateCode(deps: BuilderDeps, spec: Spec): Promise<GenFile[]> {
  const dev = roleById('developer')!, arch = roleById('architect')!;
  const res = await roleEng(deps, 'developer').generate({
    system: `${arch.system}\n${dev.system}`, temperature: 0.3, maxOutputTokens: 60000,
    contents: [{ role: 'user', parts: [{ text: `בנה את האפליקציה המלאה לפי האפיון:\n${JSON.stringify(spec, null, 1)}\n\n${TECH_RULES}\n\n${FILE_FORMAT}` }] }],
  });
  const files = parseFileBlocks(res.text);
  if (!files.length) throw new Error('המודל לא החזיר קבצים בפורמט הנדרש');
  return files;
}

export async function fixCode(deps: BuilderDeps, spec: Spec, files: GenFile[], issues: StaticIssue[], request?: string): Promise<GenFile[]> {
  const dev = roleById('developer')!;
  const problems = issues.map((i) => `- [${i.severity}] ${i.file}: ${i.message}`).join('\n');
  const current = files.map((f) => `=== FILE: ${f.path} ===\n${f.content}\n=== END FILE ===`).join('\n');
  const task = request
    ? `בקשת שינוי מהמשתמשת: ${request}\nבצע את השינוי במלואו.${problems ? `\nוגם תקן את הבעיות:\n${problems}` : ''}`
    : `תקן את הבעיות שנמצאו בבדיקות:\n${problems}`;
  const res = await roleEng(deps, 'developer').generate({
    system: dev.system, temperature: 0.2, maxOutputTokens: 60000,
    contents: [{ role: 'user', parts: [{ text: `אפיון:\n${JSON.stringify(spec)}\n\nהקבצים הנוכחיים:\n${current}\n\n${task}\n\n${TECH_RULES}\n\nהחזר רק את הקבצים ששינית, כל קובץ במלואו.\n${FILE_FORMAT}` }] }],
  });
  const changed = parseFileBlocks(res.text);
  if (!changed.length) throw new Error('המודל לא החזיר קבצים מתוקנים');
  const map = new Map(files.map((f) => [f.path, f]));
  for (const c of changed) map.set(c.path, c);
  return Array.from(map.values());
}

export async function runQa(deps: BuilderDeps, projectId: number, spec: Spec, files: GenFile[]): Promise<QaReport> {
  const issues = staticCheck(files);
  const security = securityCheck(files);
  issues.push(...security);
  await deps.log(security.length ? `בדיקת אבטחה: ${security.length} ממצאים (${security.filter((i) => i.severity !== 'minor').length} חשובים)` : 'בדיקת אבטחה: לא נמצאו בעיות');
  let runtime: RuntimeReport | null = null;
  if (!issues.some((i) => i.severity === 'critical' && i.file === 'index.html')) {
    runtime = await deps.runtimeTest(bundle(files, TEST_HARNESS), projectId);
    issues.push(...runtimeIssues(runtime));
  }
  let review = '';
  try {
    const qa = roleById('qa')!;
    const res = await roleEng(deps, 'qa').generate({
      system: qa.system, json: true, temperature: 0.1, maxOutputTokens: 4000,
      contents: [{ role: 'user', parts: [{ text: `בדוק את הקוד מול קריטריוני ההצלחה. דווח רק על בעיות אמיתיות שיפגעו במשתמשת.
קריטריונים: ${JSON.stringify(spec.success_criteria)}
קבצים:
${files.map((f) => `--- ${f.path}\n${f.content.slice(0, 40000)}`).join('\n')}
החזר JSON: {"summary": "...", "issues": [{"severity": "critical|major|minor", "file": "...", "message": "..."}]}` }] }],
    });
    const j = extractJson(res.text);
    review = String(j.summary ?? '');
    for (const i of (j.issues ?? []).slice(0, 10)) {
      if (['critical', 'major', 'minor'].includes(i.severity)) issues.push({ severity: i.severity, file: String(i.file ?? '*'), message: `QA: ${String(i.message ?? '')}` });
    }
  } catch (e: any) {
    review = `סקירת ה־QA לא הושלמה: ${e?.message ?? e}`;
  }
  review = `${review}${review ? ' · ' : ''}בדיקת אבטחה: ${security.length ? `${security.length} ממצאים` : 'לא נמצאו בעיות'}`;
  const passed = !issues.some((i) => i.severity === 'critical') && !!runtime?.done;
  return { passed, issues, runtime, review };
}

const MAX_FIX_ROUNDS = 2;

async function testAndFix(deps: BuilderDeps, projectId: number, spec: Spec, files: GenFile[], cp: Checkpoint): Promise<{ files: GenFile[]; report: QaReport }> {
  let report = await runQa(deps, projectId, spec, files);
  await deps.log(`בדיקות: ${report.passed ? 'עברו' : 'נכשלו'} (${report.issues.filter((i) => i.severity !== 'minor').length} בעיות משמעותיות)`);
  let rounds = cp.fixRounds ?? 0;
  while (!report.passed && rounds < MAX_FIX_ROUNDS) {
    if (await deps.isCancelled()) throw new Error('cancelled');
    rounds++;
    await deps.log(`סבב תיקון ${rounds} מתוך ${MAX_FIX_ROUNDS}`);
    files = await fixCode(deps, spec, files, report.issues.filter((i) => i.severity !== 'minor'));
    report = await runQa(deps, projectId, spec, files);
    await deps.log(`בדיקות אחרי תיקון: ${report.passed ? 'עברו' : 'נכשלו'}`);
    await deps.saveCheckpoint({ ...cp, fixRounds: rounds });
  }
  return { files, report };
}

/** Full build: spec → code → test/fix → version 1 (or the next version). Resumes from the checkpoint. */
export async function buildApp(deps: BuilderDeps, projectId: number, cp: Checkpoint): Promise<QaReport> {
  const p = await repo.getBuilderProject(deps.db, projectId);
  if (!p) throw new Error('הפרויקט לא נמצא');
  let spec: Spec;
  if (cp.stage && cp.stage !== 'spec' && p.spec !== '{}') {
    spec = JSON.parse(p.spec);
  } else {
    await repo.updateBuilderProject(deps.db, projectId, { status: 'planning' });
    await deps.log('מנתח את הבקשה ומתכנן מסכים, נתונים ועיצוב');
    spec = await makeSpec(deps, p.description);
    await deps.log('המעצב מתכנן צבעים, טיפוגרפיה ומבנה לכל מסך');
    const ui = await designUi(deps, spec);
    spec = { ...spec, design: ui.design };
    await deps.log(`עיצוב: ${ui.note}`);
    await repo.updateBuilderProject(deps.db, projectId, { spec: JSON.stringify(spec), name: p.name === 'אפליקציה חדשה' ? spec.name : p.name });
    cp = { stage: 'code' };
    await deps.saveCheckpoint(cp);
    await deps.log(`תוכנית: ${spec.screens.length} מסכים, ${spec.success_criteria.length} קריטריוני הצלחה`);
  }
  if (await deps.isCancelled()) throw new Error('cancelled');
  await repo.updateBuilderProject(deps.db, projectId, { status: 'coding' });
  await deps.log('כותב את קבצי האפליקציה');
  const version = (p.current_version || 0) + 1;
  let files = await generateCode(deps, spec);
  await repo.saveBuilderFiles(deps.db, projectId, version, files);
  await deps.log(`נכתבו ${files.length} קבצים: ${files.map((f) => f.path).join(', ')}`);
  cp = { stage: 'qa', version };
  await deps.saveCheckpoint(cp);
  await repo.updateBuilderProject(deps.db, projectId, { status: 'testing' });
  const out = await testAndFix(deps, projectId, spec, files, cp);
  files = out.files;
  await repo.saveBuilderFiles(deps.db, projectId, version, files);
  await repo.updateBuilderProject(deps.db, projectId, { status: out.report.passed ? 'ready' : 'needs_fix', current_version: version });
  await deps.saveCheckpoint({ stage: 'done', version, report: out.report });
  return out.report;
}

/** Change request: new version from the current one, then test/fix. */
export async function modifyApp(deps: BuilderDeps, projectId: number, request: string): Promise<QaReport> {
  const p = await repo.getBuilderProject(deps.db, projectId);
  if (!p || !p.current_version) throw new Error('אין גרסה קיימת לשנות');
  const spec: Spec = JSON.parse(p.spec);
  const files = (await repo.listBuilderFiles(deps.db, projectId, p.current_version)).map(({ path, content }) => ({ path, content }));
  await repo.updateBuilderProject(deps.db, projectId, { status: 'coding' });
  await deps.log(`מבצע שינוי: ${request}`);
  let next = await fixCode(deps, spec, files, [], request);
  const version = p.current_version + 1;
  await repo.saveBuilderFiles(deps.db, projectId, version, next);
  await repo.updateBuilderProject(deps.db, projectId, { status: 'testing' });
  const out = await testAndFix(deps, projectId, spec, next, { stage: 'qa', version });
  next = out.files;
  await repo.saveBuilderFiles(deps.db, projectId, version, next);
  await repo.updateBuilderProject(deps.db, projectId, { status: out.report.passed ? 'ready' : 'needs_fix', current_version: version });
  await deps.saveCheckpoint({ stage: 'done', version, report: out.report });
  return out.report;
}
