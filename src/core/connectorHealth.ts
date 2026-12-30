// Periodic health checks for public connectors with honest status:
// 'working' (עובד), 'waiting' (ממתין), or 'blocked' (חסום עם סיבה).
// Never marks a blocked or failed connector as connected.
import type { Db } from '../db/types';
import * as repo from '../db/repo';
import { probeHost, explainProbe, PROVIDERS, type ProviderInfo } from '../ai/providers';
import { testConnection, SERVICES, type ServiceId, type TokenStore } from './connections';

export type HealthState = 'working' | 'waiting' | 'blocked';

export interface ConnectorHealthEntry {
  id: ServiceId;
  name: string;
  status: HealthState;
  reason: string;
  account?: string;
  latencyMs: number;
  checkedAt: string;
}

export const HEALTH_LABEL: Record<HealthState, string> = {
  working: 'עובד',
  waiting: 'ממתין',
  blocked: 'חסום',
};

const HEALTH_ENDPOINTS: Record<ServiceId, string> = {
  github: 'https://api.github.com/user',
  notion: 'https://api.notion.com/v1/users/me',
};

export const HEALTH_INTERVAL_MS = 6 * 60 * 60 * 1000;
const KEY_LAST = 'connector_health_last';
const KEY_RESULTS = 'connector_health_results';

export function healthTone(status: HealthState): 'good' | 'warn' | 'bad' | 'info' | 'neutral' {
  if (status === 'working') return 'good';
  if (status === 'blocked') return 'bad';
  return 'info';
}

/** Run an honest live check on one public connector without ever marking blocked as connected. */
export async function checkConnectorHealth(
  db: Db,
  store: TokenStore,
  id: ServiceId,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 8000,
): Promise<ConnectorHealthEntry> {
  const info = SERVICES.find((s) => s.id === id)!;
  const t0 = Date.now();
  const checkedAt = new Date().toISOString();
  const token = await store.get(id);

  // First check network reachability so blocks/filter pages are reported with exact reason.
  const probe = await probeHost(HEALTH_ENDPOINTS[id], fetchImpl, timeoutMs);
  if (!probe.ok) {
    const reason = explainProbe(probe);
    await repo.setConnection(db, id, 'error', '', reason);
    return { id, name: info.name, status: 'blocked', reason, latencyMs: Date.now() - t0, checkedAt };
  }

  // Reachable, but no token configured yet -> waiting (never fake connected).
  if (!token) {
    const reason = 'זמין ברשת, ממתין להגדרת token';
    return { id, name: info.name, status: 'waiting', reason, latencyMs: Date.now() - t0, checkedAt };
  }

  // Token present -> verify against the live API.
  try {
    const account = await testConnection(db, store, id, fetchImpl);
    const usage = await repo.connectorUsageSummary(db, id);
    const reason = usage.count === 0 ? 'מאומת וזמין — מוכן, טרם שימש' : `פעיל · שימש ${usage.count} פעמים`;
    return { id, name: info.name, status: 'working', reason, account, latencyMs: Date.now() - t0, checkedAt };
  } catch (e: any) {
    const reason = String(e?.message ?? e);
    return { id, name: info.name, status: 'blocked', reason, latencyMs: Date.now() - t0, checkedAt };
  }
}

export async function loadConnectorHealth(db: Db): Promise<{ lastCheckedAt: string | null; entries: ConnectorHealthEntry[] }> {
  const last = (await repo.getSetting(db, KEY_LAST, '')) || null;
  let entries: ConnectorHealthEntry[] = [];
  try {
    const parsed = JSON.parse(await repo.getSetting(db, KEY_RESULTS, '[]'));
    if (Array.isArray(parsed)) entries = parsed;
  } catch {
    entries = [];
  }
  return { lastCheckedAt: last, entries };
}

/** Run periodic checks for all public connectors, skipping when the last run is still fresh unless forced. */
export function summarizeHealth(entries: ConnectorHealthEntry[]): { working: number; waiting: number; blocked: number } {
  return {
    working: entries.filter((e) => e.status === 'working').length,
    waiting: entries.filter((e) => e.status === 'waiting').length,
    blocked: entries.filter((e) => e.status === 'blocked').length,
  };
}

