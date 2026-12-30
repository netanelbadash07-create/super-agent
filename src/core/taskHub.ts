import { ROLES, roleById } from '../agent/roles';
import { cleanProviderText } from '../agent/cleanText';
import type { AiEngine } from '../ai/gemini';

export type HubStatus = 'waiting' | 'running' | 'done' | 'failed';
export interface HubResult { roleId: string; role: string; status: HubStatus; text: string; attempt: number }
export interface HubRun { results: HubResult[]; decision: string; allOk: boolean }

export const HUB_STATUS_HE: Record<HubStatus, string> = {
  waiting: 'ממתין', running: 'רץ', done: 'סיים', failed: 'נכשל',
};

/**
 * One hub for every helper task: dispatch to specialist roles in parallel,
 * collect every result (failures included), retry once, merge by the chief
 * manager, and report live status. The user approves once, here.
 */
export async function runTaskHub(
  task: string,
  roleIds: string[],
  engineFor: (roleId: string) => AiEngine,
  onStatus?: (results: HubResult[]) => void,
): Promise<HubRun> {
  const roles = roleIds.map((id) => roleById(id)).filter(Boolean).slice(0, 8) as typeof ROLES;
  if (!roles.length) throw new Error('לא נבחרו סוכנים למשימה.');
  let results: HubResult[] = roles.map((r) => ({ roleId: r.id, role: r.name, status: 'waiting', text: '', attempt: 0 }));
  const emit = () => onStatus?.(results.map((r) => ({ ...r })));
  emit();

  const runOne = async (role: typeof ROLES[0], attempt: number): Promise<HubResult> => {
    results = results.map((r) => r.roleId === role.id ? { ...r, status: 'running', attempt } : r);
    emit();
    try {
      const res = await engineFor(role.id).generate({
        system: role.system, temperature: 0.4, maxOutputTokens: 4000,
        contents: [{ role: 'user', parts: [{ text: `משימה ממרכז המשימות:\n${task}\n\nהחזר תוצאה ממוקדת לתפקידך, עם מה הוכח ומה לא. אל תטען שביצעת פעולה חיצונית.` }] }],
      });
      const text = cleanProviderText(res.text || '') || '(תשובה ריקה)';
      const done: HubResult = { roleId: role.id, role: role.name, status: 'done', text, attempt };
      results = results.map((r) => r.roleId === role.id ? done : r);
      emit();
      return done;
    } catch (e: any) {
      const failed: HubResult = { roleId: role.id, role: role.name, status: 'failed', text: e?.hebrew || e?.message || 'נכשל', attempt };
      results = results.map((r) => r.roleId === role.id ? failed : r);
      emit();
      return failed;
    }
  };

  results = await Promise.all(roles.map((r) => runOne(r, 1)));
  const failed = results.filter((r) => r.status === 'failed');
  if (failed.length) {
    const retries = await Promise.all(failed.map((f) => runOne(roles.find((r) => r.id === f.roleId)!, 2)));
    const byId = new Map(results.map((r) => [r.roleId, r]));
    for (const r of retries) byId.set(r.roleId, r);
    results = roles.map((r) => byId.get(r.id)!);
    emit();
  }

  const manager = roleById('manager')!;
  const merged = await engineFor('manager').generate({
    system: manager.system, temperature: 0.25, maxOutputTokens: 4000,
    contents: [{ role: 'user', parts: [{ text: `המשימה: ${task}\n\nתוצאות הסוכנים:\n${results.map((r) => `### ${r.role}${r.status === 'failed' ? ' (נכשל)' : ''}\n${r.text}`).join('\n\n')}\n\nאחד לתוצאה אחת ברורה בעברית. ציין מה הוכח, מה לא, ומה ההחלטה הבאה של המשתמש. הפרד בין המלצה לבין פעולה שבוצעה.` }] }],
  });
  return { results, decision: cleanProviderText(merged.text || ''), allOk: results.every((r) => r.status === 'done') };
}
