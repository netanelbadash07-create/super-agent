import Constants from 'expo-constants';
import { CloudClient, CloudError, newAccountKey } from '../cloud/client';
import { syncNow, restoreAll, type SyncResult } from '../cloud/sync';
import { listCloudJobs, importResults, latestMorningReport, cloudStatus, cloudApprovals, decideCloudApprovalAs, type CloudJob, type MorningReport, type CloudStatus, type CloudApproval } from '../cloud/night';
import { setCloudProvider } from '../cloud/provider';
import { getSecret, setSecret } from './secrets';
import { initServices, device } from './services';
import * as repo from '../db/repo';
import { emitChange } from './bus';
import { maySyncToCloud, requireApprover, requireCloudConsent, type CloudConsent } from './privacy';

const extra: any = Constants.expoConfig?.extra ?? {};
export const DEFAULT_CLOUD_URL: string = extra.cloudUrl ?? '';
export const DEFAULT_CLOUD_KEY: string = extra.cloudPublishableKey ?? '';

let client: CloudClient | null = null;

export interface CloudSetup { url: string; anonKey: string; enabled: boolean; connected: boolean }

export async function cloudSetup(): Promise<CloudSetup> {
  const db = await initServices();
  return {
    url: await repo.getSetting(db, 'cloud_url', DEFAULT_CLOUD_URL),
    anonKey: await repo.getSetting(db, 'cloud_anon_key', DEFAULT_CLOUD_KEY),
    enabled: (await repo.getSetting(db, 'cloud_enabled', '0')) === '1',
    connected: !!(await getSecret('cloud_account_key')),
  };
}

export async function cloudConsent(): Promise<CloudConsent | null> {
  const db = await initServices();
  try { return JSON.parse(await repo.getSetting(db, 'cloud_consent', 'null')); } catch { return null; }
}

export async function getCloud(): Promise<CloudClient | null> {
  if (!maySyncToCloud(await cloudConsent())) { client = null; return null; }
  const s = await cloudSetup();
  const accountKey = await getSecret('cloud_account_key');
  if (!s.enabled || !accountKey || !s.url || !s.anonKey) { client = null; return null; }
  client = new CloudClient({ url: s.url, anonKey: s.anonKey, accountKey });
  return client;
}
setCloudProvider(() => client);

/** Turn the cloud on: create this phone's private key and register it in her project. */
export async function connectCloud(url: string, anonKey: string, consent: CloudConsent): Promise<string> {
  requireCloudConsent(consent);
  const db = await initServices();
  await repo.setSetting(db, 'cloud_url', url.trim());
  await repo.setSetting(db, 'cloud_anon_key', anonKey.trim());
  let key = await getSecret('cloud_account_key');
  if (!key) { key = newAccountKey(); await setSecret('cloud_account_key', key); }
  const c = new CloudClient({ url: url.trim(), anonKey: anonKey.trim(), accountKey: key });
  const r = await c.rpc<{ created: boolean }>('sa_register', { p_label: 'SUPER AGENT phone' });
  await repo.setSetting(db, 'cloud_consent', JSON.stringify(consent));
  await repo.setSetting(db, 'cloud_enabled', '1');
  client = c;
  await repo.logActivity(db, 'cloud', r.created ? 'הענן חובר: המכשיר נרשם בפרויקט Supabase' : 'הענן חובר מחדש');
  scheduleMorningNotice().catch(() => {});
  emitChange();
  return r.created ? 'הענן חובר. מעכשיו הנתונים נשמרים גם בענן.' : 'המכשיר כבר היה רשום; החיבור חודש.';
}

export async function disconnectCloud() {
  const db = await initServices();
  await repo.setSetting(db, 'cloud_enabled', '0');
  await repo.setSetting(db, 'cloud_consent', 'null');
  await repo.setSetting(db, 'cloud_auto_done', '1');
  client = null; emitChange();
}

let syncing: Promise<SyncResult | null> | null = null;
/** Push local changes, pull remote ones, and bring in finished night work. Never throws. */
export function syncCloud(): Promise<SyncResult | null> {
  if (syncing) return syncing;
  syncing = (async () => {
    const db = await initServices();
    try {
      const c = await getCloud();
      if (!c) return null;
      const r = await syncNow(db, c);
      await importResults(db, await listCloudJobs(c));
      const rep = await latestMorningReport(c);
      if (rep) await repo.setSetting(db, 'morning_report', JSON.stringify(rep));
      await repo.setSetting(db, 'cloud_last_error', '');
      emitChange();
      return r;
    } catch (e) {
      await repo.setSetting(db, 'cloud_last_error', e instanceof CloudError ? e.hebrew : String(e));
      emitChange();
      return null;
    } finally { syncing = null; }
  })();
  return syncing;
}

