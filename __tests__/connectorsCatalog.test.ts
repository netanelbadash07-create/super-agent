import { buildConnectorCatalog, searchConnectors, countCatalogStatuses } from '../src/core/connectorCatalog';

test('connector catalog is deduplicated, real-only, and supports exact Hebrew search', () => {
  const catalog = buildConnectorCatalog();
  const ids = catalog.map((c) => c.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toContain('cohere');
  expect(ids).toContain('github');
  expect(ids).toContain('notion');

  expect(searchConnectors(catalog, 'קוהיר').map((c) => c.id)).toEqual(['cohere']);
  expect(searchConnectors(catalog, 'גיטהאב').map((c) => c.id)).toEqual(['github']);
  expect(searchConnectors(catalog, 'נושן').map((c) => c.id)).toEqual(['notion']);
  expect(searchConnectors(catalog, 'nonexistent-xyz')).toEqual([]);
  expect(searchConnectors(catalog, '', 'ai_public').every((c) => c.keyless && c.cost !== 'paid')).toBe(true);
});

test('countCatalogStatuses separates connected, ready_unused, waiting, and blocked without inflating counts', () => {
  const counts = countCatalogStatuses(['connected', 'ready_unused', 'ready_unused', 'waiting', 'blocked']);
  expect(counts).toEqual({ connected: 1, readyUnused: 2, waiting: 1, blocked: 1, total: 5 });
});
