import type { CapabilityClass } from './capabilityRouter';

export interface HonestCountItem {
  id: string;
  bucket: CapabilityClass;
  proofStatus: 'live_verified' | 'docs_verified' | 'unverified' | 'failed';
}

export interface HonestCountsReport {
  builders: number;
  creators: number;
  doers: number;
  info: number;
  totalUnique: number;
  liveVerified: number;
  docsVerified: number;
  failedOrUnverified: number;
}

/**
 * ספירה כנה ונפרדת — בלי ספירה כפולה ובלי לערבב שכבות מידע בתוך בונים/יוצרים/עושים.
 */
export function computeHonestCounts(items: HonestCountItem[]): HonestCountsReport {
  const seen = new Set<string>();
  const r: HonestCountsReport = {
    builders: 0,
    creators: 0,
    doers: 0,
    info: 0,
    totalUnique: 0,
    liveVerified: 0,
    docsVerified: 0,
    failedOrUnverified: 0,
  };

  for (const item of items) {
    const key = item.id.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);

    r[item.bucket] += 1;
    r.totalUnique += 1;
    if (item.proofStatus === 'live_verified') r.liveVerified += 1;
    else if (item.proofStatus === 'docs_verified') r.docsVerified += 1;
    else r.failedOrUnverified += 1;
  }
  return r;
}
