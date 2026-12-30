import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { Card, P, Button, Row, Badge } from './kit';
import { C } from './theme';
import { checkOpenServices, type ServiceCheck } from '../ai/providers';
import { IMAGE_HOST } from '../core/images';
import { DEFAULT_CLOUD_URL } from '../core/cloud';

const WHY: Record<string, string> = { filter_page: 'חסום בסינון', unreachable: 'לא נפתח', timeout: 'לא ענה בזמן', ok: 'פתוח' };

/** Which services this network lets through, so she knows which free AI to connect and what to ask the filter to open. */
export function NetworkCheckCard() {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ internet: boolean; services: ServiceCheck[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => { setBusy(true); setErr(null); try { setRes(await checkOpenServices(DEFAULT_CLOUD_URL, IMAGE_HOST)); } catch { setErr('בדיקת הרשת נכשלה. בדקי חיבור לאינטרנט ונסי שוב.'); } finally { setBusy(false); } };
  const openAi = res?.services.filter((s) => s.kind === 'ai' && s.ok) ?? [];
  const closed = res?.services.filter((s) => !s.ok) ?? [];
  return (
    <Card title="אילו שירותים פתוחים ברשת שלי">
      <P dim>בודק בבת אחת את כל ספקי ה־AI החינמיים, את שירות התמונות ואת הענן, ומראה מה הסינון (למשל רימון) מאפשר. הבדיקה לא שולחת שום מידע שלך.</P>
      <Button title={res ? 'לבדוק שוב' : 'לבדוק עכשיו'} busy={busy} onPress={run} />
      {err ? <P style={{ color: C.danger }}>{err}</P> : null}
      {res && !res.internet ? <P style={{ color: C.danger }}>לא הגעתי לאף שירות. אם אתרים אחרים נפתחים, הסינון חוסם את כל השירותים האלה.</P> : null}
      {res ? <View style={{ gap: 6 }}>
        {res.services.map((s) => (
          <Row key={s.id} style={{ justifyContent: 'space-between' }}>
            <P style={{ flex: 1 }}>{s.name} <P dim>({s.host})</P></P>
            <Badge text={WHY[s.reason] ?? (s.ok ? 'פתוח' : 'סגור')} tone={s.ok ? 'good' : 'bad'} />
          </Row>
        ))}
        {openAi.length ? <P>
          פתוחים אצלך: {openAi.map((s) => s.name).join(', ')}. {openAi.some((s) => s.id === 'kilo' || s.id === 'pollinations') ? 'השירותים שבלי מפתח כבר מחוברים לבד, כגיבוי. ' : ''}לשאר צריך מפתח חינמי: לוחצים על השם, נרשמים, ומדביקים את המפתח במנהל המודלים.
        </P> : res.internet ? <P style={{ color: C.danger }}>אף ספק AI לא פתוח ברשת הזאת. צריך לבקש מספק הסינון לפתוח לפחות אחד מהם.</P> : null}
        {openAi.filter((s) => s.keyUrl).map((s) => <Button key={s.id} small kind="quiet" title={`להירשם ל־${s.name}`} onPress={() => Linking.openURL(s.keyUrl!).catch(() => setErr('לא הצלחתי לפתוח את הקישור בדפדפן.'))} />)}
        {closed.length ? <P dim>לבקש מספק הסינון לפתוח: {closed.map((s) => s.host).join(', ')}</P> : null}
      </View> : null}
    </Card>
  );
}