export async function restoreFromCloud(): Promise<number> {
  const c = await getCloud();
  if (!c) throw new CloudError('config', 'not configured', 'הענן עוד לא חובר.');
  const n = await restoreAll(await initServices(), c);
  emitChange();
  return n;
}

export async function cloudOverview(): Promise<{ status: CloudStatus | null; jobs: CloudJob[]; error: string | null }> {
  const c = await getCloud();
  if (!c) return { status: null, jobs: [], error: null };
  try { return { status: await cloudStatus(c), jobs: await listCloudJobs(c), error: null }; }
  catch (e) { return { status: null, jobs: [], error: e instanceof CloudError ? e.hebrew : String(e) }; }
}

export async function cachedMorningReport(): Promise<MorningReport | null> {
  const db = await initServices();
  try { return JSON.parse(await repo.getSetting(db, 'morning_report', 'null')); } catch { return null; }
}

export async function setNightAiKey(enable: boolean): Promise<boolean> {
  const c = await getCloud();
  if (!c) throw new CloudError('config', 'not configured', 'קודם צריך לחבר את הענן.');
  const key = enable ? (await getSecret('gemini_key')) ?? '' : '';
  if (enable && !key) throw new CloudError('config', 'no key', 'קודם צריך לשמור מפתח Gemini באפליקציה.');
  return c.rpc<boolean>('sa_set_ai_key', { p_ai_key: key });
}

let timer: ReturnType<typeof setInterval> | null = null;
/** A local reminder at 07:05 that the morning report is ready (no push service needed). */
export async function scheduleMorningNotice(): Promise<void> {
  const db = await initServices();
  const s = await cloudSetup();
  const old = await repo.getSetting(db, 'morning_notice_id', '');
  if (old) await device.cancelNotification(old).catch(() => {});
  if (!s.enabled) { await repo.setSetting(db, 'morning_notice_id', ''); return; }
  const at = new Date(); at.setHours(7, 5, 0, 0);
  if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
  try {
    const id = await device.scheduleNotification('SUPER AGENT · דוח הבוקר מוכן', 'מה הושלם בלילה, מה מחכה לאישורך ומה על הפרק היום.', at);
    await repo.setSetting(db, 'morning_notice_id', id);
  } catch { /* notifications not allowed or not available */ }
}

/** Never auto-connect: cloud sync starts only after explicit consent via connectCloud. */
export async function autoConnectCloudOnce(): Promise<string | null> { return null; }

/** Delete this account's cloud data. Local key/consent are cleared only after the server confirms.
 *  Requires the server RPC sa_delete_account_data; if it is absent this throws and nothing is claimed deleted. */
export async function deleteCloudData(decidedBy: string, confirmText: string): Promise<void> {
  const who = requireApprover(decidedBy);
  if (confirmText.trim() !== 'מחק נתוני ענן') throw new Error('כדי למחוק נתוני ענן צריך להקליד בדיוק: מחק נתוני ענן');
  const c = await getCloud();
  if (!c) throw new Error('הענן לא מחובר או שאין הסכמת סנכרון, אז אי אפשר לאמת מחיקה בענן.');
  const ok = await c.rpc<boolean>('sa_delete_account_data', {});
  if (ok !== true) throw new Error('השרת לא אישר מחיקה. שום דבר לא נמחק מקומית.');
  const db = await initServices();
  await setSecret('cloud_account_key', '');
  await repo.setSetting(db, 'cloud_enabled', '0');
  await repo.setSetting(db, 'cloud_consent', 'null');
  client = null;
  await repo.logActivity(db, 'cloud', `נתוני הענן נמחקו ואומתו בשרת, לפי בקשת ${who.label}`);
  emitChange();
}

export function startCloudLoop() {
  scheduleMorningNotice().catch(() => {});
  if (timer) return;
  autoConnectCloudOnce().catch(() => {}).finally(() => { syncCloud().catch(() => {}); });
  timer = setInterval(() => { syncCloud().catch(() => {}); }, 5 * 60 * 1000);
}


/** Pending night-work approvals waiting in the cloud. Empty when cloud is off or consent is missing. */
export async function listCloudApprovals(): Promise<CloudApproval[]> {
  const c = await getCloud();
  if (!c) return [];
  return (await cloudApprovals(c)).filter((a) => a.status === 'pending');
}

/** Approve/reject a cloud approval as a named person; identity is written to the local activity log. */
export async function decideCloudApproval(id: number, approve: boolean, decidedBy: string): Promise<void> {
  const who = requireApprover(decidedBy);
  const c = await getCloud();
  if (!c) throw new Error('הענן לא מחובר או שאין הסכמת סנכרון.');
  const db = await initServices();
  const ok = await decideCloudApprovalAs(c, id, approve, who.label,
    (text) => repo.logActivity(db, 'approval', text));
  if (!ok) throw new Error('האישור כבר הוכרע או לא נמצא בענן.');
  emitChange();
}
