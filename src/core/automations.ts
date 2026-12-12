import * as repo from '../db/repo';
import { startRun } from '../agent/agent';
import { agentDeps, initServices } from './services';
import { emitChange } from './bus';

const todayStr = () => new Date().toISOString().slice(0, 10);

/** Automations run inside the app: when it opens, any automation that is due today and hasn't run yet runs once.
 *  Daily ones also get a reminder notification at their time (set up in the control center). */
export async function runDueAutomations(): Promise<number> {
  const db = await initServices();
  const list = (await repo.listAutomations(db)).filter((a) => a.enabled);
  const now = new Date();
  const hhmm = now.toTimeString().slice(0, 5);
  let ran = 0;
  for (const a of list) {
    if (a.last_run && a.last_run.slice(0, 10) === todayStr()) continue;
    if (a.kind === 'daily' && hhmm < a.time) continue;
    await repo.updateAutomation(db, a.id, { last_run: now.toISOString() });
    let conv = (await repo.listConversations(db)).find((c) => c.title === 'אוטומציות');
    if (!conv) conv = await repo.createConversation(db, 'אוטומציות');
    await repo.addMessage(db, conv.id, 'user', `[אוטומציה: ${a.name}] ${a.prompt}`);
    try {
      const out = await startRun(await agentDeps(), conv.id, a.prompt);
      await repo.addMessage(db, conv.id, 'assistant', out.text, out.runId);
      await repo.logActivity(db, 'automation', `האוטומציה "${a.name}" רצה: ${out.status}`);
    } catch (e: any) {
      await repo.logActivity(db, 'automation', `האוטומציה "${a.name}" נכשלה: ${e?.message ?? e}`);
    }
    ran++;
    emitChange();
  }
  return ran;
}
