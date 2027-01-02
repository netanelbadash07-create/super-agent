import { Platform } from 'react-native';
import type { Db } from '../db/types';
import { getDb } from '../db/expoDb';
import * as repo from '../db/repo';
import { AiError, DEFAULT_MODELS, sanitizeKey, type AiEngine } from '../ai/gemini';
import { ChainEngine, freeAndLocalProviders, listUnprovenBackups, orderProviders, orderProvidersWithProof, providerInfo, PROVIDERS, setBrowserApp, setCloudflareRelay, probeHost, providerFences, type ProviderConfig, type TestResult } from '../ai/providers';
setBrowserApp(Platform.OS === 'web');
// On the website, Cloudflare goes through the relay only when this network reaches Cloudflare by itself, so the relay never gets around a block.
if (Platform.OS === 'web' && typeof fetch === 'function') {
  probeHost('https://api.cloudflare.com/client/v4/ips').then((r) => setCloudflareRelay(r.ok && r.reason === 'ok')).catch(() => setCloudflareRelay(false));
}
import { device } from '../agent/deviceImpl';
import type { PhoneMode } from '../agent/device';
import type { AgentDeps } from '../agent/agent';
import { JobRunner } from '../jobs/runner';
import { buildApp, modifyApp } from '../builder/pipeline';
import { runtimeTest } from './qa';
import { getSecret, setSecret } from './secrets';
import { emitChange } from './bus';
import { setTokenStore } from './connections';
import { tokenStore } from './tokenStore';
import { setImageKeySource } from './images';
setTokenStore(tokenStore);

export interface AppSettings {
  apiKey: string;
  models: string[];
  /** Models for the app studio; empty = same as chat. */
  studioModels: string[];
  phoneMode: PhoneMode;
  autoAllowed: string[];
  timeoutSec: number;
  /** AI providers in the model manager (keys come from secure storage). */
  providers: ProviderConfig[];
  /** The provider the chat uses first. */
  primary: string;
  /** Provider for the app studio; '' = same as the chat. */
  studioProvider: string;
  /** A provider of her choice for each specialist role (planner, designer, developer...); missing = same as the chat. */
  roleProviders: Record<string, string>;
}

const keyName = (id: string) => (id === 'gemini' ? 'gemini_key' : `ai_key_${id}`);

let db: Db | null = null;
let runner: JobRunner | null = null;
let settingsCache: AppSettings | null = null;
let provenCache: Record<string, { at: string; latencyMs: number; model: string }> = {};

let initPromise: Promise<Db> | null = null;
export const MAX_DAILY_MODEL_GENERATIONS = 40;

function withDailyGenerationCap(inner: AiEngine): AiEngine {
  return {
    models: inner.models,
    async generate(request) {
      if (db && !(await repo.claimDailyGeneration(db, MAX_DAILY_MODEL_GENERATIONS))) {
        const error = new AiError('quota', 'internal daily generation cap', 0);
        error.explain = `נחסמה יצירת מודל: המכסה הפנימית היומית (${MAX_DAILY_MODEL_GENERATIONS}) נוצלה. זו מכסת בקשות באפליקציה, לא תקרת עלות כספית; חיובי ספק עדיין אינם ניתנים לאימות כאן.`;
        throw error;
      }
      return inner.generate(request);
    },
  };
}

export function initServices(): Promise<Db> {
  if (!initPromise) initPromise = doInit().catch((e) => { initPromise = null; throw e; });
  return initPromise;
}

async function doInit(): Promise<Db> {
  db = await getDb();
  await repo.recoverInterruptedRuns(db);
  runner = new JobRunner({
    db,
    onChange: emitChange,
    onFinished: (job, ok, result) => {
      device.notifyNow(ok ? 'SUPER AGENT: עבודה הסתיימה' : 'SUPER AGENT: עבודה נכשלה', result).catch(() => {});
    },
    handlers: {
      builder_build: async (job, h) => {
        const { projectId } = JSON.parse(job.payload);
        const r = await buildApp({ db: db!, engine: () => freeStudioEngine(h.signal, 'build'), engineFor: () => freeStudioEngine(h.signal, 'build'), runtimeTest: (html: string) => runtimeTest(html), log: h.log, isCancelled: h.isCancelled, saveCheckpoint: h.saveCheckpoint }, projectId, h.checkpoint);
        return r.passed ? 'האפליקציה נבנתה ועברה את הבדיקות' : 'האפליקציה נבנתה, אבל נשארו בעיות בבדיקות';
      },
      builder_modify: async (job, h) => {
        const { projectId, request } = JSON.parse(job.payload);
        const r = await modifyApp({ db: db!, engine: () => freeStudioEngine(h.signal, 'build'), engineFor: () => freeStudioEngine(h.signal, 'build'), runtimeTest: (html: string) => runtimeTest(html), log: h.log, isCancelled: h.isCancelled, saveCheckpoint: h.saveCheckpoint }, projectId, request, h.checkpoint);
        return r.passed ? 'השינוי בוצע ועבר את הבדיקות' : 'השינוי בוצע, אבל נשארו בעיות בבדיקות';
      },
    },
  });
  await runner.recover();
  runner.drain().catch(() => {});
  return db;
}

