import {
  BUILDER_ENGINES,
  type BuilderEngine,
  type BuilderProbeResult,
} from './builderEngines';
import { UNIFIED_MAPS_ENGINE } from './unifiedMaps';
import { computeHonestCounts, type HonestCountItem, type HonestCountsReport } from './honestCounts';

/**
 * סדר עדיפות למנועי בנייה:
 * 1) מאומתים חי קודם
 * 2) ללא מפתח / מקומיים כשאין מפתח
 * 3) מתועדים (docs_verified)
 * 4) נכשלים בסוף (כדי שמעבר אוטומטי ידלג עליהם)
 */
export function rankBuilderEngines(
  engines: BuilderEngine[] = BUILDER_ENGINES,
  probeResults: Record<string, BuilderProbeResult> = {},
): BuilderEngine[] {
  const score = (e: BuilderEngine): number => {
    const p = probeResults[e.id];
    const status = p ? (p.ok ? 'live_verified' : 'failed') : e.proofStatus;
    if (status === 'live_verified') return 0;
    if (status === 'failed' || status === 'cost_blocked') return 3;
    return e.requiresKey ? 2 : 1;
  };
  return [...engines].sort((a, b) => score(a) - score(b));
}

/**
 * ממיר את הרכיבים המובנים של האפליקציה לספירה כנה ונפרדת ללא כפילויות:
 * - builders: מנועי בנייה וקוד
 * - doers: מנוע מפות מאוחד (ניווט ומקומות) + פעולות
 * - info: שכבות מידע מאחור (מזג אוויר, גובה, תחבורה ציבורית, ויקי, לוויין)
 * - creators: מסופק מהקטלוג המדיה/יצירה החיצוני (מופרד מהמידע)
 */
export function coreToHonestCountItems(opts?: {
  engines?: BuilderEngine[];
  probeResults?: Record<string, BuilderProbeResult>;
  extraItems?: HonestCountItem[];
}): HonestCountItem[] {
  const engines = opts?.engines ?? BUILDER_ENGINES;
  const probes = opts?.probeResults ?? {};
  const items: HonestCountItem[] = [];

  for (const e of engines) {
    const probe = probes[e.id];
    const raw = probe ? (probe.ok ? 'live_verified' : 'failed') : e.proofStatus;
    const status = raw === 'cost_blocked' ? 'unverified' : raw;
    items.push({ id: `builder:${e.id}`, bucket: 'builders', proofStatus: status });
  }

  items.push({
    id: `doer:${UNIFIED_MAPS_ENGINE.id}`,
    bucket: 'doers',
    proofStatus: UNIFIED_MAPS_ENGINE.proofStatus,
  });

  for (const layer of UNIFIED_MAPS_ENGINE.backgroundInfoLayers) {
    items.push({
      id: `info:map:${layer.id}`,
      bucket: 'info',
      proofStatus: 'docs_verified',
    });
  }

  if (opts?.extraItems?.length) {
    items.push(...opts.extraItems);
  }
  return items;
}

export function computeCoreHonestCounts(opts?: {
  engines?: BuilderEngine[];
  probeResults?: Record<string, BuilderProbeResult>;
  extraItems?: HonestCountItem[];
}): HonestCountsReport {
  return computeHonestCounts(coreToHonestCountItems(opts));
}
