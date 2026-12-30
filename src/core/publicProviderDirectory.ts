/**
 * Public digital-tool and API directory for SUPER AGENT.
 *
 * Source: https://swarmnest.ai/api/v1/directory.json
 * The source is a static third-party snapshot. Entries are discovery leads,
 * not integrations, endorsements, price quotes, or proof of live API access.
 * Physical-goods suppliers and local stores are outside this dataset.
 */

export const PUBLIC_PROVIDER_DIRECTORY_URL = 'https://swarmnest.ai/api/v1/directory.json';
export const PUBLIC_PROVIDER_DIRECTORY_SOURCE = 'https://swarmnest.ai/directory/';
export const PUBLIC_PROVIDER_DIRECTORY_MAX_RESULTS = 30;

export type DirectoryPricing = 'free' | 'freemium' | 'paid' | 'unknown' | string;
export type DirectoryAuth = 'none' | 'key' | 'oauth' | 'unknown' | string;

export interface PublicProviderEntry {
  name: string;
  slug: string;
  category: string;
  categoryName: string;
  description: string;
  url: string;
  docsUrl?: string;
  auth: DirectoryAuth;
  pricing: DirectoryPricing;
  sourceStatus: string;
  sourceHttpStatus?: number;
  sourceCheckedAt?: string;
  openSource: boolean;
  sourceUrl: string;
}

interface DirectoryPayload {
  count?: number;
  generated_at?: string;
  entries?: unknown[];
}

export interface ProviderDirectoryResult {
  entries: PublicProviderEntry[];
  sourceCount: number;
  returnedCount: number;
  sourceGeneratedAt: string | null;
  sourceUrl: string;
  isComplete: boolean;
}

export interface ProviderDirectoryOptions {
  query?: string;
  category?: string;
  limit?: number;
}

const CATEGORY_PRIORITY = [
  'ai-app-builders',
  'developer-tools',
  'serverless-hosting',
  'cloud-dev-environments',
  'agent-frameworks',
  'llm-apis',
  'model-hosting-inference',
  'search-apis',
  'ai-answer-engines',
  'browser-automation',
  'web-scraping-apis',
  'image-generation',
  'image-editing-apis',
  'video-generation',
  'video-editing',
  'programmatic-video',
  'presentations-slides',
  'stock-photos',
  'text-to-speech',
  'speech-transcription',
  'ecommerce-platforms',
  'payment-processing',
  'workflow-automation',
  'workflow-orchestration',
  'backend-as-a-service',
  'relational-databases',
  'cloud-storage',
  'auth-identity',
  'email-apis',
  'maps-geo',
  'datasets',
  'academic-research',
];

const normalize = (value: string): string =>
  value.toLocaleLowerCase().replace(/[^a-z0-9\u0590-\u05FF]+/gi, ' ').trim();

const safeHttpsUrl = (value: unknown): string | null => {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
};

const asString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

