import type { Approval } from '../db/types';

/** The only actions "approve all" may approve together: they stay inside SUPER AGENT and can be changed afterwards
 *  (a reminder, an automation, copying text). Everything else keeps its own approval: anything that sends or publishes
 *  ("always ask"), anything that opens another app or acts on the phone screen, and anything that cannot be undone. */
export const BULK_SAFE = new Set(['schedule_reminder', 'add_automation', 'copy_to_clipboard']);

export function bulkApprovable(pending: Approval[]): Approval[] {
  return pending.filter((a) => a.status === 'pending' && (a.level ?? 2) < 3 && BULK_SAFE.has(a.tool));
}
