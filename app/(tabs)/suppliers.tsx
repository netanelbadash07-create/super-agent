import React, { useState } from 'react';
import { Linking, Pressable, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { Screen, H1, H2, P, Card, Button, Badge, Row, Field } from '../../src/ui/kit';
import { useData } from '../../src/ui/useData';
import { initServices } from '../../src/core/services';
import { emitChange } from '../../src/core/bus';
import { scanFavoriteSupplierPrices } from '../../src/core/supplierFavoriteScan';
import { exportSupplierHistoryFile } from '../../src/core/supplierExport';
import { listSupplierHistory, listSupplierFavorites, listSupplierPriceAlerts, setSupplierFavorite, markSupplierAlertRead } from '../../src/db/supplierHistory';

const dateLabel = (value: string) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString('he-IL');
};

export default function Suppliers() {
  const [product, setProduct] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('יחידות');
  const [china, setChina] = useState(false);
  const [error, setError] = useState('');
  const [scanBusy, setScanBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [operationMessage, setOperationMessage] = useState('');
  const [lastScan, reloadLastScan, lastScanError] = useData((db) => db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', ['supplier_favorites_scan_last']), [], 10000);
  const [scanStatus, reloadScanStatus, scanStatusError] = useData((db) => db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', ['supplier_favorites_scan_status']), [], 10000);
  const [history, reloadHistory, historyError] = useData((db) => listSupplierHistory(db, 50), [], 10000);
  const [favorites, reloadFavorites, favoritesError] = useData((db) => listSupplierFavorites(db), [], 10000);
  const [alerts, reloadAlerts, alertsError] = useData((db) => listSupplierPriceAlerts(db, 30), [], 10000);
  const dataError = historyError || favoritesError || alertsError || lastScanError || scanStatusError;
  const latestSearchId = history?.[0]?.search_id;
  const latestResults = latestSearchId ? (history ?? []).filter((item) => item.search_id === latestSearchId) : [];

  const refresh = () => { reloadHistory(); reloadFavorites(); reloadAlerts(); reloadLastScan(); reloadScanStatus(); };
  const scanNow = async () => {
    setScanBusy(true); setOperationMessage('');
    try {
      const result = await scanFavoriteSupplierPrices(await initServices());
      setOperationMessage(`הסריקה הסתיימה: ${result.checked} מועדפים נבדקו, ${result.verified} מחירים אומתו, ${result.alerts} שינויי מחיר זוהו, ${result.failed} מקורות לא אומתו.`);
      refresh();
    } catch { setOperationMessage('הסריקה נכשלה. בדוק את החיבור ונסה שוב.'); }
    finally { setScanBusy(false); }
  };
  const exportHistory = async () => {
    setExportBusy(true); setOperationMessage('');
    try { const result = await exportSupplierHistoryFile(); setOperationMessage(`נוצר קובץ ${result.name} עם ${result.count} רשומות.`); }
    catch { setOperationMessage('הייצוא נכשל. בדוק שיש מקום פנוי ושאפשר לשתף קבצים.'); }
    finally { setExportBusy(false); }
  };
  const search = () => {
    const name = product.trim();
    if (name.length < 2) { setError('צריך להזין שם מוצר ברור.'); return; }
    const qty = quantity.trim();
    if (qty && (!/^\d+(?:[.,]\d+)?$/.test(qty) || Number(qty.replace(',', '.')) <= 0)) {
      setError('הכמות חייבת להיות מספר חיובי.'); return;
    }
    setError('');
    const prompt = [
      'הפעל את כלי supplier_search עבור המוצר הבא. אל תסתפק בהסבר כללי.',
      'מוצר: ' + name,
      'כמות מבוקשת: ' + (qty || 'לא צוינה'),
      'יחידה: ' + (unit.trim() || 'לא צוינה'),
      'חיפוש מפעלים בסין: ' + (china ? 'כן, בנוסף לספקים בישראל' : 'לא'),
      'הצג לכל מקור רק מחיר שמופיע בפועל בדף המקור, כתובת URL ישירה, תאריך ושעת בדיקה, כמות ויחידה אם אומתו.',
      'השווה מחיר סופי בין ספקים רק כאשר מחיר המוצר, הכמות, המשלוח, המע״מ והעמלות אומתו וניתנים להשוואה באותו בסיס. אחרת הצג מחיר מוצר ידוע ואת יתר הרכיבים כ״לא ידוע״; אל תציג דירוג של הזול ביותר לפי מחיר חלקי.',
      'בחיפוש סין הצג MOQ רק אם הוא מופיע בדף המקור. אל תציג מספרי ספקים/מפעלים.',
      'אין לפנות לספק, לשלוח הודעה, לבצע הזמנה או תשלום. אין להמציא מידע. בסוף ציין במפורש מה אומת ומה לא.'
    ].join('\n');
    router.push({ pathname: '/chat', params: { prompt } });
  };

  const openSource = async (url: string) => {
    try { await Linking.openURL(url); }
    catch { setOperationMessage('לא ניתן לפתוח את דף המקור. בדוק את החיבור לאינטרנט ונסה שוב.'); }
  };
  const toggleFavorite = async (id: number, favorite: boolean) => {
    try { await setSupplierFavorite(await initServices(), id, !favorite); emitChange(); }
    catch { setOperationMessage('לא ניתן לעדכן את המועדפים כרגע. נסה שוב.'); }
  };
  const openAlert = async (id: number) => {
    try { await markSupplierAlertRead(await initServices(), id); emitChange(); }
    catch { setOperationMessage('לא ניתן לעדכן את ההתראה כרגע. נסה שוב.'); }
  };

  return (
    <Screen>
      <H1>ספקים והשוואת מחירים</H1>
      {dataError ? <Card title="בעיה בטעינת נתונים"><P>לא ניתן לטעון את נתוני הספקים כרגע. הנתונים לא נמחקו. נסה לרענן.</P><Button small title="נסה שוב" onPress={refresh} /></Card> : null}
      <P dim>חיפושים נשמרים במכשיר. מועדפים נשמרים לפי כתובת המקור, והתראת מחיר נוצרת רק כשמחיר חדש אומת בדף שנפתח בהצלחה.</P>
      <Card title="מה מחפשים?">
        <Field label="שם המוצר" value={product} onChangeText={setProduct} placeholder="לדוגמה: כוס שקופה 80 מ״ל" />
        <Field label="כמות רצויה (לא חובה)" value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" placeholder="לדוגמה: 100000" />
        <Field label="יחידת הכמות" value={unit} onChangeText={setUnit} placeholder="יחידות / קרטונים / ק״ג" />
        <Row><Button small kind={china ? 'primary' : 'quiet'} title={china ? '✓ כולל מפעלים בסין' : 'הוסף חיפוש מפעלים בסין'} onPress={() => setChina(!china)} /></Row>
        {error ? <P style={{ color: '#D94B4B' }}>{error}</P> : null}
        <Button title="חפש והשווה ספקים" onPress={search} />
      </Card>

      <Card title="השוואת הספקים האחרונה">
        {history === undefined && !historyError ? <P dim>טוען תוצאות השוואה…</P> : latestResults.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <Row style={{ alignItems: 'stretch' }}>
              {latestResults.map((item) => (
                <Pressable key={item.id} onPress={() => { void openSource(item.url); }} style={{ width: 260, padding: 12, marginEnd: 8, borderWidth: 1, borderColor: '#77777744', borderRadius: 12, gap: 5 }}>
                  <P>{item.source_title || 'מקור ספק'}</P>
                  <H2>{item.listed_price} {item.currency === 'לא ידוע' ? '' : item.currency}</H2>
                  <P>מחיר ליחידה: {item.unit_price}</P>
                  <P>כמות / יחידה: {item.quantity} {item.unit}</P>
                  <P>משלוח: {item.shipping}</P>
                  <P>מע״מ: {item.tax}</P>
                  <P>עמלות: {item.fees}</P>
                  <P>סה״כ סופי: {item.final_total}</P>
                  <P>MOQ: {item.moq}</P>
                  <P>זמן אספקה: {item.lead_time}</P>
                  <P dim>{item.verified ? 'מחיר נמצא בדף המקור' : 'המחיר לא אומת'} · {dateLabel(item.checked_at)}</P>
                  <P dim>פתיחת דף המקור</P>
                </Pressable>
              ))}
            </Row>
          </ScrollView>
        ) : <P dim>לא קיימת עדיין השוואה. בצע חיפוש כדי להציג ספקים זה לצד זה.</P>}
        <P dim>הסכום הסופי נשאר ״לא ידוע״ אלא אם דף המקור מציג אותו במפורש. אין חישוב לפי הנחות או נתונים חסרים.</P>
      </Card>

      <Card title="סריקה מתוזמנת וייצוא">
        <P dim>המערכת בודקת את כתובות הספקים המועדפים ישירות, ללא מנוע AI וללא פנייה לספק. {scanStatus?.value === 'registered' ? 'משימת הרקע נרשמה באנדרואיד; הבדיקה מתבצעת לכל היותר פעם ב־24 שעות, אך המערכת עשויה לדחות אותה כדי לחסוך בסוללה.' : scanStatus?.value === 'unsupported' ? 'סריקה אוטומטית אינה זמינה בפלטפורמה הזו; אפשר להפעיל סריקה ידנית.' : scanStatus?.value === 'unavailable' ? 'שירות הרקע אינו זמין כרגע במכשיר; אפשר להפעיל סריקה ידנית.' : scanStatus?.value === 'failed' ? 'רישום משימת הרקע נכשל; אפשר להפעיל סריקה ידנית.' : 'סטטוס משימת הרקע עדיין לא אומת. אפשר להפעיל סריקה ידנית.'}</P>
        <P dim>סריקה אחרונה: {lastScan?.value ? dateLabel(lastScan.value) : 'עדיין לא בוצעה'}</P>
        <Row>
          <Button small title="סרוק עכשיו" busy={scanBusy} onPress={() => { void scanNow(); }} />
          <Button small kind="quiet" title="ייצא היסטוריה ל־CSV" busy={exportBusy} onPress={() => { void exportHistory(); }} />
        </Row>
        {operationMessage ? <P>{operationMessage}</P> : null}
      </Card>

      <Card title="התראות שינוי מחיר">
        {alerts?.length ? alerts.map((a) => (
          <Pressable key={a.id} onPress={() => { void openAlert(a.id); void openSource(a.url); }} style={{ gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#77777733' }}>
            <Row><Badge text={a.read_at ? 'נקראה' : 'מחיר השתנה'} tone={a.read_at ? 'neutral' : 'warn'} /><P>{a.product}</P></Row>
            <P>מחיר קודם: {a.previous_price} → מחיר חדש: {a.current_price} ({a.currency})</P>
            <P dim>{dateLabel(a.detected_at)} · לחיצה לפתיחת המקור</P>
          </Pressable>
        )) : <P dim>אין התראות. התראה תיווצר רק אם בדיקה חדשה תאמת מחיר שונה באותו מקור ובאותו מטבע.</P>}
      </Card>

      <Card title="ספקים מועדפים">
        {favorites === undefined && !favoritesError ? <P dim>טוען מועדפים…</P> : favorites?.length ? favorites.map((item) => (
          <Row key={item.id} style={{ justifyContent: 'space-between' }}>
            <Pressable onPress={() => { void openSource(item.url); }} style={{ flex: 1, gap: 3 }}>
              <P>{item.source_title || item.product}</P>
              <P dim>{item.listed_price} · מחיר ליחידה: {item.unit_price}</P>
              <P dim>משלוח: {item.shipping} · מע״מ: {item.tax} · סה״כ: {item.final_total}</P>
              <P dim>נבדק: {dateLabel(item.checked_at)}</P>
            </Pressable>
            <Button small kind="quiet" title="הסר מועדף" onPress={() => toggleFavorite(item.id, true)} />
          </Row>
        )) : <P dim>עדיין לא נשמרו ספקים מועדפים. אפשר לסמן כוכב בהיסטוריה.</P>}
      </Card>

      <Card title="היסטוריית חיפושים ומקורות">
        {history === undefined && !historyError ? <P dim>טוען היסטוריה…</P> : history?.length ? history.map((item) => (
          <Row key={item.id} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <Pressable onPress={() => { void openSource(item.url); }} style={{ flex: 1, gap: 3 }}>
              <P>{item.product} · {item.source_title || 'מקור ספק'}</P>
              <P>{item.listed_price} {item.currency !== 'לא ידוע' ? item.currency : ''} · ליחידה: {item.unit_price}</P>
              <P dim>משלוח: {item.shipping} · מע״מ: {item.tax} · סה״כ: {item.final_total}</P>
              <P dim>{item.verified ? 'מחיר אומת בדף' : 'מחיר לא אומת'} · {dateLabel(item.checked_at)}</P>
            </Pressable>
            <Button small kind={item.favorite ? 'primary' : 'quiet'} title={item.favorite ? '★' : '☆'} onPress={() => toggleFavorite(item.id, !!item.favorite)} />
          </Row>
        )) : <P dim>עדיין אין היסטוריה. לאחר חיפוש ספקים, המקורות ותוצאות האימות יופיעו כאן.</P>}
      </Card>
      <H2>כללי אימות</H2>
      <Row><Badge text="מקור חובה" tone="good" /><P style={{ flex: 1 }}>מחיר נשמר כמאומת רק אם נמצא בטקסט של דף מקור שנפתח בהצלחה.</P></Row>
      <Row><Badge text="לא ידוע" tone="warn" /><P style={{ flex: 1 }}>משלוח, מע״מ, עמלות ומחיר סופי נשארים לא ידועים אם לא אומתו.</P></Row>
      <Row><Badge text="התראה" tone="info" /><P style={{ flex: 1 }}>מחיר חדש מושווה למחיר המאומת הקודם באותו URL ובאותו מטבע בלבד.</P></Row>
      <P dim>לא מתבצעת פנייה לספקים, הזמנה או רכישה. ההיסטוריה והמועדפים נשמרים במסד הנתונים המקומי של האפליקציה.</P>
      <Button kind="ghost" title="רענן נתונים" onPress={refresh} />
      <Button kind="ghost" title="פתח את הצ׳אט" onPress={() => router.push('/chat')} />
    </Screen>
  );
}