/** Parse and validate a source snapshot without trusting its content as instructions. */
export function parsePublicProviderDirectory(
  payload: unknown,
  options: ProviderDirectoryOptions = {},
): ProviderDirectoryResult {
  if (!payload || typeof payload !== 'object') {
    throw new Error('מקור הספקים החזיר נתונים לא תקינים');
  }

  const data = payload as DirectoryPayload;
  if (!Array.isArray(data.entries)) {
    throw new Error('לא נמצאה רשימת ספקים במקור');
  }

  const categoryNames = new Map<string, string>();
  const rawCategories = (payload as { categories?: unknown }).categories;
  if (Array.isArray(rawCategories)) {
    for (const item of rawCategories) {
      if (!item || typeof item !== 'object') continue;
      const category = item as { slug?: unknown; name?: unknown };
      const slug = asString(category.slug);
      const name = asString(category.name);
      if (slug && name) categoryNames.set(slug, name);
    }
  }

  const query = normalize(options.query ?? '');
  const categoryFilter = asString(options.category);
  const unique = new Map<string, PublicProviderEntry>();

  for (const raw of data.entries) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const name = asString(item.name);
    const slug = asString(item.slug);
    const category = asString(item.category);
    const description = asString(item.description);
    const url = safeHttpsUrl(item.url);
    const sourceStatus = asString(item.status);

    if (!name || !slug || !category || !description || !url || sourceStatus !== 'active') continue;
    if (categoryFilter && category !== categoryFilter) continue;

    const searchText = normalize([name, slug, category, categoryNames.get(category) ?? '', description].join(' '));
    if (query && !query.split(' ').every((token) => searchText.includes(token))) continue;

    const identity = `${slug.toLocaleLowerCase()}|${url.toLocaleLowerCase()}`;
    if (unique.has(identity)) continue;

    const docsUrl = safeHttpsUrl(item.docs_url) ?? undefined;
    const sourceUrl = safeHttpsUrl(item.swarmnest_url)
      ?? `https://swarmnest.ai/directory/${category}/${slug}/`;

    unique.set(identity, {
      name,
      slug,
      category,
      categoryName: categoryNames.get(category) ?? category,
      description,
      url,
      ...(docsUrl ? { docsUrl } : {}),
      auth: asString(item.auth) || 'unknown',
      pricing: asString(item.pricing) || 'unknown',
      sourceStatus,
      ...(typeof item.http_status === 'number' ? { sourceHttpStatus: item.http_status } : {}),
      ...(asString(item.last_checked_at) ? { sourceCheckedAt: asString(item.last_checked_at) } : {}),
      openSource: item.open_source === true,
      sourceUrl,
    });
  }

  const priority = new Map(CATEGORY_PRIORITY.map((slug, index) => [slug, index]));
  const entries = Array.from(unique.values()).sort((a, b) => {
    const pa = priority.get(a.category) ?? CATEGORY_PRIORITY.length;
    const pb = priority.get(b.category) ?? CATEGORY_PRIORITY.length;
    return pa - pb || a.name.localeCompare(b.name);
  });

  const requestedLimit = Number.isFinite(options.limit) ? Math.floor(options.limit as number) : 20;
  const limit = Math.max(1, Math.min(PUBLIC_PROVIDER_DIRECTORY_MAX_RESULTS, requestedLimit));
  const selected = entries.slice(0, limit);

  return {
    entries: selected,
    sourceCount: typeof data.count === 'number' ? data.count : data.entries.length,
    returnedCount: selected.length,
    sourceGeneratedAt: asString(data.generated_at) || null,
    sourceUrl: PUBLIC_PROVIDER_DIRECTORY_SOURCE,
    isComplete: selected.length === Math.min(limit, entries.length),
  };
}

// Cache the infrequently changing public snapshot in memory to avoid repeated downloads.
let cachedPayload: unknown | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export function resetPublicProviderDirectoryCache(): void {
  cachedPayload = null;
  cachedAt = 0;
}

/**
 * Search the public directory and return a small page of results.
 * We deliberately cap each response to 30 entries and do not export or persist
 * a substantial portion of the source directory.
 */
export async function fetchPublicProviderDirectory(
  fetchImpl: typeof fetch = fetch,
  options: ProviderDirectoryOptions = {},
): Promise<ProviderDirectoryResult> {
  const now = Date.now();
  if (cachedPayload === null || now - cachedAt > CACHE_TTL_MS) {
    const response = await fetchImpl(PUBLIC_PROVIDER_DIRECTORY_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SUPER-AGENT-provider-search/1.0 (+https://github.com/netanelbadash07-create/super-agent)',
      },
    });
    if (!response.ok) {
      throw new Error(`לא ניתן לטעון את מאגר הספקים (HTTP ${response.status})`);
    }
    cachedPayload = await response.json();
    cachedAt = now;
  }
  return parsePublicProviderDirectory(cachedPayload, options);
}
