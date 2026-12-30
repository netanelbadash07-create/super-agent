import type { Db } from '../db/types';
import * as repo from '../db/repo';
import { SYNCED_TABLES } from '../db/schema';
import { HEALTH_LABEL, loadConnectorHealth } from './connectorHealth';

export interface CheckItem { name: string; ok: boolean | null; detail: string }

/** A health check of everything the app relies on. ok=null means "not set up", not a failure. */
export async function systemCheck(db: Db, opts: { hasAiKey: boolean; pingAi?: () => Promise<string>; cloud?: () => Promise<string | null>; notifications?: () => Promise<boolean>; phone?: () => { present: boolean; enabled: boolean } }): Promise<CheckItem[]> {
  const out: CheckItem[] = [];
  try {
    const ver = await db.get<{ v: number }>('SELECT v FROM schema_version');
    const integrity = await db.get<{ integrity_check: string }>('PRAGMA integrity_check');
    let rows = 0;
    for (const t of SYNCED_TABLES) rows += (await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`))?.n ?? 0;
    out.push({ name: 'מסד הנתונים בטלפון', ok: integrity?.integrity_check === 'ok', detail: `גרסת מבנה ${ver?.v}, ${rows} רשומות, בדיקת שלמות: ${integrity?.integrity_check}` });
  } catch (e: any) { out.push({ name: 'מסד הנתונים בטלפון', ok: false, detail: String(e?.message ?? e) }); }

  if (!opts.hasAiKey) out.push({ name: 'מנוע ה־AI', ok: null, detail: 'אין מודל מחובר. מחברים בהגדרות › מנהל מודלים.' });
  else if (opts.pingAi) { try { out.push({ name: 'מנוע ה־AI', ok: true, detail: await opts.pingAi() }); } catch (e: any) { out.push({ name: 'מנוע ה־AI', ok: false, detail: [e?.full ?? e?.hebrew ?? String(e?.message ?? e), e?.network].filter(Boolean).join(' ') }); } }

  const stats = await repo.aiStatsToday(db);
  out.push({ name: 'בקשות AI היום', ok: stats.total === 0 ? null : stats.ok / stats.total >= 0.8, detail: `${stats.total} בקשות, ${stats.ok} הצליחו` });

  if (opts.cloud) { try { const c = await opts.cloud(); out.push({ name: 'ענן Supabase', ok: c === null ? null : true, detail: c ?? 'הענן לא מחובר. אפשר לחבר בלחיצה אחת למטה.' }); } catch (e: any) { out.push({ name: 'ענן Supabase', ok: false, detail: e?.hebrew ?? String(e?.message ?? e) }); } }

  const health = await loadConnectorHealth(db);
  for (const c of await repo.listConnections(db)) {
    const usage = await repo.connectorUsageSummary(db, c.service);
    const st = repo.connectorDisplayStatus(c.status, usage.count);
    const h = health.entries.find((e) => e.id === c.service);
    const isBlocked = h?.status === 'blocked' || c.status === 'error';
    const detail = isBlocked
      ? `${HEALTH_LABEL.blocked}: ${h?.reason || c.last_error || 'שגיאה בחיבור'}`
      : c.status === 'connected'
        ? (usage.count === 0 ? `מוכן, טרם שימש (${c.account})` : `${st.label} (${c.account})${usage.lastAction ? ` · לאחרונה: ${usage.lastAction}` : ''}`)
        : (h ? `${HEALTH_LABEL[h.status]}: ${h.reason}` : (c.last_error ?? 'ממתין לחיבור'));
    out.push({ name: `חיבור ${c.service}`, ok: isBlocked ? false : c.status === 'connected' ? true : null, detail });
  }
  for (const h of health.entries) {
    if (out.some((i) => i.name === `חיבור ${h.id}`)) continue;
    out.push({ name: `בדיקת מחבר ${h.name}`, ok: h.status === 'blocked' ? false : h.status === 'working' ? true : null, detail: `${HEALTH_LABEL[h.status]}: ${h.reason}` });
  }

  const stuckJobs = await db.all<{ id: number }>("SELECT id FROM jobs WHERE status = 'failed' AND updated_at > ?", [new Date(Date.now() - 86400000).toISOString()]);
  out.push({ name: 'עבודות ברקע', ok: stuckJobs.length === 0, detail: stuckJobs.length ? `${stuckJobs.length} נכשלו ב־24 השעות האחרונות` : 'אין כשלים ב־24 השעות האחרונות' });
  const pending = await repo.listApprovals(db, 'pending');
  out.push({ name: 'אישורים ממתינים', ok: pending.length === 0 ? true : null, detail: pending.length ? `${pending.length} פעולות מחכות לך` : 'אין' });
  if (opts.notifications) { try { const n = await opts.notifications(); out.push({ name: 'התראות', ok: n, detail: n ? 'מותרות' : 'לא מאושרות בהגדרות הטלפון' }); } catch { out.push({ name: 'התראות', ok: null, detail: 'לא נבדק' }); } }
  if (opts.phone) {
    try {
      const p = opts.phone();
      out.push(!p.present
        ? { name: 'שליטה בטלפון', ok: false, detail: 'הרכיב של שליטה בטלפון לא נמצא בגרסה המותקנת. צריך להתקין את הגרסה האחרונה מהקישור, מעל הקיימת, בלי למחוק.' }
        : p.enabled ? { name: 'שליטה בטלפון', ok: true, detail: 'מופעלת' }
          : { name: 'שליטה בטלפון', ok: null, detail: 'הרכיב קיים, והשירות כבוי. מפעילים בהגדרות › שליטה בטלפון › "להפעלה בהגדרות הנגישות".' });
    } catch (e: any) { out.push({ name: 'שליטה בטלפון', ok: false, detail: String(e?.message ?? e) }); }
  }
  return out;
}

export function checkSummary(items: CheckItem[]): string {
  const bad = items.filter((i) => i.ok === false).length;
  const unset = items.filter((i) => i.ok === null).length;
  return bad ? `${bad} בעיות נמצאו` : unset ? `הכול תקין; ${unset} דברים עוד לא הוגדרו` : 'הכול תקין';
}
