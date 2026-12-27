import React, { useState } from 'react';
import { View } from 'react-native';
import { Card, P, Button, Badge } from './kit';
import { C } from './theme';
import { useData } from './useData';
import { confirmAsk } from './confirm';
import { initServices, jobs, device } from '../core/services';
import { getCloud } from '../core/cloud';
import { emitChange } from '../core/bus';
import { stopEverything, resumeEverything, pausedSince } from '../core/stop';

/** Section 29: stop all work with one press, and resume. */
/** `active`: how many tasks and jobs run right now. With none, the card stays small and the button is not red. */
export function StopCard({ active }: { active?: number } = {}) {
  const [paused, reload] = useData((db) => pausedSince(db), [], 5000);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const stop = async () => {
    if (!(await confirmAsk('לעצור את כל העבודה?', 'כל משימות הסוכן שרצות יבוטלו, עבודות הרקע ועבודות הלילה שבתור יבוטלו, השליטה בטלפון תכובה, והאוטומציות יושהו עד שתלחצי "להמשיך". שום דבר לא נמחק.'))) return;
    setBusy(true); setMsg(null);
    try {
      const db = await initServices();
      const r = await stopEverything(db, (id) => jobs().cancel(id), await getCloud().catch(() => null), () => !!device.control?.disable());
      setMsg(`נעצרו ${r.runs} משימות סוכן, ${r.jobs} עבודות רקע ו־${r.cloudJobs} עבודות לילה.${r.phoneControlOff ? ' השליטה בטלפון כובתה.' : ''}${r.cloudError ? ` לא הצלחתי להגיע לענן: ${r.cloudError}` : ''}`);
    } catch (e: any) { setMsg(String(e?.message ?? e)); } finally { setBusy(false); reload(); emitChange(); }
  };
  const resume = async () => { setBusy(true); try { await resumeEverything(await initServices()); setMsg('העבודה חודשה.'); } finally { setBusy(false); reload(); emitChange(); } };
  return (
    <Card title="עצירת עבודה" right={paused ? <Badge text="הכול מושהה" tone="warn" /> : undefined}>
      {paused ? <View style={{ gap: 8 }}>
        <P>הכול מושהה מאז {new Date(paused).toLocaleString('he-IL')}. אוטומציות לא ירוצו עד שתמשיכי. אפשר עדיין לתת לסוכן משימה חדשה בצ׳אט.</P>
        <Button small title="להמשיך את העבודה" busy={busy} onPress={resume} />
      </View> : <View style={{ gap: 8 }}>
        {active === 0 ? <P dim>שום דבר לא רץ עכשיו. הכפתור עוצר גם אוטומציות ועבודת לילה שבתור.</P>
          : <P dim>כפתור אחד שעוצר את כל מה שרץ: משימות סוכן, עבודות רקע, עבודת לילה ואוטומציות.</P>}
        <Button small kind={active === 0 ? 'ghost' : 'danger'} title="לעצור הכול" busy={busy} onPress={stop} />
      </View>}
      {msg ? <P style={{ color: C.muted }}>{msg}</P> : null}
    </Card>
  );
}