export const getDbSync = () => { if (!db) throw new Error('מסד הנתונים עוד לא מוכן. נסו שוב בעוד רגע.'); return db; };
export const jobs = () => runner!;
export function kickJobs() { runner?.drain().catch(() => {}); }

setImageKeySource(async () => (await loadSettings()).providers.map((p) => ({ id: p.id, key: p.key, enabled: p.enabled, baseUrl: p.baseUrl })));

export async function loadSettings(): Promise<AppSettings> {
  const d = await initServices();
  const models = (await repo.getSetting(d, 'models', '')).split(',').map((s) => s.trim()).filter(Boolean);
  const gemKey = sanitizeKey((await getSecret('gemini_key')) ?? '');
  let stored: Omit<ProviderConfig, 'key'>[] = [];
  try { stored = JSON.parse(await repo.getSetting(d, 'ai_providers', '[]')); } catch { stored = []; }
  if (!stored.some((x) => x.id === 'gemini')) stored.unshift({ id: 'gemini', enabled: !!gemKey || !stored.length, models: models.length ? models : DEFAULT_MODELS });
  // Services that need no key or account are on by themselves, as the last backups. Turning one off is kept.
  for (const p of PROVIDERS) if (p.keyless && !stored.some((x) => x.id === p.id)) stored.push({ id: p.id, enabled: true, models: [] });
  const providers: ProviderConfig[] = [];
  for (const x of stored) {
    if (!providerInfo(x.id)) continue;
    const key = x.id === 'gemini' ? gemKey : sanitizeKey((await getSecret(keyName(x.id))) ?? '');
    let extraKeys: string[] = [];
    try { extraKeys = JSON.parse((await getSecret(keyName(x.id) + '_extra')) ?? '[]').map((k: string) => sanitizeKey(String(k))).filter(Boolean); } catch { extraKeys = []; }
    providers.push({ id: x.id, enabled: !!x.enabled, models: x.id === 'gemini' && models.length ? models : (x.models ?? []), baseUrl: x.baseUrl, key, paidBackup: !!x.paidBackup, extraKeys });
  }
  const raw_roles = await repo.getSetting(d, 'ai_role_providers', '{}');
  provenCache = await repo.freshProvenProviders(d).catch(() => ({}));
  settingsCache = {
    apiKey: gemKey,
    models: models.length ? models : DEFAULT_MODELS,
    studioModels: (await repo.getSetting(d, 'studio_models', '')).split(',').map((s) => s.trim()).filter(Boolean),
    phoneMode: ((await repo.getSetting(d, 'phone_mode', 'approve')) as PhoneMode),
    autoAllowed: (await repo.getSetting(d, 'auto_allowed', '')).split(',').filter(Boolean),
    timeoutSec: Number(await repo.getSetting(d, 'timeout_sec', '60')) || 60,
    providers,
    primary: await repo.getSetting(d, 'ai_primary', 'gemini'),
    studioProvider: await repo.getSetting(d, 'ai_studio_provider', ''),
    roleProviders: (() => { try { return JSON.parse(raw_roles) ?? {}; } catch { return {}; } })(),
  };
  return settingsCache;
}

export async function saveSettings(patch: Partial<AppSettings>) {
  const d = await initServices();
  if (patch.apiKey !== undefined) await setSecret('gemini_key', sanitizeKey(patch.apiKey));
  if (patch.models) await repo.setSetting(d, 'models', patch.models.join(','));
  if (patch.studioModels) await repo.setSetting(d, 'studio_models', patch.studioModels.join(','));
  if (patch.phoneMode) await repo.setSetting(d, 'phone_mode', patch.phoneMode);
  if (patch.autoAllowed) await repo.setSetting(d, 'auto_allowed', patch.autoAllowed.join(','));
  if (patch.timeoutSec) await repo.setSetting(d, 'timeout_sec', String(patch.timeoutSec));
  if (patch.primary !== undefined) await repo.setSetting(d, 'ai_primary', patch.primary);
  if (patch.studioProvider !== undefined) await repo.setSetting(d, 'ai_studio_provider', patch.studioProvider);
  if (patch.roleProviders !== undefined) await repo.setSetting(d, 'ai_role_providers', JSON.stringify(patch.roleProviders));
  await loadSettings();
  emitChange();
}

