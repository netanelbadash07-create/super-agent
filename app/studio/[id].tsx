import { hebrewError } from '../../src/core/hebrewError';
import React, { useMemo, useRef, useState } from 'react';
import { Alert, Platform, View, Text, ScrollView } from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import { Screen, H2, P, Card, Button, Field, Badge, Row, Chip, Empty, he, statusTone, LoadState } from '../../src/ui/kit';
import { C } from '../../src/ui/theme';
import { useData } from '../../src/ui/useData';
import * as repo from '../../src/db/repo';
import { initServices, kickJobs, jobs, device, loadSettings, hasAi, freeStudioEngine, freeStudioProviderInfo } from '../../src/core/services';
import { emitChange } from '../../src/core/bus';
import { bundle } from '../../src/builder/files';
import { PREVIEW_AI_BRIDGE_TAG, PREVIEW_AI_CHANNEL, PREVIEW_AI_MAX_PROMPT_CHARS, PREVIEW_AI_MAX_REQUESTS_PER_MINUTE, parsePreviewAiRequest, type PreviewAiReply, type PreviewAiRequest } from '../../src/builder/previewAi';
import { zipProject, safeName } from '../../src/builder/zip';
import { AppPreview } from '../../src/ui/AppPreview';

type Tab = 'status' | 'preview' | 'files' | 'versions' | 'change';

