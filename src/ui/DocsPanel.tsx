import React, { useState } from 'react';
import { View, Image } from 'react-native';
import { Card, P, Button, Field, Badge, Row, Chip, Empty, LoadState } from './kit';
import { C } from './theme';
import { useData } from './useData';
import * as repo from '../db/repo';
import { initServices, device } from '../core/services';
import { emitChange } from '../core/bus';
import { exportDocument, EXPORT_MIME, type ExportKind } from '../core/exportDoc';
import { confirmAsk } from './confirm';
import { pickFileForImport } from '../core/importDoc';
import { isImageDoc, imageMime } from '../lib/b64';
import { chartSvg, parseChart } from '../lib/chart';
import { SvgView } from './SvgView';

/** A chart from the file center, drawn from its numbers. */
function DocChart({ id }: { id: number }) {
  const [d] = useData((db) => repo.getDocument(db, id), [id]);
  const c = d ? parseChart(d.content) : null;
  if (!d) return null;
  return c ? <SvgView svg={chartSvg(c)} /> : <P dim>נתוני התרשים פגומים.</P>;
}

/** A picture from the file center, loaded only when its card is shown. */
function DocImage({ id }: { id: number }) {
  const [d] = useData((db) => repo.getDocument(db, id), [id]);
  if (!d) return null;
  return <Image source={{ uri: d.content }} style={{ width: '100%', aspectRatio: 1, borderRadius: 8, backgroundColor: C.surface }} resizeMode="contain" accessibilityLabel={d.title} />;
}

const KINDS: [ExportKind, string][] = [['pdf', 'PDF'], ['docx', 'Word'], ['xlsx', 'Excel'], ['pptx', 'PowerPoint']];

