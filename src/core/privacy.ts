// Privacy and approval gates. Pure logic only: no storage, no network, no templates.
// Incognito data lives in memory for one session and is wiped on end; callers must
// check mayPersist/maySync before writing anything derived from the session.

export type ApprovalDecision = 'approved' | 'rejected' | 'cancelled' | 'change_requested';

export interface Approver { id: string; label: string }

/** Identity is required and explicit. There is no default approver. */
export function requireApprover(a: Approver | string | null | undefined): Approver {
  const id = typeof a === 'string' ? a.trim() : (a?.id ?? '').trim();
  const label = typeof a === 'string' ? a.trim() : (a?.label ?? '').trim();
  if (!id || !label) throw new Error('חסרה זהות מאשר: אי אפשר לאשר, לדחות או לבטל בלי לדעת מי החליט.');
  if (/^(system|agent|ai|auto)$/i.test(id)) throw new Error('הסוכן לא יכול לאשר את עצמו.');
  return { id, label };
}

export function decisionLabel(d: ApprovalDecision): string {
  return { approved: 'אושר', rejected: 'נדחה', cancelled: 'בוטל', change_requested: 'התבקש שינוי' }[d];
}

/** Cancellation is not rejection: cancelled means the work stopped, rejected means a person said no. */
export function classifyDecision(approve: boolean, changeRequest?: string): ApprovalDecision {
  if (approve) return 'approved';
  return (changeRequest ?? '').trim() ? 'change_requested' : 'rejected';
}

export interface CloudConsent { sync: boolean; decidedBy: Approver; at: string }
export function requireCloudConsent(c: CloudConsent | null | undefined): CloudConsent {
  if (!c?.sync) throw new Error('אין הסכמה לסנכרון לענן. שום דבר לא נשלח.');
  requireApprover(c.decidedBy);
  if (!c.at || Number.isNaN(Date.parse(c.at))) throw new Error('הסכמת הענן חסרת זמן החלטה תקין.');
  return c;
}
export const maySyncToCloud = (c: CloudConsent | null | undefined): boolean => {
  try { requireCloudConsent(c); return true; } catch { return false; }
};

export class IncognitoSession {
  private items: string[] = [];
  private open = true;
  add(text: string) { if (!this.open) throw new Error('המצב החסוי הסתיים.'); this.items.push(text); }
  list(): readonly string[] { return this.open ? [...this.items] : []; }
  get active() { return this.open; }
  /** Nothing from this session may be persisted, synced, logged, or learned from. */
  mayPersist() { return false; }
  maySync() { return false; }
  mayLog() { return false; }
  end(): { wiped: number } {
    const wiped = this.items.length;
    this.items = [];
    this.open = false;
    return { wiped };
  }
}

/** Tools that leave the phone or read sensitive data always need a person, even if marked safe. */
export const ALWAYS_ASK_TOOLS = new Set([
  'web_research', 'fetch_url', 'github_repos', 'github_issues', 'notion_search',
  'schedule_night_work', 'calendar_read', 'phone_usage_today', 'phone_list_apps',
]);
export const needsApprovalGate = (tool: { name: string; category: string; risk: string }): boolean =>
  tool.category === 'web' || ALWAYS_ASK_TOOLS.has(tool.name);
