import { PROVIDERS, providerInfo } from '../ai/providers';
import { sanitizeKey } from '../ai/gemini';

export interface FoundKey {
  key: string;
  /** The service the key belongs to, when the key's form says so for sure. */
  provider: string | null;
  /** Services it could belong to, when the form alone doesn't settle it. */
  candidates: string[];
}

// Specific prefixes first, so sk-or- and sk-ant- are not taken for OpenAI.
const ORDER = ['anthropic', 'openrouter', 'pollinations_key', 'gemini', 'groq', 'cerebras', 'nvidia', 'huggingface', 'openai'];
const NAMES: Record<string, string> = { google: 'gemini', gemini: 'gemini', 'ג׳מיני': 'gemini', "ג'מיני": 'gemini', groq: 'groq', openrouter: 'openrouter', cerebras: 'cerebras', nvidia: 'nvidia', huggingface: 'huggingface', hf: 'huggingface', cohere: 'cohere', 'קוהיר': 'cohere', mistral: 'mistral', sambanova: 'sambanova', cloudflare: 'cloudflare', pollinations: 'pollinations_key', together: 'together', deepseek: 'deepseek', openai: 'openai', anthropic: 'anthropic', claude: 'anthropic', zai: 'zai', 'z.ai': 'zai', agnes: 'agnes', clod: 'clod', unorouter: 'unorouter', requesty: 'requesty', anyapi: 'anyapi', merkium: 'merkium', opencode: 'opencode', siliconflow: 'siliconflow', pollinations_key: 'pollinations_key' };

/** Services whose form of key nobody else shares; the rest need a word from her. */
export function guessProvider(key: string): { provider: string | null; candidates: string[] } {
  for (const id of ORDER) {
    const p = providerInfo(id);
    if (p?.keyPattern && p.keyPattern.test(key)) {
      if (id === 'openai' && /^sk-[0-9a-f]{32}$/.test(key)) return { provider: null, candidates: ['deepseek', 'openai'] };
      return { provider: id, candidates: [id] };
    }
  }
  // Forms that point to one service, though she can still pick another.
  const others = PROVIDERS.filter((p) => p.needsKey && !p.keyPattern).map((p) => p.id);
  const lean = (id: string) => ({ provider: id, candidates: [id, ...others.filter((x) => x !== id)] });
  if (/^[A-Za-z0-9_-]{40}$/.test(key)) return lean('cloudflare');
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)) return lean('sambanova');
  if (/^[A-Za-z0-9]{32}$/.test(key) && /[A-Z]/.test(key)) return lean('mistral');
  if (/^[0-9a-f]{64}$/.test(key)) return lean('together');
  // A key with no telling prefix: Cloudflare's 40-character token is the most likely, so it comes first.
  const keyed = PROVIDERS.filter((p) => p.needsKey && !p.keyPattern).map((p) => p.id).sort((a, b) => (a === 'cloudflare' ? -1 : b === 'cloudflare' ? 1 : 0));
  return { provider: null, candidates: keyed };
}

/** Finds every key in pasted text: one per line or separated by spaces or commas, optionally as "groq: key". A 32-character hex code next to a Cloudflare key is taken as its account ID. */
export function findKeys(text: string): { keys: FoundKey[]; cloudflareAccount: string | null } {
  const keys: FoundKey[] = [];
  let cloudflareAccount: string | null = null;
  const seen = new Set<string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const named = line.match(/^([^\s:=]{2,20})\s*[:=]\s*(\S.*)$/);
    const label = named ? NAMES[named[1].toLowerCase()] ?? null : null;
    const body = named && label ? named[2] : line;
    for (const tok of body.split(/[\s,;]+/)) {
      const key = sanitizeKey(tok.replace(/^["'`]+|["'`]+$/g, ''));
      if (key.length < 20 || seen.has(key) || /^https?:/i.test(key)) continue;
      // A Cloudflare account ID is 32 hex characters; no AI key has that form.
      if (/^[0-9a-f]{32}$/.test(key) || (/^[0-9a-f]{32}$/i.test(key) && (label === 'cloudflare' || /cloudflare|account|חשבון/i.test(line)))) { cloudflareAccount = key.toLowerCase(); continue; }
      seen.add(key);
      if (label) { keys.push({ key, provider: label, candidates: [label] }); continue; }
      const g = guessProvider(key);
      keys.push({ key, ...g });
    }
  }
  return { keys, cloudflareAccount };
}

/** Shows only the start and end of a key, so it is recognisable but not readable over a shoulder. */
export function maskKey(k: string): string {
  return k.length <= 10 ? '••••' : `${k.slice(0, 6)}…${k.slice(-4)}`;
}