/** Counts public connectors honestly from DB + latest health results; blocked connectors are NEVER counted as working/connected. */
export async function countConnectedPublicConnectors(db: Db): Promise<{ working: number; waiting: number; blocked: number }> {
  const conns = await repo.listConnections(db);
  const { entries } = await loadConnectorHealth(db);
  let working = 0, waiting = 0, blocked = 0;
  for (const s of SERVICES) {
    const c = conns.find((x) => x.service === s.id);
    const h = entries.find((x) => x.id === s.id);
    if (h?.status === 'blocked' || c?.status === 'error') blocked++;
    else if (repo.isConnectorConnected(c?.status ?? 'disconnected', h?.status)) working++;
    else waiting++;
  }
  return { working, waiting, blocked };
}

export async function checkAllPublicConnectors(
  db: Db,
  store: TokenStore,
  opts: { force?: boolean; intervalMs?: number; fetchImpl?: typeof fetch; nowMs?: number } = {},
): Promise<{ skipped: boolean; lastCheckedAt: string | null; entries: ConnectorHealthEntry[]; summary: { working: number; waiting: number; blocked: number } }> {
  const nowMs = opts.nowMs ?? Date.now();
  const intervalMs = opts.intervalMs ?? HEALTH_INTERVAL_MS;
  const cached = await loadConnectorHealth(db);
  if (!opts.force && cached.lastCheckedAt && nowMs - new Date(cached.lastCheckedAt).getTime() < intervalMs) {
    return { skipped: true, lastCheckedAt: cached.lastCheckedAt, entries: cached.entries, summary: summarizeHealth(cached.entries) };
  }
  const entries = await Promise.all(
    SERVICES.map((s) => checkConnectorHealth(db, store, s.id, opts.fetchImpl)),
  );
  const stamp = new Date(nowMs).toISOString();
  await repo.setSetting(db, KEY_LAST, stamp);
  await repo.setSetting(db, KEY_RESULTS, JSON.stringify(entries));
  return { skipped: false, lastCheckedAt: stamp, entries, summary: summarizeHealth(entries) };
}

export interface PublicConnectResult {
  id: string;
  name: string;
  status: HealthState;
  reason: string;
  enabled: boolean;
  checkedAt: string;
}

/** Public connectors that require NO personal account, NO login, and NO payment (keyless free AI only). */
export function publicKeylessProviders(): ProviderInfo[] {
  return PROVIDERS.filter((p) => p.keyless === true && p.cost !== 'paid' && /^https:\/\//i.test(p.baseUrl));
}

/** Probe and enable ONLY public keyless free connectors. Never touches personal accounts (GitHub, Notion, Google, Supabase). */
export async function connectPublicConnectors(opts: {
  enableProvider: (id: string) => Promise<void>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => Date;
}): Promise<{ results: PublicConnectResult[]; enabledCount: number; blockedCount: number; checkedAt: string }> {
  const checkedAt = (opts.now ? opts.now() : new Date()).toISOString();
  const list = publicKeylessProviders();
  const results: PublicConnectResult[] = [];
  for (const p of list) {
    const probe = await probeHost(p.baseUrl, opts.fetchImpl, opts.timeoutMs ?? 8000);
    if (probe.ok) {
      await opts.enableProvider(p.id);
      results.push({ id: p.id, name: p.name, status: 'working', reason: 'זמין ברשת והופעל (ציבורי, בלי חשבון אישי ובלי עלות)', enabled: true, checkedAt });
    } else {
      results.push({ id: p.id, name: p.name, status: 'blocked', reason: explainProbe(probe), enabled: false, checkedAt });
    }
  }
  return {
    results,
    enabledCount: results.filter((r) => r.enabled).length,
    blockedCount: results.filter((r) => r.status === 'blocked').length,
    checkedAt,
  };
}

/** Honest Hebrew status line combining status, last check time, and block reason when applicable. */
export function formatConnectorStatusLine(entry: { status: HealthState; reason: string; checkedAt?: string | null }): string {
  const label = HEALTH_LABEL[entry.status];
  const time = entry.checkedAt ? new Date(entry.checkedAt).toLocaleString('he-IL') : 'טרם נבדק';
  return entry.status === 'blocked'
    ? `${label} · ${entry.reason} (נבדק: ${time})`
    : `${label} · נבדק: ${time}${entry.reason ? ` · ${entry.reason}` : ''}`;
}
