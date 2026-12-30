import React, { useState } from 'react';
import { router } from 'expo-router';
import { Screen, H1, H2, P, Card, Button, Badge, Row, Field } from '../../src/ui/kit';

export default function Suppliers() {
  const [product, setProduct] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('יחידות');
  const [china, setChina] = useState(false);
  const [error, setError] = useState('');

  const search = () => {
    const name = product.trim();
    if (name.length < 2) { setError('צריך להזין שם מוצר ברור.'); return; }
    const qty = quantity.trim();
    if (qty && (!/^\\d+(?:[.,]\\d+)?$/.test(qty) || Number(qty.replace(',', '.')) <= 0)) {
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
      'השווה מחיר סופי בין ספקים רק כאשר מחיר המוצר, הכמות, המשלוח, המע"מ והעמלות אומתו וניתנים להשוואה באותו בסיס. אחרת הצג מחיר מוצר ידוע ואת יתר הרכיבים כ"לא ידוע"; אל תציג דירוג של הזול ביותר לפי מחיר חלקי.',
      'בחיפוש סין הצג MOQ רק אם הוא מופיע בדף המקור. אל תציג מספרי ספקים/מפעלים.',
      'אין לפנות לספק, לשלוח הודעה, לבצע הזמנה או תשלום. אין להמציא מידע. בסוף ציין במפורש מה אומת ומה לא.'
    ].join('\\n');
    router.push({ pathname: '/chat', params: { prompt } });
  };

  return (
    <Screen>
      <H1>ספקים והשוואת מחירים</H1>
      <P dim>חיפוש מבוסס דפי מקור. מחיר שלא נמצא בדף שנפתח לא יוצג כמחיר מאומת.</P>
      <Card title="מה מחפשים?">
        <Field label="שם המוצר" value={product} onChangeText={setProduct} placeholder="לדוגמה: כוס שקופה 80 מ״ל" />
        <Field label="כמות רצויה (לא חובה)" value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" placeholder="לדוגמה: 100000" />
        <Field label="יחידת הכמות" value={unit} onChangeText={setUnit} placeholder="יחידות / קרטונים / ק״ג" />
        <Row>
          <Button small kind={china ? 'primary' : 'quiet'} title={china ? '✓ כולל מפעלים בסין' : 'הוסף חיפוש מפעלים בסין'} onPress={() => setChina(!china)} />
        </Row>
        {error ? <P style={{ color: '#D94B4B' }}>{error}</P> : null}
        <Button title="חפש והשווה ספקים" onPress={search} />
      </Card>
      <Card title="כללי אימות">
        <Row><Badge text="מקור חובה" tone="good" /><P style={{ flex: 1 }}>מחיר מוצג רק אם נמצא בטקסט של דף מקור שנפתח בהצלחה.</P></Row>
        <Row><Badge text="לא ידוע" tone="warn" /><P style={{ flex: 1 }}>משלוח, מע״מ, עמלות, מלאי ומחיר סופי נשארים לא ידועים אם לא אומתו.</P></Row>
        <Row><Badge text="MOQ" tone="info" /><P style={{ flex: 1 }}>במפעלים בסין כמות מינימום תוצג רק אם הופיעה במקור.</P></Row>
        <P dim>לא מתבצעת פנייה לספקים, הזמנה או רכישה. ההשוואה לא תכריז על ספק זול יותר כאשר העלות הכוללת אינה ידועה.</P>
      </Card>
      <H2>תוצאות</H2>
      <P dim>התוצאות והראיות יופיעו בשיחה עם הסוכן, כולל קישורים לדפי המקור והפרדה בין נתונים מאומתים לנתונים חסרים.</P>
      <Button kind="ghost" title="פתח את הצ׳אט" onPress={() => router.push('/chat')} />
    </Screen>
  );
}