export default function StudioProject() {
  const { id, run } = useLocalSearchParams<{ id: string; run?: string }>();
  const pid = Number(id);
  const [tab, setTab] = useState<Tab>(run === '1' ? 'preview' : 'status');
  const [viewVersion, setViewVersion] = useState<number | null>(null);
  const [openFile, setOpenFile] = useState<string | null>(null);
  const [request, setRequest] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const previewAiRequests = useRef<number[]>([]);
  const previewAiPending = useRef(new Set<string>());

  const [d, reload_d, err_d] = useData(async (db) => {
    const p = await repo.getBuilderProject(db, pid);
    const versions = await repo.listBuilderVersions(db, pid);
    const v = viewVersion ?? p?.current_version ?? 0;
    const files = v ? await repo.listBuilderFiles(db, pid, v) : [];
    const js = (await db.all<any>('SELECT * FROM jobs WHERE ref_id = ? ORDER BY id DESC LIMIT 10', [pid]));
    return { p, versions, v, files, jobs: js };
  }, [pid, viewVersion], 2000);

  const html = useMemo(() => (d?.files.length ? bundle(d.files, PREVIEW_AI_BRIDGE_TAG) : ''), [d?.files]);
  if (!d?.p) return <Screen><LoadState error={err_d} onRetry={reload_d} /></Screen>;
  const p = d.p;
  const spec = JSON.parse(p.spec || '{}');
  const lastJob = d.jobs[0];
  const report = lastJob ? JSON.parse(lastJob.checkpoint || '{}').report : null;
  const busy = d.jobs.some((j: any) => j.status === 'running' || j.status === 'queued');

  const exportZip = async () => {
    setExporting(true); setMsg(null);
    try {
      const b64 = await zipProject(p.name, d.v, d.files, p.spec);
      const uri = await device.writeFile(`${safeName(p.name)}-v${d.v}.zip`, b64, 'base64');
      const shared = await device.shareFile(uri, 'application/zip');
      setMsg(shared === 'shared' ? 'קובץ ה־ZIP נוצר ונפתח חלון שיתוף.' : 'קובץ ה־ZIP נשמר.');
    } catch (e: any) { setMsg(`הייצוא נכשל: ${hebrewError(e)}`); }
    finally { setExporting(false); }
  };
  const requestChange = async () => {
    if (request.trim().length < 3) return;
    if (!hasAi(await loadSettings())) { setMsg('צריך לחבר מודל במנהל המודלים בהגדרות.'); return; }
    const db = await initServices();
    await repo.enqueueJob(db, 'builder_modify', { projectId: pid, request: request.trim() }, pid);
    setRequest(''); setTab('status'); emitChange(); kickJobs();
  };
  const restore = async (v: number) => {
    const db = await initServices();
    await repo.updateBuilderProject(db, pid, { current_version: v });
    await repo.logActivity(db, 'builder', `${p.name}: שוחזרה גרסה ${v}`);
    setViewVersion(null); emitChange();
  };
  const rebuild = async () => {
    const db = await initServices();
    await repo.enqueueJob(db, 'builder_build', { projectId: pid }, pid);
    emitChange(); kickJobs();
  };

  const handlePreviewAi = async (raw: PreviewAiRequest): Promise<PreviewAiReply> => {
    const request = parsePreviewAiRequest(raw);
    if (!request) return { channel: PREVIEW_AI_CHANNEL, type: 'reply', requestId: raw?.requestId ?? 'sa-invalid', error: 'הבקשה אינה תקינה או ארוכה מדי.' };
    if (previewAiPending.current.has(request.requestId)) return { channel: PREVIEW_AI_CHANNEL, type: 'reply', requestId: request.requestId, error: 'הבקשה כבר בטיפול.' };
    if (previewAiPending.current.size > 0) return { channel: PREVIEW_AI_CHANNEL, type: 'reply', requestId: request.requestId, error: 'בקשת AI אחרת ממתינה לאישור או לתשובה.' };
    const now = Date.now();
    previewAiRequests.current = previewAiRequests.current.filter((time) => now - time < 60_000);
    if (previewAiRequests.current.length >= PREVIEW_AI_MAX_REQUESTS_PER_MINUTE) return { channel: PREVIEW_AI_CHANNEL, type: 'reply', requestId: request.requestId, error: 'הגעת למגבלת 5 בקשות לדקה בתצוגה המקדימה.' };
    previewAiPending.current.add(request.requestId);
    try {
      await loadSettings();
      const provider = freeStudioProviderInfo();
      if (!provider) return { channel: PREVIEW_AI_CHANNEL, type: 'reply', requestId: request.requestId, error: 'לא הוגדר ספק Free או Local זמין; לא נשלחה בקשה.' };
      const googleNotice = provider.id === 'gemini' ? ' ב-Gemini Free Tier, Google עשויה להשתמש בתוכן לשיפור שירותיה.' : '';
      const message = `הטקסט המדויק יישלח אל ${provider.name}, במודל/ים ${provider.models.join(', ')}. תנאי עלות אצל הספק: ${provider.costNote}. לא ייעשה מעבר אוטומטי לספק אחר. מצב Billing והעלות של המודל בחשבונך אינם נבדקים כאן — המשך רק אחרי שווידאת שהבקשה חינמית.${googleNotice}\n\nהבקשה שתישלח:\n${request.prompt}\n\nאל תשלח סודות או מידע אישי.`;
      const approved = Platform.OS === 'web'
        ? (typeof window !== 'undefined' && window.confirm(`שליחת בקשה ל-AI\n\n${message}\n\nלשלוח עכשיו?`))
        : await new Promise<boolean>((resolve) => Alert.alert('שליחת בקשה ל-AI', message, [
          { text: 'ביטול', style: 'cancel', onPress: () => resolve(false) },
          { text: 'לשלוח', onPress: () => resolve(true) },
        ], { cancelable: true, onDismiss: () => resolve(false) }));
      if (!approved) return { channel: PREVIEW_AI_CHANNEL, type: 'reply', requestId: request.requestId, error: 'הבקשה לא נשלחה — לא ניתן אישור.' };

      previewAiRequests.current.push(Date.now());
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25_000);
      try {
        const result = await freeStudioEngine(controller.signal).generate({
          system: 'ענה בקצרה ובעברית לשאלה היחידה של המשתמש. אין לך גישה לאינטרנט או לכלים. אל תבקש או תשחזר סודות.',
          contents: [{ role: 'user', parts: [{ text: request.prompt }] }],
          temperature: 0.35,
          maxOutputTokens: 500,
        });
        return { channel: PREVIEW_AI_CHANNEL, type: 'reply', requestId: request.requestId, text: result.text.slice(0, 3000) };
      } catch (error: any) {
        return { channel: PREVIEW_AI_CHANNEL, type: 'reply', requestId: request.requestId, error: String(error?.hebrew ?? 'ספק AI חינמי או מקומי לא החזיר תשובה.').slice(0, 300) };
      } finally {
        clearTimeout(timeout);
        controller.abort();
      }
    } finally {
      previewAiPending.current.delete(request.requestId);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: p.name }} />
      <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, padding: 12 }} showsHorizontalScrollIndicator={false}>
        {([['status', 'מצב ובדיקות'], ['preview', 'תצוגה מקדימה'], ['files', 'קבצים'], ['versions', 'גרסאות'], ['change', 'בקשת שינוי']] as [Tab, string][]).map(([k, t]) => <Chip key={k} text={t} active={tab === k} onPress={() => setTab(k)} />)}
      </ScrollView>

      {tab === 'preview' ? (
        <View style={{ flex: 1, padding: 12, gap: 8 }}>
          {html ? <AppPreview html={html} projectId={pid} version={d.v} onAiRequest={handlePreviewAi} /> : <Empty text={busy ? 'האפליקציה עדיין נבנית…' : 'אין עדיין גרסה להצגה.'} />}
          <P dim>גרסה {d.v}. התצוגה מבודדת. כל בקשת AI מציגה את שם הספק ותנאי העלות לפני שליחה; אין מעבר לספק אחר. עד 5 בקשות מאושרות בדקה, עד {PREVIEW_AI_MAX_PROMPT_CHARS} תווים, ובקשה אחת בכל פעם. אל תשלח מידע אישי. ה-bridge זמין בתצוגה בלבד, לא בקובץ ZIP.</P>
        </View>
      ) : (
        <Screen padded>
          {tab === 'status' && <>
            <Card>
              <Row style={{ justifyContent: 'space-between' }}><P style={{ fontWeight: '700', flex: 1 }}>{p.name}</P><Badge text={he(p.status)} tone={statusTone(p.status)} /></Row>
              <P dim>{p.description}</P>
              {spec.summary ? <P>{spec.summary}</P> : null}
              <Row>
                <Button small title="ייצוא ZIP" busy={exporting} disabled={!d.files.length} onPress={exportZip} />
                {busy && lastJob ? <Button small kind="danger" title="לעצור" onPress={() => jobs().cancel(lastJob.id)} /> : null}
                {!busy && p.status !== 'ready' ? <Button small kind="ghost" title="לבנות מחדש" onPress={rebuild} /> : null}
              </Row>
              {msg ? <P>{msg}</P> : null}
              {device.control?.canPinShortcut() && d.files.length ? <Button small kind="ghost" title="אייקון במסך הבית" onPress={() => { try { device.control!.pinStudioApp(p.id, p.name); setMsg('Android יבקש ממך לאשר את הוספת האייקון. לחיצה עליו פותחת את האפליקציה ישר.'); } catch (e: any) { setMsg(hebrewError(e)); } }} /> : null}
              <P dim>APK נפרד לאפליקציה הזו: עדיין לא אפשרי בחינם מתוך הטלפון. במקום זה: אייקון במסך הבית שפותח אותה ישר, וקובץ ZIP שהוא אפליקציית ווב מלאה שנפתחת בכל דפדפן.</P>
            </Card>
            {report ? (
              <Card title="תוצאות הבדיקות" right={<Badge text={report.passed ? 'עברו' : 'נכשלו'} tone={report.passed ? 'good' : 'bad'} />}>
                {report.runtime ? <P dim>הרצה: {report.runtime.clicked} לחיצות, {report.runtime.inputs} שדות, {report.runtime.forms} טפסים, {report.runtime.errors.length} שגיאות.</P> : <P dim>ההרצה לא הסתיימה.</P>}
                <Row><Badge text={report.productionReady === true ? 'מוכנות לייצור: נבדקה' : report.integrationGaps?.length ? 'אבטיפוס — נדרשים חיבורים' : 'מוכנות לייצור לא אומתה'} tone={report.productionReady === true ? 'good' : 'warn'} /></Row>
                {report.integrationGaps?.length ? <View style={{ gap: 4 }}><P style={{ fontWeight: '700' }}>חיבורים שעדיין נדרשים:</P>{report.integrationGaps.map((gap: string, k: number) => <P key={k} dim>• {gap}</P>)}</View> : null}
                {report.review ? <P>{report.review}</P> : null}
                {report.issues.slice(0, 12).map((i: any, k: number) => <P key={k} style={{ color: i.severity === 'critical' ? C.danger : i.severity === 'major' ? C.warning : C.textDim }}>• {i.message}</P>)}
              </Card>
            ) : null}
            {spec.screens ? (
              <Card title="התוכנית">
                {spec.screens.map((s: any, k: number) => <P key={k}>• {s.name}: {s.purpose}</P>)}
                {spec.success_criteria?.length ? <><H2>קריטריוני הצלחה</H2>{spec.success_criteria.map((c: string, k: number) => <P key={k} dim>✓ {c}</P>)}</> : null}
                {spec.assumptions?.length ? <><H2>הנחות</H2>{spec.assumptions.map((c: string, k: number) => <P key={k} dim>• {c}</P>)}</> : null}
              </Card>
            ) : null}
            <Card title="יומן עבודה">
              {d.jobs.length === 0 ? <P dim>אין עבודות.</P> : d.jobs.map((j: any) => (
                <View key={j.id} style={{ gap: 4 }}>
                  <Row><Badge text={he(j.status)} tone={statusTone(j.status)} /><P dim>עבודה #{j.id} · ניסיון {j.attempts}</P></Row>
                  <Text selectable style={{ color: C.textDim, fontSize: 13, lineHeight: 19 }}>{j.log.trim().split('\n').slice(-12).join('\n')}</Text>
                  {j.error ? <P style={{ color: C.danger }}>{j.error}</P> : null}
                </View>
              ))}
            </Card>
          </>}

          {tab === 'files' && <>
            {d.files.length === 0 ? <Empty text="אין קבצים עדיין." /> : d.files.map((f) => (
              <Card key={f.path}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <P style={{ fontWeight: '700' }}>{f.path}</P>
                  <Button small kind="quiet" title={openFile === f.path ? 'סגירה' : `הצגה (${Math.round(f.content.length / 1024)}KB)`} onPress={() => setOpenFile(openFile === f.path ? null : f.path)} />
                </Row>
                {openFile === f.path ? <ScrollView horizontal><Text selectable style={{ color: C.text, fontFamily: 'monospace', fontSize: 12, writingDirection: 'ltr', textAlign: 'left' }}>{f.content.slice(0, 30000)}</Text></ScrollView> : null}
              </Card>
            ))}
          </>}

          {tab === 'versions' && <>
            {d.versions.length === 0 ? <Empty text="אין גרסאות עדיין." /> : d.versions.slice().reverse().map((v) => (
              <Card key={v}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <P style={{ fontWeight: '700' }}>גרסה {v}{v === p.current_version ? ' (נוכחית)' : ''}</P>
                  <Row>
                    <Button small kind="quiet" title="לצפות" onPress={() => { setViewVersion(v); setTab('preview'); }} />
                    {v !== p.current_version ? <Button small kind="ghost" title="לשחזר" onPress={() => restore(v)} /> : null}
                  </Row>
                </Row>
              </Card>
            ))}
          </>}

          {tab === 'change' && (
            <Card title="מה לשנות?">
              <Field value={request} onChangeText={setRequest} multiline placeholder="למשל: להוסיף מסך דוח חודשי עם סכום הכנסות והוצאות" />
              <Button title="לבצע שינוי" disabled={busy || !p.current_version} onPress={requestChange} />
              <P dim>השינוי יוצר גרסה חדשה אחרי בדיקות; הגרסה הקודמת נשמרת ואפשר לשחזר אותה.</P>
            </Card>
          )}
        </Screen>
      )}
    </View>
  );
}
