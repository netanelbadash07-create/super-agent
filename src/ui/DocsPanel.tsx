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
import { isImageDoc, imageMime, isVideoDataUrl, videoMime } from '../lib/b64';
import { chartSvg, parseChart } from '../lib/chart';
import { SvgView } from './SvgView';
import { VideoPlayer } from './VideoPlayer';
import { parseStoryboard, videoPlayerHtml, nativeVideoPlayerHtml, addScenePictures, addSceneVoices, planVideo, totalSeconds, type Storyboard } from '../core/video';
import { narrate, hasVoice } from '../core/speech';
import { generateImage } from '../core/images';
import { isBrowserApp } from '../ai/providers';
import { engine as aiEngine, loadSettings } from '../core/services';

/** True when a fast picture service has a key (NVIDIA or Cloudflare), so pictures can come one after another. */
async function fastImages(): Promise<boolean> {
  try { return (await loadSettings()).providers.some((p) => (p.id === 'nvidia' || (p.id === 'cloudflare' && !isBrowserApp())) && !!p.key); } catch { return false; }
}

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

/** A spoken line for every scene, saved in the file center, when a Pollinations key is saved. */
async function voiceScenes(sb: Storyboard, folder: number | null, onProgress?: (k: number, t: number) => void, isCancelled?: () => boolean) {
  const db = await initServices();
  return addSceneVoices(sb, async (text) => {
    const a = await narrate(text);
    return (await repo.createDocument(db, `${sb.title}: קול`, 'audio', a.dataUrl, folder)).id;
  }, { onProgress, isCancelled });
}