/** File library: search, open, versions with restore, real Office export, share and delete. */
export function DocsPanel() {
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [folder, setFolder] = useState<number | null | 'all'>('all');
  const [projects] = useData((db) => repo.listProjects(db));
  const [all, reload_docs, err_docs] = useData((db) => (q.trim() ? repo.searchDocuments(db, q.trim()) : repo.listDocuments(db)), [q]);
  const docs = all && folder !== 'all' ? all.filter((d) => d.project_id === folder) : all;
  const [open] = useData(async (db) => (openId ? { d: await repo.getDocument(db, openId), versions: await repo.listDocumentVersions(db, openId) } : null), [openId]);

  const exp = async (id: number, as: ExportKind) => {
    setBusy(`${id}${as}`); setMsg(null);
    try {
      const d = await repo.getDocument(await initServices(), id);
      if (!d) throw new Error('המסמך לא נמצא');
      const r = await exportDocument(device, d, as, async (id) => repo.getDocument(await initServices(), id));
      if (!r.verified) throw new Error(r.detail);
      const shared = await device.shareFile(r.uri, EXPORT_MIME[as]);
      setMsg({ ok: true, text: shared === 'shared' ? `הקובץ ${r.name} נוצר ונפתח חלון שיתוף.` : `הקובץ ${r.name} נשמר בטלפון.` });
    } catch (e: any) { setMsg({ ok: false, text: `הייצוא נכשל: ${e?.message ?? e}` }); }
    finally { setBusy(null); }
  };

  const shareImage = async (id: number) => {
    setBusy(`${id}share`); setMsg(null);
    try {
      const d = await repo.getDocument(await initServices(), id);
      if (!d) throw new Error('התמונה לא נמצאה');
      const mime = imageMime(d.content) || 'image/jpeg';
      const uri = await device.writeFile(`${d.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || 'image'}.${mime.split('/')[1] === 'jpeg' ? 'jpg' : mime.split('/')[1]}`, d.content.split(',')[1] ?? '', 'base64');
      if (!(await device.fileExists(uri))) throw new Error('הקובץ לא נשמר');
      const shared = await device.shareFile(uri, mime);
      setMsg({ ok: true, text: shared === 'shared' ? 'נפתח חלון שיתוף לתמונה.' : 'התמונה נשמרה בטלפון.' });
    } catch (e: any) { setMsg({ ok: false, text: `השיתוף נכשל: ${e?.message ?? e}` }); }
    finally { setBusy(null); }
  };

  const importFile = async () => {
    setBusy('import'); setMsg(null);
    try {
      const f = await pickFileForImport();
      if (!f) return;
      const db = await initServices();
      const doc = await repo.createDocument(db, f.title, f.format, f.content, folder === 'all' ? null : folder);
      await repo.logActivity(db, 'docs', `יובא קובץ למרכז הקבצים: ${f.title}`);
      setMsg({ ok: true, text: `"${doc.title}" נוסף למרכז הקבצים.` });
      emitChange();
    } catch (e: any) { setMsg({ ok: false, text: `הייבוא נכשל: ${e?.message ?? e}` }); }
    finally { setBusy(null); }
  };

  if (!docs) return <LoadState error={err_docs} onRetry={reload_docs} />;
  return <>
    <P dim>כל המסמכים, הצעות המחיר, הדוחות, המצגות והתמונות. כל שינוי נשמר כגרסה חדשה, ואפשר לחזור לגרסה קודמת.</P>
    <Button small kind="quiet" title="ייבוא קובץ מהטלפון (PDF, Word, Excel, טקסט, CSV, תמונה)" busy={busy === 'import'} onPress={importFile} />
    <Field label="חיפוש במסמכים" value={q} onChangeText={setQ} placeholder="מילה מהכותרת או מהתוכן" />
    {projects?.length ? <Row>
      <Chip text="כל התיקיות" active={folder === 'all'} onPress={() => setFolder('all')} />
      <Chip text="בלי פרויקט" active={folder === null} onPress={() => setFolder(null)} />
      {projects.map((p) => <Chip key={p.id} text={`📁 ${p.name}`} active={folder === p.id} onPress={() => setFolder(p.id)} />)}
    </Row> : null}
    {msg ? <P style={{ color: msg.ok ? C.success : C.danger }}>{msg.text}</P> : null}
    {docs.length === 0 ? <Empty text={q ? 'לא נמצאו מסמכים.' : 'אין מסמכים עדיין. אפשר לבקש מהסוכן בצ׳אט מסמך, הצעת מחיר, דוח או מצגת.'} /> : docs.map((d) => (
      <Card key={d.id} title={d.title} right={<Badge text={`${d.format.toUpperCase()} · v${d.version}`} />}>
        {isImageDoc(d.format) ? <>
          <DocImage id={d.id} />
          <Row><Button small kind="quiet" title="שיתוף או שמירה" busy={busy === `${d.id}share`} onPress={() => shareImage(d.id)} /></Row>
        </> : d.format === 'chart' ? <>
          <DocChart id={d.id} />
          <Row>{KINDS.map(([k, label]) => <Button key={k} small kind="quiet" title={label} busy={busy === `${d.id}${k}`} onPress={() => exp(d.id, k)} />)}</Row>
        </> : <>
          <P dim>{d.content.slice(0, 140)}</P>
          <Row>{KINDS.map(([k, label]) => <Button key={k} small kind="quiet" title={label} busy={busy === `${d.id}${k}`} onPress={() => exp(d.id, k)} />)}</Row>
        </>}
        <Row>
          <Button small kind="ghost" title={openId === d.id ? 'סגירה' : 'פתיחה וגרסאות'} onPress={() => setOpenId(openId === d.id ? null : d.id)} />
          <Button small kind="danger" title="מחיקה" onPress={async () => { if (await confirmAsk('מחיקת מסמך', `למחוק את "${d.title}" וכל הגרסאות שלו?`)) { await repo.deleteDocument(await initServices(), d.id); if (openId === d.id) setOpenId(null); emitChange(); } }} />
        </Row>
        {openId === d.id && open?.d ? <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
          {isImageDoc(open.d.format) || open.d.format === 'chart' ? null : <P selectable>{open.d.content.slice(0, 4000)}{open.d.content.length > 4000 ? '…' : ''}</P>}
          {projects?.length ? <Row><P dim>תיקייה:</P><Chip text="בלי פרויקט" active={open.d.project_id == null} onPress={async () => { await repo.setDocumentProject(await initServices(), d.id, null); emitChange(); }} />{projects.map((p) => <Chip key={p.id} text={p.name} active={open.d!.project_id === p.id} onPress={async () => { await repo.setDocumentProject(await initServices(), d.id, p.id); emitChange(); }} />)}</Row> : null}
          <P style={{ fontWeight: '700' }}>גרסאות ({open.versions.length})</P>
          {open.versions.map((v) => (
            <Row key={v.version} style={{ justifyContent: 'space-between' }}>
              <P dim style={{ flex: 1 }}>v{v.version} · {new Date(v.created_at).toLocaleString('he-IL')}{isImageDoc(open.d!.format) ? '' : ` · ${v.content.length} תווים`}</P>
              {v.version !== open.d!.version ? <Button small kind="quiet" title="שחזור" onPress={async () => { await repo.updateDocument(await initServices(), d.id, v.content); setMsg({ ok: true, text: `גרסה ${v.version} שוחזרה כגרסה חדשה.` }); emitChange(); }} /> : <Chip text="נוכחית" active onPress={() => {}} />}
            </Row>
          ))}
        </View> : null}
      </Card>
    ))}
  </>;
}
