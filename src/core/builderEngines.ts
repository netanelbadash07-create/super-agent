export type BuilderProofStatus = 'live_verified' | 'docs_verified' | 'failed' | 'cost_blocked';

export interface BuilderEngine {
  id: string;
  name: string;
  hebrewName: string;
  endpoint: string;
  modelHint: string;
  requiresKey: boolean;
  freeTier: boolean;
  freeNoteHe: string;
  supportsHebrew: boolean;
  proofStatus: BuilderProofStatus;
  lastCheckedAt?: string;
  lastErrorHe?: string;
}

/**
 * מנועי בנייה וקוד אמיתיים (מעל 7) — סריקה, בדיקה חיה בעברית, ומעבר אוטומטי כשאחד נופל.
 * אף מנוע לא מסומן live_verified לפני הוכחת HTTP חיה טרייה מהמכשיר/סביבה.
 */
export const BUILDER_ENGINES: BuilderEngine[] = [
  { id: 'gemini', name: 'Google Gemini API', hebrewName: 'ג׳מיני', endpoint: 'https://generativelanguage.googleapis.com/v1beta', modelHint: 'gemini-2.5-flash', requiresKey: true, freeTier: true, freeNoteHe: 'מכסה חינמית ב-AI Studio', supportsHebrew: true, proofStatus: 'docs_verified' },
  { id: 'groq', name: 'Groq Cloud', hebrewName: 'גרוק קלאוד', endpoint: 'https://api.groq.com/openai/v1', modelHint: 'llama-3.3-70b-versatile', requiresKey: true, freeTier: true, freeNoteHe: 'מכסת קצב יומית חינמית מהירה', supportsHebrew: true, proofStatus: 'docs_verified' },
  { id: 'openrouter', name: 'OpenRouter (:free)', hebrewName: 'אופן-ראוטר חינמי', endpoint: 'https://openrouter.ai/api/v1', modelHint: 'openrouter/free', requiresKey: true, freeTier: true, freeNoteHe: 'מודלים מסומני :free ללא חיוב', supportsHebrew: true, proofStatus: 'docs_verified' },
  { id: 'cerebras', name: 'Cerebras Inference', hebrewName: 'סרבראס', endpoint: 'https://api.cerebras.ai/v1', modelHint: 'llama-3.3-70b', requiresKey: true, freeTier: false, freeNoteHe: 'חסום עלות: דורש אמצעי תשלום, לא מופעל באפס עלות', supportsHebrew: true, proofStatus: 'cost_blocked' },
  { id: 'mistral', name: 'Mistral API (La Plateforme)', hebrewName: 'מיסטרל', endpoint: 'https://api.mistral.ai/v1', modelHint: 'mistral-small-latest', requiresKey: true, freeTier: true, freeNoteHe: 'מסלול ניסוי חינמי במגבלת קצב', supportsHebrew: true, proofStatus: 'docs_verified' },
  { id: 'sambanova', name: 'SambaNova Cloud', hebrewName: 'סמבה-נובה', endpoint: 'https://api.sambanova.ai/v1', modelHint: 'Meta-Llama-3.3-70B-Instruct', requiresKey: true, freeTier: true, freeNoteHe: 'מכסה חינמית למפתחים', supportsHebrew: true, proofStatus: 'docs_verified' },
  { id: 'nvidia-nim', name: 'NVIDIA API Catalog', hebrewName: 'אנבידיה API', endpoint: 'https://integrate.api.nvidia.com/v1', modelHint: 'meta/llama-3.3-70b-instruct', requiresKey: true, freeTier: true, freeNoteHe: 'עד 40 בקשות/דקה בתנאי ניסיון', supportsHebrew: true, proofStatus: 'docs_verified' },
  { id: 'cloudflare-workers-ai', name: 'Cloudflare Workers AI', hebrewName: 'קלאודפלייר Workers AI', endpoint: 'https://api.cloudflare.com/client/v4/accounts', modelHint: '@cf/meta/llama-3.1-8b-instruct', requiresKey: true, freeTier: true, freeNoteHe: '10,000 Neurons ביום בחינם', supportsHebrew: true, proofStatus: 'docs_verified' },
  { id: 'huggingface-inference', name: 'Hugging Face Inference Providers', hebrewName: 'האגינג פייס', endpoint: 'https://router.huggingface.co/v1', modelHint: 'Qwen/Qwen2.5-Coder-32B-Instruct', requiresKey: true, freeTier: true, freeNoteHe: 'קרדיט חודשי חינמי במכסה מוגבלת', supportsHebrew: true, proofStatus: 'docs_verified' },
  { id: 'cohere', name: 'Cohere API (Trial)', hebrewName: 'קוהיר', endpoint: 'https://api.cohere.com/v2', modelHint: 'command-a-03-2025', requiresKey: true, freeTier: true, freeNoteHe: 'מפתח Trial חינמי עם מגבלת קריאות', supportsHebrew: true, proofStatus: 'docs_verified' },
  { id: 'github-models', name: 'GitHub Models', hebrewName: 'גיטהאב מודלס', endpoint: 'https://models.inference.ai.azure.com', modelHint: 'gpt-4o-mini', requiresKey: true, freeTier: true, freeNoteHe: 'מכסה חינמית לחשבון GitHub', supportsHebrew: true, proofStatus: 'docs_verified' },
  { id: 'kilo-gateway', name: 'Kilo Code Gateway', hebrewName: 'קילו גייטוויי', endpoint: 'https://api.kilo.ai/v1', modelHint: 'kilo/auto-free', requiresKey: false, freeTier: true, freeNoteHe: 'מודלים חינמיים לבנייה (אם זמין)', supportsHebrew: true, proofStatus: 'docs_verified' },
  { id: 'ollama-local', name: 'Ollama (Local Offline)', hebrewName: 'אולאמה (מקומי)', endpoint: 'http://127.0.0.1:11434/v1', modelHint: 'qwen2.5-coder:7b', requiresKey: false, freeTier: true, freeNoteHe: 'ללא הגבלה וללא עלות על המכשיר/מחשב המקומי', supportsHebrew: true, proofStatus: 'docs_verified' },
  { id: 'siliconflow', name: 'SiliconFlow (Open Models)', hebrewName: 'סיליקון-פלואו', endpoint: 'https://api.siliconflow.cn/v1', modelHint: 'Qwen/Qwen2.5-Coder-7B-Instruct', requiresKey: true, freeTier: false, freeNoteHe: 'חסום עלות: מודלים חינמיים דורשים אימות זהות סיני והשאר בתשלום, לא מופעל', supportsHebrew: true, proofStatus: 'cost_blocked' },
];