/** A short video from the file center: plays from its storyboard, gets a picture per scene, saves as a video file. */
function DocVideo({ id }: { id: number }) {
  const [d] = useData(async (db) => {
    const doc = await repo.getDocument(db, id);
    const sb = doc ? parseStoryboard(doc.content) : null;
    const images: Record<number, string> = {};
    if (sb) for (const s of sb.scenes) if (s.imageId != null && !images[s.imageId]) { const im = await repo.getDocument(db, s.imageId); if (im && isImageDoc(im.format)) images[s.imageId] = im.content; }
    const audios: Record<number, string> = {};
    if (sb) for (const s of sb.scenes) if (s.audioId != null && !audios[s.audioId]) { const au = await repo.getDocument(db, s.audioId); if (au && au.format === 'audio') audios[s.audioId] = au.content; }
    return { doc, sb, images, audios, voice: await hasVoice() };
  }, [id]);
  const [rec, setRec] = useState(0);
  const [replay, setReplay] = useState(0);
  const [state, setState] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const stop = React.useRef(false);
  React.useEffect(() => () => { stop.current = true; }, []);
  if (!d?.doc) return null;
  if (isVideoDataUrl(d.doc.content)) {
    const mime = videoMime(d.doc.content) || 'video/mp4';
    const ext = mime.includes('webm') ? 'webm' : 'mp4';
    const kb = Math.round((d.doc.content.length * 0.75) / 1024);
    const downloadLive = async () => {
      setBusy(true); setState(null);
      try {
        const b64 = d.doc!.content.split(',')[1] || '';
        const fname = `${d.doc!.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || 'video'}.${ext}`;
        const uri = await device.writeFile(fname, b64, 'base64');
        if (!(await device.fileExists(uri))) throw new Error('הקובץ לא נשמר');
        const shared = await device.shareFile(uri, mime);
        setState(shared === 'shared' ? 'קובץ הווידאו מוכן ונפתח חלון שיתוף/הורדה.' : 'קובץ הווידאו נשמר בטלפון.');
      } catch (e: any) { setState(`ההורדה נכשלה: ${e?.message ?? e}`); } finally { setBusy(false); }
    };
    return <View style={{ gap: 8 }}>
      <VideoPlayer key={replay} html={nativeVideoPlayerHtml(d.doc.content, d.doc.title)} recordToken={0} aspectRatio={16 / 10} onError={(m) => setState(m)} />
      <P dim>וידאו AI חי · {ext.toUpperCase()} · {kb} KB</P>
      <Row style={{ flexWrap: 'wrap' }}>
        <Button small kind="quiet" title="לנגן שוב" onPress={() => setReplay(replay + 1)} />
        <Button small kind="quiet" title={`הורדה / שיתוף (${ext.toUpperCase()})`} busy={busy} disabled={busy} onPress={downloadLive} />
      </Row>
      {state ? <P dim>{state}</P> : null}
    </View>;
  }
  if (!d.sb) return <P dim>תסריט הסרטון פגום.</P>;
  const sb = d.sb;
  const missing = sb.scenes.filter((s) => s.imageId == null).length;
  const voiced = sb.scenes.filter((s) => s.audioId != null && d.audios[s.audioId]).length;
  const silent = sb.scenes.filter((s) => s.text && s.audioId == null).length;
  const voices = async () => {
    setBusy(true); stop.current = false;
    try {
      const r = await voiceScenes(sb, d.doc?.project_id ?? null, (n, t) => setState(`מקליט קול לסצנות: ${n} מתוך ${t}.`), () => stop.current);
      const db = await initServices();
      await repo.updateDocument(db, id, JSON.stringify(r.storyboard));
      setState(r.added ? `נוסף קול ל־${r.added} סצנות.${r.failed.length ? ` ${r.failed[0]}` : ''}` : `לא נוסף קול. ${r.failed[0] ?? ''}`);
      emitChange();
    } catch (e: any) { setState(`לא הצלחתי להוסיף קול: ${e?.message ?? e}`); } finally { setBusy(false); }
  };
  const save = async (b64: string, mime: string) => {
    try {
      const uri = await device.writeFile(`${sb.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || 'video'}.webm`, b64, 'base64');
      if (!(await device.fileExists(uri))) throw new Error('הקובץ לא נשמר');
      const shared = await device.shareFile(uri, mime);
      setState(shared === 'shared' ? 'קובץ הווידאו נוצר ונפתח חלון שיתוף.' : 'קובץ הווידאו נשמר בטלפון.');
    } catch (e: any) { setState(`השמירה נכשלה: ${e?.message ?? e}`); } finally { setBusy(false); }
  };
  const pictures = async () => {
    setBusy(true); stop.current = false;
    try {
      const db = await initServices();
      const fast = await fastImages();
      const r = await addScenePictures(sb, async (prompt) => {
        const img = await generateImage(prompt, { width: 720, height: 1280 });
        return (await repo.createDocument(db, `${sb.title}: ${prompt.slice(0, 40)}`, 'image', img.dataUrl)).id;
      }, { waitMs: fast ? 1500 : 46_000, onProgress: (n, t) => setState(`מוסיף תמונות: ${n} מתוך ${t}.${fast ? '' : ' בלי מפתח NVIDIA או Cloudflare, השירות החינמי נותן תמונה בערך כל 45 שניות.'}`), isCancelled: () => stop.current });
      await repo.updateDocument(db, id, JSON.stringify(r.storyboard));
      setState(r.added ? `נוספו ${r.added} תמונות.${r.failed.length ? ` ${r.failed[0]}` : ''}` : `לא נוספו תמונות. ${r.failed[0] ?? ''}`);
      emitChange();
    } catch (e: any) { setState(`לא הצלחתי להוסיף תמונות: ${e?.message ?? e}`); } finally { setBusy(false); }
  };
  return <View style={{ gap: 6 }}>
    <VideoPlayer key={replay} html={videoPlayerHtml(sb, d.images, d.audios)} recordToken={rec}
      onProgress={(p) => setState(`מקליט לקובץ: ${Math.round(p * 100)}%`)} onFile={save} onError={(m) => { setBusy(false); setState(m); }} />
    <P dim>{sb.scenes.length} סצנות · בערך {totalSeconds(sb)} שניות · {voiced ? `עם קול ב־${voiced} סצנות` : 'בלי קול'}{missing ? ` · ${missing} סצנות בצבע, בלי תמונה` : ''}</P>
    <Row style={{ flexWrap: 'wrap' }}>
      <Button small kind="quiet" title="לנגן שוב" onPress={() => setReplay(replay + 1)} />
      <Button small kind="quiet" title="שמירה כקובץ וידאו" busy={busy && (state ?? '').startsWith('מקליט')} disabled={busy} onPress={() => { setBusy(true); setState('מקליט לקובץ…'); setRec(rec + 1); }} />
      {missing ? <Button small kind="quiet" title="תמונה לכל סצנה" disabled={busy} onPress={pictures} /> : null}
      {silent && d.voice ? <Button small kind="quiet" title="קול לכל סצנה" disabled={busy} onPress={voices} /> : null}
    </Row>
    {state ? <P dim>{state}</P> : null}
  </View>;
}

