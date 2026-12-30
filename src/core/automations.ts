import { hebrewError } from './hebrewError';
import * as repo from '../db/repo';
import { startRun } from '../agent/agent';
import { agentDeps, initServices } from './services';
import { emitChange } from './bus';
import type { Automation } from '../db/types';
import type { Device } from '../agent/device';

const todayStr = () => new Date().toISOString().slice(0, 10);

/** Automations run inside the app: when it opens, any automation that is due today and hasn't run yet runs once.
 *  Daily ones also get a reminder notification at their time (set up in the control center). */
export async function runDueAutomations(): Promise<number> {
  const db = await initServices();
  if (await repo.getSetting(db, 'paused_all')) return 0; // "stop everything" is on
  const list = (await repo.listAutomations(db)).filter((a) => a.enabled);
  const now = new Date();
  const hhmm = now.toTimeString().slice(0, 5);
  let ran = 0;
  for (const a of list) {
    if (a.last_run && a.last_run.slice(0, 10) === todayStr()) continue;
    if (a.kind === 'daily' && hhmm < a.time) continue;
    await runAutomation(a);
    ran++;
    emitChange();
  }
  return ran;
}

/** Run one automation now, in the "אוטומציות" conversation. Returns the agent's status. */
export async function runAutomation(a: Automation): Promise<string> {
  const db = await initServices();
  await repo.updateAutomation(db, a.id, { last_run: new Date().toISOString() });
  let conv = (await repo.listConversations(db)).find((c) => c.title === 'אוטומציות');
  if (!conv) conv = await repo.createConversation(db, 'אוטומציות');
  await repo.addMessage(db, conv.id, 'user', `[אוטומציה: ${a.name}] ${a.prompt}`);
  try {
    const out = await startRun(await agentDeps(), conv.id, a.prompt);
    await repo.addMessage(db, conv.id, 'assistant', out.text, out.runId);
    await repo.logActivity(db, 'automation', `האוטומציה "${a.name}" רצה: ${out.status}`);
    emitChange();
    return out.status;
  } catch (e: any) {
    await repo.logActivity(db, 'automation', `האוטומציה "${a.name}" נכשלה: ${hebrewError(e)}`);
    emitChange();
    throw e;
  }
}

/** Next time today or tomorrow at HH:MM, local time. */
export function nextAt(time: string, from = new Date()): Date {
  const [h, m] = time.split(':').map(Number);
  const next = new Date(from); next.setHours(h, m, 0, 0);
  if (next <= from) next.setDate(next.getDate() + 1);
  return next;
}

/** Turn a daily automation on or off: the reminder is set again or cancelled to match. */
export async function setAutomationEnabled(device: Device, a: Automation, enabled: boolean, time = a.time): Promise<{ reminder: boolean }> {
  const db = await initServices();
  if (a.notification_id) await device.cancelNotification(a.notification_id).catch(() => {});
  let id: string | null = null;
  if (enabled && a.kind === 'daily') {
    try { id = await device.scheduleNotification(`SUPER AGENT: ${a.name}`, 'האוטומציה תרוץ כשתפתחי את האפליקציה', nextAt(time)); } catch { id = null; }
  }
  await repo.updateAutomation(db, a.id, { enabled: enabled ? 1 : 0, notification_id: id, time });
  emitChange();
  return { reminder: !!id };
}
