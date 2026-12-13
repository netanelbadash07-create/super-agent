import React, { useState } from 'react';
import { View, AppState } from 'react-native';
import { Card, P, Button, Badge } from './kit';
import { device } from '../core/services';

/** Turning phone control on, and what Android does and doesn't allow. */
export function PhoneControlCard() {
  const c = device.control;
  const [on, setOn] = useState(() => !!c?.enabled());
  const [more, setMore] = useState(false);
  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setOn(!!c?.enabled()); });
    return () => sub.remove();
  }, [c]);
  const available = !!c?.available;
  return (
    <Card title="שליטה בטלפון" right={<Badge text={!available ? 'לא זמין כאן' : on ? 'פעיל' : 'כבוי'} tone={!available ? 'neutral' : on ? 'good' : 'warn'} />}>
      <P dim>כשזה פעיל, הסוכן יכול לקרוא את המסך, לפתוח אפליקציות, ללחוץ, להקליד ולגלול באפליקציות אחרות. כל לחיצה והקלדה מחכה קודם לאישור שלך.</P>
      {!available ? <P dim>זמין רק באפליקציית Android, מגרסה 1.6.0.</P> : on
        ? <P>פעיל. אפשר לבקש בצ׳אט למשל: "תפתח את WhatsApp ותכתוב לדנה שאני מאחרת".</P>
        : <View style={{ gap: 6 }}>
          <P>כדי להפעיל: לוחצים על הכפתור, בוחרים "SUPER AGENT: שליטה בטלפון" ומפעילים. Android יציג אזהרה, כי ההרשאה מאפשרת לראות את המסך.</P>
          <Button small title="להפעלה בהגדרות הנגישות" onPress={() => c?.openSettings()} />
        </View>}
      <Button small kind="quiet" title={more ? 'סגירה' : 'מה Android לא מאפשר?'} onPress={() => setMore(!more)} />
      {more ? <View style={{ gap: 4 }}>
        <P dim>• אין גישה כשהטלפון נעול, ואין עקיפה של מסך הנעילה או של סיסמה.</P>
        <P dim>• אפליקציות בנק, תשלום, קודים וסיסמאות: הסוכן לא לוחץ ולא מקליד בהן, כדי להגן עלייך.</P>
        <P dim>• שדות סיסמה לא נקראים ולא ממולאים.</P>
        <P dim>• אפליקציות שחוסמות צילום מסך עשויות להסתיר גם את התוכן מהסוכן.</P>
        <P dim>• שיחה או SMS לא יוצאים לבד: הסוכן מכין אותם, ואת לוחצת שליחה או חיוג.</P>
        <P dim>• התקנה או מחיקה של אפליקציות תמיד דורשת אישור שלך במסך של Android.</P>
        <P dim>• אפשר לכבות את זה בכל רגע בהגדרות הנגישות, או בכפתור "לעצור הכול".</P>
      </View> : null}
    </Card>
  );
}
