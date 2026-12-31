export type AndroidPermissionId =
  | 'ACCESSIBILITY'
  | 'USAGE_STATS'
  | 'NOTIFICATIONS'
  | 'MICROPHONE'
  | 'CAMERA'
  | 'CALENDAR'
  | 'CONTACTS'
  | 'STORAGE'
  | 'OVERLAY'
  | 'SMS'
  | 'CALL_PHONE';

export interface AndroidPermissionItem {
  id: AndroidPermissionId;
  labelHe: string;
  purposeHe: string;
  requiredForApk: boolean;
  sensitive: boolean;
}

export const APK_PHONE_PERMISSIONS: AndroidPermissionItem[] = [
  { id: 'ACCESSIBILITY', labelHe: 'שליטת מסך (נגישות)', purposeHe: 'קריאת מסך, פתיחת אפליקציות, לחיצות והקלדה באפליקציות אחרות', requiredForApk: true, sensitive: true },
  { id: 'USAGE_STATS', labelHe: 'גישה לשימוש באפליקציות', purposeHe: 'זיהוי האפליקציה הפעילה ומניעת פעולה במסך לא צפוי', requiredForApk: true, sensitive: false },
  { id: 'NOTIFICATIONS', labelHe: 'קריאת התראות', purposeHe: 'הצגת התראות רלוונטיות ותגובה באישורך', requiredForApk: true, sensitive: true },
  { id: 'MICROPHONE', labelHe: 'מיקרופון', purposeHe: 'פקודות קוליות והקלטה בצ׳אט', requiredForApk: true, sensitive: false },
  { id: 'CAMERA', labelHe: 'מצלמה', purposeHe: 'צילום וצירוף תמונות למשימות', requiredForApk: false, sensitive: false },
  { id: 'CALENDAR', labelHe: 'יומן', purposeHe: 'קריאה ויצירת פגישות ותזכורות', requiredForApk: false, sensitive: true },
  { id: 'CONTACTS', labelHe: 'אנשי קשר', purposeHe: 'זיהוי נמענים לפני הודעה או שיחה', requiredForApk: false, sensitive: true },
  { id: 'STORAGE', labelHe: 'קבצים ומדיה', purposeHe: 'שמירה וצירוף קבצים ותוצרי בנייה', requiredForApk: true, sensitive: false },
  { id: 'OVERLAY', labelHe: 'הצגה מעל אפליקציות', purposeHe: 'כפתור עצירה וסטטוס חי בזמן פעולה', requiredForApk: false, sensitive: true },
  { id: 'SMS', labelHe: 'הודעות SMS', purposeHe: 'שליחת הודעת טקסט — תמיד עוצר לאישורך', requiredForApk: false, sensitive: true },
  { id: 'CALL_PHONE', labelHe: 'שיחות טלפון', purposeHe: 'חיוג למספר — תמיד עוצר לאישורך', requiredForApk: false, sensitive: true },
];

export type PhoneActionKind =
  | 'open_app'
  | 'read_screen'
  | 'scroll'
  | 'tap'
  | 'type_text'
  | 'type_password'
  | 'send_message'
  | 'place_call'
  | 'delete_file'
  | 'payment'
  | 'change_settings'
  | 'install_app'
  | 'submit_form'
  | 'share_external';

const ALWAYS_CONFIRM: ReadonlySet<PhoneActionKind> = new Set<PhoneActionKind>([
  'tap',
  'type_text',
  'type_password',
  'send_message',
  'place_call',
  'delete_file',
  'payment',
  'change_settings',
  'install_app',
  'submit_form',
  'share_external',
]);

export function classifyPhoneAction(kind: PhoneActionKind, detail = ''): {
  sensitive: boolean;
  requiresApproval: boolean;
  warningHe: string;
} {
  const looksSecret = /password|סיסמ|otp|קוד.?אימות|כרטיס|cvv|אשראי/i.test(detail);
  const sensitive = ALWAYS_CONFIRM.has(kind) || looksSecret;
  if (looksSecret || kind === 'type_password') {
    return {
      sensitive: true,
      requiresApproval: true,
      warningHe: 'פעולה על שדה רגיש (סיסמה/קוד/תשלום) — נעצר לאישור ידני שלך בלבד.',
    };
  }
  if (sensitive) {
    return {
      sensitive: true,
      requiresApproval: true,
      warningHe: 'פעולה רגישה בטלפון — הסוכן עוצר ומחכה לאישורך לפני ביצוע.',
    };
  }
  return {
    sensitive: false,
    requiresApproval: false,
    warningHe: 'פעולת צפייה/ניווט בטוחה.',
  };
}
