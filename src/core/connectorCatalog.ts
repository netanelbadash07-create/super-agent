// Honest, deduplicated connector catalog derived strictly from real PROVIDERS and SERVICES.
// Zero invented services, zero inflated counts.
import { PROVIDERS } from '../ai/providers';
import { SERVICES } from './connections';

export type CatalogCategory = 'all' | 'ai_free' | 'ai_public' | 'personal' | 'ai_paid';
export type HonestStatus = 'connected' | 'ready_unused' | 'waiting' | 'blocked';

export interface CatalogItem {
  id: string;
  name: string;
  kind: 'ai' | 'service';
  category: Exclude<CatalogCategory, 'all'>;
  categoryLabel: string;
  description: string;
  needsPersonalAccount: boolean;
  keyless: boolean;
  cost: 'free' | 'free_limited' | 'paid' | 'local';
}

export const CATEGORY_LABELS: Record<CatalogCategory, string> = {
  all: 'הכול',
  ai_free: 'AI חינמי',
  ai_public: 'ציבוריים ללא מפתח',
  personal: 'חשבונות אישיים',
  ai_paid: 'בתשלום',
};

export const HONEST_STATUS_LABELS: Record<HonestStatus, string> = {
  connected: 'מחובר',
  ready_unused: 'מוכן, טרם שימש',
  waiting: 'ממתין',
  blocked: 'חסום',
};

const HEBREW_ALIASES: Record<string, string[]> = {
  gemini: ['גמיני', 'ג׳מיני', "ג'מיני", 'גוגל'],
  cohere: ['קוהיר', 'כהיר'],
  groq: ['גרוק'],
  openrouter: ['אופן ראוטר', 'אופןראוטר'],
  mistral: ['מיסטרל'],
  cerebras: ['סרברס'],
  sambanova: ['סמבהנובה', 'סמבה נובה'],
  nvidia: ['אנבידיה'],
  huggingface: ['האגינג פייס', 'האגינג'],
  cloudflare: ['קלאודפלייר'],
  kilo: ['קילו', 'ציבורי', 'ללא מפתח'],
  pollinations: ['פוליניישנס', 'תמונות', 'ציבורי', 'ללא מפתח'],
  pollinations_key: ['פוליניישנס', 'תמונות'],
  ollama: ['אולמה', 'מקומי'],
  openai: ['אופן אי איי', 'gpt', 'צאט גיפיטי'],
  anthropic: ['אנתרופיק', 'קלאוד', 'claude'],
  github: ['גיטהאב', 'גיט האב', 'מאגר', 'אישי'],
  notion: ['נושן', 'מסמכים', 'אישי'],
};

/** Build the real, deduplicated connector catalog from PROVIDERS and SERVICES. */
export function buildConnectorCatalog(): CatalogItem[] {
  const seen = new Set<string>();
  const out: CatalogItem[] = [];

  for (const s of SERVICES) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    out.push({
      id: s.id,
      name: s.name,
      kind: 'service',
      category: 'personal',
      categoryLabel: CATEGORY_LABELS.personal,
      description: s.how,
      needsPersonalAccount: true,
      keyless: false,
      cost: 'free',
    });
  }

  for (const p of PROVIDERS) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const category: Exclude<CatalogCategory, 'all'> =
      p.cost === 'paid' ? 'ai_paid'
      : p.keyless ? 'ai_public'
      : 'ai_free';
    out.push({
      id: p.id,
      name: p.name,
      kind: 'ai',
      category,
      categoryLabel: CATEGORY_LABELS[category],
      description: p.costNote,
      needsPersonalAccount: false,
      keyless: !!p.keyless,
      cost: p.cost,
    });
  }

  return out;
}

const normalize = (v: string) =>
  String(v ?? '')
    .toLocaleLowerCase()
    .replace(/[״"'׳`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Exact, deduplicated Hebrew/English connector search. Never invents services. */
export function searchConnectors(
  items: CatalogItem[],
  query: string,
  category: CatalogCategory = 'all',
): CatalogItem[] {
  const q = normalize(query);
  const seen = new Set<string>();
  const out: CatalogItem[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    if (category !== 'all' && item.category !== category) continue;
    if (q) {
      const aliases = (HEBREW_ALIASES[item.id] ?? []).map(normalize);
      const hay = [normalize(item.name), normalize(item.id), normalize(item.description), normalize(item.categoryLabel), ...aliases].join(' ');
      const tokens = q.split(' ').filter(Boolean);
      if (!tokens.every((t) => hay.includes(t))) continue;
    }
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

/** Honest status totals: blocked is NEVER counted as connected or readyUnused. */
export function countCatalogStatuses(statuses: HonestStatus[]): {
  connected: number;
  readyUnused: number;
  waiting: number;
  blocked: number;
  total: number;
} {
  let connected = 0, readyUnused = 0, waiting = 0, blocked = 0;
  for (const st of statuses) {
    if (st === 'connected') connected++;
    else if (st === 'ready_unused') readyUnused++;
    else if (st === 'blocked') blocked++;
    else waiting++;
  }
  return { connected, readyUnused, waiting, blocked, total: statuses.length };
}
