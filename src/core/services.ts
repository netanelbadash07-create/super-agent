import { Platform } from 'react-native';
import type { Db } from '../db/types';
import { getDb } from '../db/expoDb';
import * as repo from '../db/repo';
import { GeminiEngine, DEFAULT_MODELS } from '../ai/gemini';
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
setTokenStore(tokenStore);

export interface AppSettings {
  apiKey: string;
  models: string[];
  /** Models for the app studio; empty = same as chat. */
  studioModels: string[];
  phoneMode: PhoneMode;
  autoAllowed: string[];
  timeoutSec: number;
}

let db: Db | null = null;
let runner: JobRunner | null = null;
let settingsCache: AppSettings | null = null;

let initPromise: Promise<Db> | null = null;
export function initServices(): Promise<Db> {
  if (!initPromise) initPromise = doInit().catch((e) => { initPromise = null; throw e; });
  return initPromise;
}

async function doInit(): Promise<Db> {
  db = await getDb();
  runner = new JobRunner({
    db,
    onChange: emitChange,
    onFinished: (job, ok, result) => {
      device.notifyNow(ok ? 'SUPER AGENT: עבודה הסתיימה' : 'SUPER AGENT: עבודה נכשלה', result).catch(() => {});
    },
    handlers: {
      builder_build: async (job, h) => {
        const { projectId } = JSON.parse(job.payload);
        const r = await buildApp({ db: db!, engine: studioEngine, runtimeTest: (html: string) => runtimeTest(html), log: h.log, isCancelled: h.isCancelled, saveCheckpoint: h.saveCheckpoint }, projectId, h.checkpoint);
        return r.passed ? 'האפליקציה נבנתה ועברה את הבדיקות' : 'האפליקציה נבנתה, אבל נשארו בעיות בבדיקות';
      },
      builder_modify: async (job, h) => {
        const { projectId, request } = JSON.parse(job.payload);
        const r = await modifyApp({ db: db!, engine: studioEngine, runtimeTest: (html: string) => runtimeTest(html), log: h.log, isCancelled: h.isCancelled, saveCheckpoint: h.saveCheckpoint }, projectId, request);
        return r.passed ? 'השינוי בוצע ועבר את הבדיקות' : 'השינוי בוצע, אבל נשארו בעיות בבדיקות';
      },
    },
  });
  await runner.recover();
  runner.drain().catch(() => {});
  return db;
}

export const getDbSync = () => { if (!db) throw new Error('db not ready'); return db; };
export const jobs = () => runner!;
export function kickJobs() { runner?.drain().catch(() => {}); }

export async function loadSettings(): Promise<AppSettings> {
  const d = await initServices();
  const models = (await repo.getSetting(d, 'models', '')).split(',').map((s) => s.trim()).filter(Boolean);
  settingsCache = {
    apiKey: (await getSecret('gemini_key')) ?? '',
    models: models.length ? models : DEFAULT_MODELS,
    studioModels: (await repo.getSetting(d, 'studio_models', '')).split(',').map((s) => s.trim()).filter(Boolean),
    phoneMode: ((await repo.getSetting(d, 'phone_mode', 'approve')) as PhoneMode),
    autoAllowed: (await repo.getSetting(d, 'auto_allowed', '')).split(',').filter(Boolean),
    timeoutSec: Number(await repo.getSetting(d, 'timeout_sec', '60')) || 60,
  };
  return settingsCache;
}

export async function saveSettings(patch: Partial<AppSettings>) {
  const d = await initServices();
  if (patch.apiKey !== undefined) await setSecret('gemini_key', patch.apiKey.trim());
  if (patch.models) await repo.setSetting(d, 'models', patch.models.join(','));
  if (patch.studioModels) await repo.setSetting(d, 'studio_models', patch.studioModels.join(','));
  if (patch.phoneMode) await repo.setSetting(d, 'phone_mode', patch.phoneMode);
  if (patch.autoAllowed) await repo.setSetting(d, 'auto_allowed', patch.autoAllowed.join(','));
  if (patch.timeoutSec) await repo.setSetting(d, 'timeout_sec', String(patch.timeoutSec));
  await loadSettings();
  emitChange();
}

export function engine(signal?: AbortSignal, purpose: 'chat' | 'studio' = 'chat'): GeminiEngine {
  const s = settingsCache;
  return new GeminiEngine({
    apiKey: s?.apiKey ?? '',
    models: purpose === 'studio' && s?.studioModels?.length ? s.studioModels : s?.models,
    timeoutMs: (s?.timeoutSec ?? 60) * 1000,
    signal,
    onCall: (m) => { if (db) repo.recordAiCall(db, m.model, m.ok, m.latencyMs, m.errorKind).catch(() => {}); },
  });
}

/** Engine for the app studio: its own models when chosen in settings. */
export const studioEngine = (signal?: AbortSignal) => engine(signal, 'studio');

export async function agentDeps(signal?: AbortSignal): Promise<AgentDeps> {
  const s = settingsCache ?? (await loadSettings());
  return {
    db: await initServices(), engine: () => engine(signal), device, signal,
    phoneMode: s.phoneMode, autoAllowed: s.autoAllowed,
    onUpdate: () => { emitChange(); kickJobs(); },
  };
}

export const isWeb = Platform.OS === 'web';
export { device };
