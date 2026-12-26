import React, { useState } from 'react';
import { View } from 'react-native';
import { Card, P, Button, Row } from './kit';
import type { Approval } from '../db/types';
import { resolveApproval } from '../core/actions';
import { bulkApprovable } from '../core/bulkApproval';
import { initServices } from '../core/services';
import * as repo from '../db/repo';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** True once the action is no longer waiting: approved, run or failed. */
async function decided(id: number): Promise<boolean> { const a = await repo.getApproval(await initServices(), id); return !a || a.status !== 'pending'; }


/** "Approve all": one press shows exactly what will run, a second press approves them one after another. */
export function ApproveAll({ pending, resolve = resolveApproval, isDecided = decided }: { pending: Approval[]; resolve?: typeof resolveApproval; isDecided?: (id: number) => Promise<boolean> }) {
  const list = bulkApprovable(pending);
  const left = pending.length - list.length;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (list.length < 2 && !msg) return null;
  const run = async () => {
    setBusy(true); setMsg(null);
    // Each approval is recorded and its action run; the agent then goes on with that task in the background,
    // so the next approval does not wait for the whole task to finish.
    const failed: string[] = [];
    let done = 0;
    for (const a of list) {
      let settled = false;
      const work = resolve(a.id, true).catch((e: any) => { failed.push(`"${a.summary}": ${String(e?.message ?? e).slice(0, 100)}`); }).finally(() => { settled = true; });
      for (let i = 0; i < 100 && !settled; i++) { if (await isDecided(a.id)) break; await sleep(300); }
      void work;
      done++; setMsg(`מאשר: ${done} מתוך ${list.length}…`);
    }
    setMsg(`אושרו כל ${done} הפעולות, והסוכן ממשיך את המשימות שלהן ברקע.${failed.length ? ` ${failed.length} נכשלו, למשל ${failed[0]}.` : ''}${left ? ` ${left} פעולות עדיין מחכות לאישור נפרד.` : ''}`);
    setBusy(false); setOpen(false);
  };
  return (
    <Card title="לאשר הכול">
      {!open ? <>
        <P dim>{list.length} פעולות מחכות לאישור ואפשר לאשר אותן יחד.{left ? ` ${left} פעולות לא נכללות, כי הן שולחות, מפרסמות, פותחות אפליקציה אחרת, פועלות על מסך הטלפון או שאי אפשר לבטל אותן. כל אחת מהן מקבלת אישור נפרד.` : ''}</P>
        {list.length >= 2 ? <Button small title={`לאשר את כל ${list.length} הפעולות`} disabled={busy} onPress={() => setOpen(true)} /> : null}
      </> : <>
        <P>אלה הפעולות שיאושרו ויבוצעו, אחת אחרי השנייה:</P>
        {list.slice(0, 50).map((a) => <P key={a.id} dim>• {a.summary}</P>)}
        {list.length > 50 ? <P dim>ועוד {list.length - 50}.</P> : null}
        <Row>
          <View style={{ flex: 1 }}><Button small kind="primary" title="כן, לאשר ולבצע את כולן" busy={busy} onPress={run} /></View>
          <View style={{ flex: 1 }}><Button small kind="ghost" title="ביטול" disabled={busy} onPress={() => setOpen(false)} /></View>
        </Row>
      </>}
      {msg ? <P dim>{msg}</P> : null}
    </Card>
  );
}