/** Saves one provider of the model manager. The key goes to secure storage, never to the database. */
export async function saveProvider(id: string, patch: { key?: string; enabled?: boolean; models?: string[]; baseUrl?: string; paidBackup?: boolean; extraKeys?: string[] }) {
  const d = await initServices();
  if (!providerInfo(id)) throw new Error('ספק לא מוכר');
  const s = settingsCache ?? (await loadSettings());
  const list = s.providers.map(({ key: _k, extraKeys: _e, ...rest }) => rest);
  let cur = list.find((x) => x.id === id);
  if (!cur) { cur = { id, enabled: false, models: [] }; list.push(cur); }
  if (patch.enabled !== undefined) cur.enabled = patch.enabled;
  if (patch.models) { cur.models = patch.models.map((m) => m.trim()).filter(Boolean); if (id === 'gemini') await repo.setSetting(d, 'models', cur.models.join(',')); }
  if (patch.baseUrl !== undefined) cur.baseUrl = patch.baseUrl.trim();
  if (patch.paidBackup !== undefined) cur.paidBackup = patch.paidBackup;
  if (patch.key !== undefined) await setSecret(keyName(id), sanitizeKey(patch.key));
  if (patch.extraKeys !== undefined) await setSecret(keyName(id) + '_extra', JSON.stringify(patch.extraKeys.map(sanitizeKey).filter(Boolean)));
  await repo.setSetting(d, 'ai_providers', JSON.stringify(list));
  await loadSettings();
  emitChange();
}

/** Moves a provider up or down in the failover order (the order backups are tried in). */
export async function moveProvider(id: string, dir: -1 | 1) {
  const d = await initServices();
  const s = settingsCache ?? (await loadSettings());
  const list = s.providers.map(({ key: _k, extraKeys: _e, ...rest }) => rest);
  const i = list.findIndex((x) => x.id === id);
  let j = i + dir;
  while (j >= 0 && j < list.length && !list[j].enabled) j += dir; // skip providers that are off
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await repo.setSetting(d, 'ai_providers', JSON.stringify(list));
  await loadSettings();
  emitChange();
}

export function freshProvenSet(): Set<string> {
  return new Set(Object.keys(provenCache));
}

/** Persist a live provider test result so failover trusts only freshly proven providers. */
export async function recordProviderTest(providerId: string, res: TestResult): Promise<void> {
  const d = await initServices();
  const model = res.model ? `${providerId}:${res.model}` : `${providerId}:${providerInfo(providerId)?.defaultModel ?? ''}`;
  await repo.recordAiCall(d, model, res.ok, res.latencyMs ?? 0, res.ok ? null : 'unknown', providerId);
  if (res.ok) provenCache[providerId] = { at: repo.now(), latencyMs: res.latencyMs ?? 0, model: res.model ?? '' };
  else delete provenCache[providerId];
  emitChange();
}

const recordCall = (m: { model: string; ok: boolean; latencyMs: number; errorKind: string | null; provider?: string }) => {
  const pid = m.provider ?? 'gemini';
  if (m.ok) provenCache[pid] = { at: repo.now(), latencyMs: m.latencyMs, model: m.model.replace(/^[a-z0-9_]+:/i, '') };
  else if (m.errorKind === 'auth' || m.errorKind === 'payment' || m.errorKind === 'no_key') delete provenCache[pid];
  if (db) repo.recordAiCall(db, m.model, m.ok, m.latencyMs, m.errorKind, pid).catch(() => {});
};

/** The failover chain in order: primary first, then only backups with fresh live proof (paid ones only if she allowed it). */
export function aiChain(purpose: 'chat' | 'studio' = 'chat') {
  const s = settingsCache;
  const primary = purpose === 'studio' && s?.studioProvider ? s.studioProvider : s?.primary ?? 'gemini';
  return orderProvidersWithProof(s?.providers ?? [], primary, freshProvenSet());
}

/** The chat engine: primary first, then only free/local backups with fresh live proof. */
/** Incognito engine: no daily-cap claim and no ai_calls row, so a secret chat leaves no DB residue. */
export function incognitoEngine(signal?: AbortSignal): AiEngine {
  const s = settingsCache;
  return new ChainEngine(orderProvidersWithProof(s?.providers ?? [], s?.primary ?? 'gemini', freshProvenSet()), { fences: providerFences,
    timeoutMs: (s?.timeoutSec ?? 60) * 1000, signal,
  });
}