export function builderErrorHe(statusCode?: number, raw?: string): string {
  if (statusCode === 429 || /\b429\b|rate.?limit|quota/i.test(raw ?? '')) {
    return 'מגבלת קצב אצל מנוע הבנייה (429). עובר אוטומטית למנוע הבא.';
  }
  if (statusCode === 403 || /\b403\b|forbidden|denied/i.test(raw ?? '')) {
    return 'אין הרשאה למנוע הבנייה (403). עובר אוטומטית למנוע הבא.';
  }
  if (statusCode === 401 || /\b401\b|unauthorized|api.?key/i.test(raw ?? '')) {
    return 'מפתח לא תקין או חסר אצל מנוע הבנייה (401).';
  }
  if (/timeout|timed out|abort/i.test(raw ?? '')) {
    return 'מנוע הבנייה לא הגיב בזמן (פסק זמן). עובר למנוע הבא.';
  }
  return 'מנוע הבנייה נכשל כרגע. עובר למנוע חלופי.';
}

export interface BuilderProbeResult {
  id: string;
  ok: boolean;
  statusCode?: number;
  latencyMs: number;
  hebrewStatus: string;
  checkedAt: string;
}

export async function probeBuilderEngines(
  engines: BuilderEngine[],
  ping: (engine: BuilderEngine) => Promise<{ ok: boolean; statusCode?: number; error?: string }>,
  opts: { timeoutMs?: number; now?: () => number } = {},
): Promise<{ updated: BuilderEngine[]; results: BuilderProbeResult[] }> {
  const timeoutMs = opts.timeoutMs ?? 8000;
  const now = opts.now ?? Date.now;
  const results: BuilderProbeResult[] = [];
  const updated: BuilderEngine[] = [];

  for (const eng of engines) {
    const started = now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const r = await Promise.race([
        ping(eng),
        new Promise<{ ok: boolean; statusCode?: number; error?: string }>((_, rej) => {
          timer = setTimeout(() => rej(new Error('timeout')), timeoutMs);
        }),
      ]);
      const checkedAt = new Date(now()).toISOString();
      if (r.ok) {
        updated.push({ ...eng, proofStatus: 'live_verified', lastCheckedAt: checkedAt, lastErrorHe: undefined });
        results.push({ id: eng.id, ok: true, statusCode: r.statusCode ?? 200, latencyMs: Math.max(0, now() - started), hebrewStatus: 'עובד חי ומוכן לבנייה', checkedAt });
      } else {
        const msg = builderErrorHe(r.statusCode, r.error);
        updated.push({ ...eng, proofStatus: 'failed', lastCheckedAt: checkedAt, lastErrorHe: msg });
        results.push({ id: eng.id, ok: false, statusCode: r.statusCode, latencyMs: Math.max(0, now() - started), hebrewStatus: msg, checkedAt });
      }
    } catch (e: any) {
      const checkedAt = new Date(now()).toISOString();
      const msg = builderErrorHe(e?.status, String(e?.message ?? e));
      updated.push({ ...eng, proofStatus: 'failed', lastCheckedAt: checkedAt, lastErrorHe: msg });
      results.push({ id: eng.id, ok: false, statusCode: e?.status, latencyMs: Math.max(0, now() - started), hebrewStatus: msg, checkedAt });
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  return { updated, results };
}

export async function runWithBuilderFailover<T>(opts: {
  engines: BuilderEngine[];
  execute: (engine: BuilderEngine) => Promise<T>;
  freeOnly?: boolean;
  preferLiveVerified?: boolean;
}): Promise<{ ok: boolean; engineId?: string; value?: T; tried: string[]; errorHe?: string }> {
  const freeOnly = opts.freeOnly ?? true;
  const eligible = opts.engines.filter((e) => !freeOnly || e.freeTier);
  const ordered = opts.preferLiveVerified
    ? [...eligible.filter((e) => e.proofStatus === 'live_verified'), ...eligible.filter((e) => e.proofStatus !== 'live_verified' && e.proofStatus !== 'failed' && e.proofStatus !== 'cost_blocked')]
    : eligible.filter((e) => e.proofStatus !== 'failed' && e.proofStatus !== 'cost_blocked');

  const tried: string[] = [];
  let lastErr: string | undefined;

  for (const eng of ordered) {
    tried.push(eng.id);
    try {
      const value = await opts.execute(eng);
      return { ok: true, engineId: eng.id, value, tried };
    } catch (e: any) {
      lastErr = builderErrorHe(e?.status, String(e?.message ?? e));
    }
  }
  return { ok: false, tried, errorHe: lastErr ?? 'אין מנוע בנייה חינמי זמין כרגע.' };
}