/** Make a new short video from a free description, right from the file center. */
function NewVideo({ folder }: { folder: number | null }) {
  const [text, setText] = useState('');
  const [secs, setSecs] = useState(20);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const make = async () => {
    setBusy(true); setNote(null);
    try {
      const { storyboard, note: n } = await planVideo(aiEngine(), text.trim(), secs);
      const db = await initServices();
      const doc = await repo.createDocument(db, storyboard.title, 'video', JSON.stringify(storyboard), folder);
      await repo.logActivity(db, 'docs', `נוצר סרטון: ${storyboard.title}`);
      setNote(`הסרטון "${storyboard.title}" נוסף למטה. ${n}.`); setText(''); emitChange();
      if (await fastImages()) {
        setNote(`הסרטון "${storyboard.title}" נוסף למטה. עכשיו יוצר תמונה אמיתית לכל סצנה…`);
        const r = await addScenePictures(storyboard, async (prompt) => {
          const img = await generateImage(prompt, { width: 720, height: 1280 });
          return (await repo.createDocument(db, `${storyboard.title}: ${prompt.slice(0, 40)}`, 'image', img.dataUrl, folder)).id;
        }, { waitMs: 1500, onProgress: (k, t) => setNote(`יוצר תמונות לסצנות: ${k} מתוך ${t}…`) });
        await repo.updateDocument(db, doc.id, JSON.stringify(r.storyboard));
        setNote(`הסרטון "${storyboard.title}" מוכן עם ${r.added} תמונות אמיתיות.${r.failed.length ? ` ${r.failed[0]}` : ''}`);
        emitChange();
      }
      if (await hasVoice()) {
        const cur = parseStoryboard((await repo.getDocument(db, doc.id))?.content ?? '') ?? storyboard;
        setNote(`מקליט קול בעברית לסצנות…`);
        const v = await voiceScenes(cur, folder, (k, t) => setNote(`מקליט קול לסצנות: ${k} מתוך ${t}…`));
        await repo.updateDocument(db, doc.id, JSON.stringify(v.storyboard));
        setNote(`הסרטון "${storyboard.title}" מוכן${v.added ? `, עם קול ב־${v.added} סצנות` : ''}.${v.failed.length ? ` ${v.failed[0]}` : ''}`);
        emitChange();
      }
    } catch (e: any) { setNote(`יצירת הסרטון נכשלה: ${e?.message ?? e}`); } finally { setBusy(false); }
  };
  return <Card title="סרטון קצר מתיאור">
    <Field value={text} onChangeText={setText} placeholder="למשל: סרטון לחנות פרחים לקראת שבועות, צבעוני ושמח" multiline accessibilityLabel="תיאור הסרטון" />
    <Row><P dim>אורך:</P>{[15, 30, 60].map((s) => <Chip key={s} text={`${s} שניות`} active={secs === s} onPress={() => setSecs(s)} />)}</Row>
    <Button small title="יצירת סרטון" busy={busy} disabled={!text.trim()} onPress={make} />
    {note ? <P dim>{note}</P> : null}
  </Card>;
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
    <NewVideo folder={folder === 'all' ? null : folder} />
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
        </> : d.format === 'video' ? <>
          <DocVideo id={d.id} />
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
          {open.d.format === 'audio' ? <P dim>קטע קול לסרטון. הוא מתנגן בתוך הסרטון.</P> : isImageDoc(open.d.format) || open.d.format === 'chart' || open.d.format === 'video' ? null : <P selectable>{open.d.content.slice(0, 4000)}{open.d.content.length > 4000 ? '…' : ''}</P>}
          {projects?.length ? <Row><P dim>תיקייה:</P><Chip text="בלי פרויקט" active={open.d.project_id == null} onPress={async () => { await repo.setDocumentProject(await initServices(), d.id, null); emitChange(); }} />{projects.map((p) => <Chip key={p.id} text={p.name} active={open.d!.project_id === p.id} onPress={async () => { await repo.setDocumentProject(await initServices(), d.id, p.id); emitChange(); }} />)}</Row> : null}
          <P style={{ fontWeight: '700' }}>גרסאות ({open.versions.length})</P>
          {open.versions.map((v) => (
            <Row key={v.version} style={{ justifyContent: 'space-between' }}>
              <P dim style={{ flex: 1 }}>v{v.version} · {new Date(v.created_at).toLocaleString('he-IL')}{isImageDoc(open.d!.format) || isVideoDataUrl(v.content) ? '' : ` · ${v.content.length} תווים`}</P>
              {v.version !== open.d!.version ? <Button small kind="quiet" title="שחזור" onPress={async () => { await repo.updateDocument(await initServices(), d.id, v.content); setMsg({ ok: true, text: `גרסה ${v.version} שוחזרה כגרסה חדשה.` }); emitChange(); }} /> : <Chip text="נוכחית" active onPress={() => {}} />}
            </Row>
          ))}
        </View> : null}
      </Card>
    ))}
  </>;
}