export function engine(signal?: AbortSignal, purpose: 'chat' | 'studio' = 'chat'): AiEngine {
  const s = settingsCache;
  const list = (s?.providers ?? []).map((c) => (c.id === 'gemini' && purpose === 'studio' && s?.studioModels?.length ? { ...c, models: s.studioModels } : c));
  const primary = purpose === 'studio' && s?.studioProvider ? s.studioProvider : s?.primary ?? 'gemini';
  const proven = freshProvenSet();
  const skippedUnproven = Array.from(new Set(listUnprovenBackups(list, primary, proven).map((c) => c.id)));
  return withDailyGenerationCap(new ChainEngine(orderProvidersWithProof(list, primary, proven), { fences: providerFences,
    timeoutMs: (s?.timeoutSec ?? 60) * 1000,
    signal,
    onCall: recordCall,
    skippedUnproven,
  }));
}

/** The engine for one specialist role: her chosen provider for that role first, then only freshly proven backups. */
export function roleEngine(roleId: string, signal?: AbortSignal, purpose: 'chat' | 'studio' = 'chat'): AiEngine {
  const s = settingsCache;
  const chosen = s?.roleProviders?.[roleId];
  if (!chosen) return engine(signal, purpose);
  const proven = freshProvenSet();
  const skippedUnproven = Array.from(new Set(listUnprovenBackups(s?.providers ?? [], chosen, proven).map((c) => c.id)));
  return withDailyGenerationCap(new ChainEngine(orderProvidersWithProof(s?.providers ?? [], chosen, proven), { fences: providerFences,
    timeoutMs: (s?.timeoutSec ?? 60) * 1000,
    signal,
    onCall: recordCall,
    skippedUnproven,
  }));
}

/** True when at least one provider is on and has what it needs. */
export function hasAi(s: AppSettings): boolean {
  return s.providers.some((c) => c.enabled && (!providerInfo(c.id)?.needsKey || !!c.key));
}
export { PROVIDERS };

/** Engine for the app studio: its own models when chosen in settings. */
export const studioEngine = (signal?: AbortSignal) => engine(signal, 'studio');

/** Select one configured free/local provider so data destinations are explicit and never fail over silently. */
function selectedFreeStudioProvider(): ProviderConfig | null {
  const s = settingsCache;
  const eligible = freeAndLocalProviders(s?.providers ?? []).map((c) => c.id === 'gemini' && s?.studioModels?.length ? { ...c, models: s.studioModels } : c);
  const preferred = [s?.studioProvider, s?.primary, eligible[0]?.id].find((id) => id && eligible.some((c) => c.id === id)) ?? '';
  return orderProviders(eligible, preferred)[0] ?? null;
}

export function freeStudioProviderInfo() {
  const selected = selectedFreeStudioProvider();
  const info = selected ? providerInfo(selected.id) : null;
  return selected && info ? { ...info, models: selected.models.filter(Boolean).length ? selected.models.filter(Boolean) : [info.defaultModel] } : null;
}

/** Studio builds and Preview AI prefer the selected free/local provider and fail over ONLY to other free/local providers with fresh live proof. */
/** A whole app is written in one call; free models need minutes for it, not the 30s an in-product answer gets. */
const BUILD_CALL_TIMEOUT_MS = 600000;

export function freeStudioEngine(signal?: AbortSignal, purpose: 'reply' | 'build' = 'reply'): AiEngine {
  const s = settingsCache;
  const eligible = freeAndLocalProviders(s?.providers ?? []).map((c) => c.id === 'gemini' && s?.studioModels?.length ? { ...c, models: s.studioModels } : c);
  const selected = selectedFreeStudioProvider();
  // Try every zero-cost provider in turn: a quota fence skips a spent provider, and trying a
  // backup is how it earns live proof. Proof-filtering here left Gemini as the only engine.
  const chain = selected ? orderProviders(eligible, selected.id) : [];
  const skippedUnproven: string[] = [];
  return withDailyGenerationCap(new ChainEngine(chain, { fences: providerFences,
    timeoutMs: purpose === 'build' ? Math.max((s?.timeoutSec ?? 60) * 1000, BUILD_CALL_TIMEOUT_MS) : Math.min((s?.timeoutSec ?? 60) * 1000, 30000),
    signal,
    onCall: recordCall,
    skippedUnproven,
  }));
}

export async function agentDeps(signal?: AbortSignal): Promise<AgentDeps> {
  const s = settingsCache ?? (await loadSettings());
  return {
    db: await initServices(), engine: () => engine(signal), engineFor: (role: string) => roleEngine(role, signal), device, signal,
    phoneMode: s.phoneMode, autoAllowed: s.autoAllowed,
    onUpdate: () => { emitChange(); kickJobs(); },
  };
}

export const isWeb = Platform.OS === 'web';
export { device };
