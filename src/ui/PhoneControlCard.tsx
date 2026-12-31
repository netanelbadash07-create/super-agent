import React, { useState } from 'react';
import { View, AppState, Platform, PermissionsAndroid } from 'react-native';
import { Card, P, Button, Badge } from './kit';
import { device, initServices } from '../core/services';
import { ANDROID_LIMITS } from '../core/androidLimits';
import { lastBackgroundRun } from '../core/backgroundTick';
import { APK_PHONE_PERMISSIONS, APK_RUNTIME_PERMISSIONS } from '../core/phoneControlGuard';

/** Turning phone control on, and what Android does and doesn't allow. */
export function PhoneControlCard() {
  const c = device.control;
  const [on, setOn] = useState(() => !!c?.enabled());
  const [more, setMore] = useState(false);
  const [usage, setUsage] = useState(() => !!c?.usageAllowed());
  const [notif, setNotif] = useState(() => !!c?.notificationsAllowed());
  const [bg, setBg] = useState<{ at: string; done: string[] } | null>(null);
  React.useEffect(() => {
    const refresh = () => { setOn(!!c?.enabled()); setUsage(!!c?.usageAllowed()); setNotif(!!c?.notificationsAllowed()); initServices().then(lastBackgroundRun).then(setBg).catch(() => {}); };
    refresh();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => sub.remove();
  }, [c]);
  const available = !!c?.available;
  const [granted, setGranted] = useState('');
  const grantAll = async () => {
    try {
      // Android skips names this version doesn't know; each one is still her own choice in the system dialog.
      const r: Record<string, string> = await PermissionsAndroid.requestMultiple(APK_RUNTIME_PERMISSIONS as any);
      const ok = Object.values(r).filter((v) => v === 'granted').length;
      setGranted(`אושרו ${ok} מתוך ${APK_RUNTIME_PERMISSIONS.length} הרשאות. מה שלא אושר אפשר לאשר בהגדרות Android › אפליקציות › SUPER AGENT.`);
    } catch (e: any) { setGranted(`לא הצלחתי לבקש הרשאות: ${e?.message ?? e}`); }
  };
  return (
    <Card title="שליטה בטלפון" right={<Badge text={!available ? 'לא זמין כאן' : on ? 'פעיל' : 'כבוי'} tone={!available ? 'neutral' : on ? 'good' : 'warn'} />}>
      <P dim>כשזה פעיל, הסוכן יכול לקרוא את המסך, לפתוח אפליקציות, ללחוץ, להקליד ולגלול באפליקציות אחרות. כל פעולה רגישה (שליחה, חיוג, מחיקה, תשלום, הגדרות, לחיצה והקלדה) עוצרת לאישור שלך.</P>
      <P dim>הרשאות APK במעקב: {APK_PHONE_PERMISSIONS.length} (שליטת מסך: {on ? 'מאושרת' : 'חסרה'} · שימוש באפליקציות: {usage ? 'מאושרת' : 'חסרה'} · התראות: {notif ? 'מאושרות' : 'חסרות'}).</P>
      {available ? <View style={{ gap: 4 }}>
        <Button small title="לאשר את כל ההרשאות" onPress={grantAll} />
        {granted ? <P dim>{granted}</P> : null}
      </View> : null}
      {!available ? <P dim>{Platform.OS === 'web' ? 'באתר אין שליטה בטלפון: דפדפן לא מרשה לאתר לגעת באפליקציות אחרות. זה עובד רק באפליקציה שמותקנת בטלפון.' : 'רכיב השליטה לא נמצא באפליקציה המותקנת. צריך להתקין את הגרסה האחרונה מהקישור, מעל הקיימת.'}</P> : on
        ? <P>פעיל. אפשר לבקש בצ׳אט למשל: "תפתח את WhatsApp ותכתוב לדנה שאני מאחרת".</P>
        : <View style={{ gap: 6 }}>
          <P>כדי להפעיל: לוחצים על הכפתור, בוחרים "SUPER AGENT: שליטה בטלפון" ומפעילים. Android יציג אזהרה, כי ההרשאה מאפשרת לראות את המסך.</P>
          <Button small title="להפעלה בהגדרות הנגישות" onPress={() => c?.openSettings()} />
        </View>}
      {available ? <View style={{ gap: 6, marginTop: 6 }}>
        <P>זמן מסך: {usage ? 'יש גישה' : 'אין גישה'}</P>
        {!usage ? <Button small kind="ghost" title="גישה לזמן מסך" onPress={() => c?.openUsageSettings()} /> : null}
        <P>סיכום התראות: {notif ? 'יש גישה' : 'אין גישה'}</P>
        {!notif ? <Button small kind="ghost" title="גישה להתראות" onPress={() => c?.openNotificationSettings()} /> : null}
        <P dim>{bg ? `סבב הרקע האחרון: ${new Date(bg.at).toLocaleString('he-IL')}${bg.done.length ? ' · ' + bg.done.join(', ') : ''}` : 'סבב הרקע עוד לא רץ. הוא רץ בערך כל 15 דקות אחרי הפתיחה הראשונה.'}</P>
      </View> : null}
      <Button small kind="quiet" title={more ? 'סגירה' : 'מה Android לא מאפשר, ומה עושים במקום'} onPress={() => setMore(!more)} />
      {more ? <View style={{ gap: 8 }}>
        {ANDROID_LIMITS.map((l, i) => <View key={i} style={{ gap: 2 }}>
          <P>• {l.limit}</P>
          <P dim>במקום: {l.how}</P>
        </View>)}
        <P dim>• אפשר לכבות כל אחת מההרשאות בכל רגע בהגדרות של Android, או הכול בבת אחת בכפתור "לעצור הכול".</P>
      </View> : null}
    </Card>
  );
}
