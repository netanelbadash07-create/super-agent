import {
  fetchPublicProviderDirectory,
  parsePublicProviderDirectory,
  PUBLIC_PROVIDER_DIRECTORY_MAX_RESULTS,
  resetPublicProviderDirectoryCache,
} from '../src/core/publicProviderDirectory';

const makeEntry = (overrides: Record<string, unknown> = {}) => ({
  name: 'Example Tool',
  slug: 'example-tool',
  category: 'ai-app-builders',
  description: 'Build applications from a prompt',
  url: 'https://example.com/',
  docs_url: 'https://example.com/docs',
  auth: 'key',
  pricing: 'freemium',
  status: 'active',
  http_status: 200,
  last_checked_at: '2026-12-13',
  open_source: false,
  swarmnest_url: 'https://swarmnest.ai/directory/ai-app-builders/example-tool/',
  ...overrides,
});

describe('public provider directory', () => {
  beforeEach(() => resetPublicProviderDirectoryCache());
  it('returns a validated, categorized record with source metadata', () => {
    const result = parsePublicProviderDirectory({
      count: 1,
      generated_at: '2026-10-18',
      categories: [{ slug: 'ai-app-builders', name: 'AI App Builders' }],
      entries: [makeEntry()],
    });
    expect(result.returnedCount).toBe(1);
    expect(result.entries[0]).toMatchObject({
      name: 'Example Tool',
      categoryName: 'AI App Builders',
      pricing: 'freemium',
      auth: 'key',
      sourceCheckedAt: '2026-12-13',
    });
  });

  it('rejects unsafe URLs, inactive rows and duplicate entries', () => {
    const result = parsePublicProviderDirectory({
      entries: [
        makeEntry(),
        makeEntry(),
        makeEntry({ slug: 'unsafe', url: 'http://unsafe.example' }),
        makeEntry({ slug: 'inactive', status: 'inactive' }),
      ],
    });
    expect(result.returnedCount).toBe(1);
  });

  it('caps each result page at 30 and supports category and text filters', () => {
    const entries = Array.from({ length: 650 }, (_, index) =>
      makeEntry({
        name: `Builder ${index}`,
        slug: `builder-${index}`,
        url: `https://builder-${index}.example/`,
      }),
    );
    const result = parsePublicProviderDirectory({ count: 650, entries });
    expect(result.returnedCount).toBe(PUBLIC_PROVIDER_DIRECTORY_MAX_RESULTS);
    const filtered = parsePublicProviderDirectory(
      { count: 650, entries },
      { category: 'ai-app-builders', query: 'builder 12', limit: 50 },
    );
    expect(filtered.entries.length).toBeGreaterThan(0);
    expect(filtered.entries.every((entry) => entry.name.toLowerCase().includes('builder 12'))).toBe(true);
  });

  it('loads the public JSON source using an injectable fetch function', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ count: 1, entries: [makeEntry()] }),
    });
    const result = await fetchPublicProviderDirectory(fetchMock as unknown as typeof fetch);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://swarmnest.ai/api/v1/directory.json',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(result.returnedCount).toBe(1);
  });

  it('reports source failures instead of silently returning an empty directory', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: false, status: 503 });
    await expect(fetchPublicProviderDirectory(fetchMock as unknown as typeof fetch)).rejects.toThrow('HTTP 503');
  });
});
