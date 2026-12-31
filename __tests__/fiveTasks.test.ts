import {
  BUILDER_ENGINES,
  builderErrorHe,
  probeBuilderEngines,
  runWithBuilderFailover,
} from '../src/core/builderEngines';
import { routeAnyRequest } from '../src/core/capabilityRouter';
import { APK_PHONE_PERMISSIONS, classifyPhoneAction } from '../src/core/phoneControlGuard';
import { UNIFIED_MAPS_ENGINE, routeUnified, searchPlaceUnified } from '../src/core/unifiedMaps';
import { computeHonestCounts } from '../src/core/honestCounts';

describe('1. builderEngines (>7 engines, Hebrew probe, failover)', () => {
  test('includes more than 7 unique free builder engines', () => {
    expect(BUILDER_ENGINES.length).toBeGreaterThan(7);
    const ids = new Set(BUILDER_ENGINES.map((e) => e.id));
    expect(ids.size).toBe(BUILDER_ENGINES.length);
  });

  test('translates 429/403/timeout to Hebrew and fails over when primary fails', async () => {
    expect(builderErrorHe(429)).toContain('429');
    expect(builderErrorHe(403)).toContain('403');
    expect(builderErrorHe(undefined, 'timeout')).toContain('פסק זמן');

    const { updated } = await probeBuilderEngines(
      BUILDER_ENGINES.slice(0, 2),
      async (eng) => eng.id === BUILDER_ENGINES[0].id
        ? { ok: false, statusCode: 429, error: 'rate limit' }
        : { ok: true, statusCode: 200 },
    );
    expect(updated[0].proofStatus).toBe('failed');
    expect(updated[1].proofStatus).toBe('live_verified');

    const run = await runWithBuilderFailover({
      engines: updated,
      preferLiveVerified: true,
      execute: async (eng) => `built-with:${eng.id}`,
    });
    expect(run.ok).toBe(true);
    expect(run.engineId).toBe(BUILDER_ENGINES[1].id);
  });
});

describe('2. capabilityRouter (open-ended, no templates)', () => {
  test('routes free-form build, create, do and info requests openly', () => {
    expect(routeAnyRequest('תבנה לי אפליקציית ניהול תורים').primary).toBe('builders');
    expect(routeAnyRequest('צור תמונה ולוגו לפרויקט').primary).toBe('creators');
    expect(routeAnyRequest('תפתח וואטסאפ ותשלח הודעה לדנה').requiresApproval).toBe(true);
    expect(routeAnyRequest('מה מזג האוויר בתל אביב?').primary).toBe('info');
  });
});

describe('3. phoneControlGuard (APK permissions + sensitive gate)', () => {
  test('tracks APK permissions and stops sensitive actions for approval', () => {
    expect(APK_PHONE_PERMISSIONS.some((p) => p.id === 'ACCESSIBILITY')).toBe(true);
    expect(classifyPhoneAction('send_message').requiresApproval).toBe(true);
    expect(classifyPhoneAction('place_call').requiresApproval).toBe(true);
    expect(classifyPhoneAction('type_text', 'הכנס סיסמה').requiresApproval).toBe(true);
    expect(classifyPhoneAction('scroll').requiresApproval).toBe(false);
  });
});

describe('4. unifiedMaps (navigation & places + background info layers)', () => {
  test('keeps info layers behind primary navigation and falls back cleanly on 429', async () => {
    expect(UNIFIED_MAPS_ENGINE.backgroundInfoLayers.length).toBeGreaterThanOrEqual(4);
    const search = await searchPlaceUnified('Tel Aviv', async () => ({
      ok: true,
      status: 200,
      json: async () => [{ display_name: 'Tel Aviv', lat: '32.0853', lon: '34.7818' }],
    }) as any);
    expect(search.ok).toBe(true);
    expect(search.places[0].lat).toBeCloseTo(32.0853);

    const route429 = await routeUnified(
      { lat: 32.08, lon: 34.78 },
      { lat: 31.76, lon: 35.21, label: 'Jerusalem' },
      'driving',
      async () => ({ ok: false, status: 429 }) as any,
    );
    expect(route429.ok).toBe(false);
    expect(route429.errorHe).toContain('429');
    expect(route429.fallbackNavUrl).toContain('google.com/maps/dir');
  });
});

describe('5. honestCounts (separated buckets, no double counting)', () => {
  test('counts builders, creators, doers, and info separately and deduplicates ids', () => {
    const report = computeHonestCounts([
      { id: 'b1', bucket: 'builders', proofStatus: 'docs_verified' },
      { id: 'b1', bucket: 'builders', proofStatus: 'live_verified' }, // dup ignored
      { id: 'c1', bucket: 'creators', proofStatus: 'docs_verified' },
      { id: 'd1', bucket: 'doers', proofStatus: 'live_verified' },
      { id: 'i1', bucket: 'info', proofStatus: 'docs_verified' },
      { id: 'i2', bucket: 'info', proofStatus: 'unverified' },
    ]);
    expect(report.builders).toBe(1);
    expect(report.creators).toBe(1);
    expect(report.doers).toBe(1);
    expect(report.info).toBe(2);
    expect(report.totalUnique).toBe(5);
    expect(report.liveVerified).toBe(1);
    expect(report.docsVerified).toBe(3);
    expect(report.failedOrUnverified).toBe(1);
  });
});
