import type { Approval } from '../db/types';
import { TOOL_MAP } from '../agent/tools';

/** The seven things the plan says every approval must show (section 28). */
export interface ApprovalFacts { what: string; why: string; result: string; reversible: string; cost: string; data: string; ifDeclined: string }

const PREPARED_ONLY = new Set(['compose_email', 'whatsapp_prepare', 'calendar_add_event', 'share_text', 'open_on_phone']);
const WEB_TARGET: Record<string, string> = { github_create_issue: 'GitHub', notion_create_page: 'Notion' };

export function approvalFacts(a: Approval, goal?: string | null): ApprovalFacts {
  const tool = TOOL_MAP[a.tool];
  const label = tool?.label ?? a.tool;
  let args: any = {};
  try { args = JSON.parse(a.args || '{}'); } catch { /* keep empty */ }
  const reversible = a.level >= 3 ? 'לא. אחרי הביצוע אי אפשר לבטל.'
    : PREPARED_ONLY.has(a.tool) ? 'כן. נפתח רק טיוטה או מסך, ושום דבר לא נשלח עד שאת לוחצת בעצמך.'
      : tool?.category === 'web' ? 'חלקית. אפשר למחוק אחר כך באתר עצמו, אבל מי שראה כבר ראה.'
        : 'כן. אפשר לשנות או למחוק אחר כך באפליקציה.';
  const data = tool?.category === 'web' ? `התוכן של הבקשה יישלח ל־${WEB_TARGET[a.tool] ?? 'שירות חיצוני'} דרך החשבון שחיברת.`
    : tool?.category === 'phone' ? (PREPARED_ONLY.has(a.tool) ? 'הטקסט עובר לאפליקציה בטלפון, ויוצא ממנה רק אם תשלחי.' : 'נשאר בטלפון.')
      : 'שום מידע לא יוצא מהטלפון.';
  return {
    what: `${label}: ${a.summary}`,
    why: goal ? `כדי לבצע את מה שביקשת: "${goal.slice(0, 160)}"` : 'הסוכן הציע את הפעולה כחלק מהעבודה.',
    result: a.impact || (tool?.impact ? tool.impact(args) : 'הפעולה תבוצע והתוצאה תיבדק ותירשם ביומן.'),
    reversible,
    cost: 'חינם (0 ₪). הפעולה עצמה לא עולה כסף.',
    data,
    ifDeclined: 'הפעולה לא תבוצע. הסוכן ימשיך בלעדיה ויכתוב לך מה לא נעשה.',
  };
}
