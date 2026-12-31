import React, { useEffect, useState } from 'react';
import { View, Linking, Platform } from 'react-native';
import { Card, P, Button, Field, Badge, Row, Chip } from './kit';
import { C } from './theme';
import { loadSettings, saveProvider, recordProviderTest } from '../core/services';
import { findKeys, maskKey, type FoundKey } from '../core/keyDetect';
import { PROVIDERS, providerInfo, testProvider, cloudflareRelayOn } from '../ai/providers';
import { IMAGE_SOURCES } from '../core/images';

type Status = { tone: 'good' | 'warn' | 'bad' | 'info'; text: string };
type Item = FoundKey & { status?: Status };

const toneColor = (t: Status['tone']) => (t === 'good' ? C.success : t === 'bad' ? C.danger : t === 'warn' ? C.warning : C.info);

/** What a test result means for her, in plain words. On the website some services refuse to be called from a web page at all. */
export function explainTest(res: { ok: boolean; text: string; network?: string }, onWeb: boolean): Status {
  if (res.ok) return { tone: 'good', text: `עובד. ${res.text}` };
  if (onWeb && (res.network !== undefined || /network|failed to fetch|אין חיבור|לא ענה/i.test(res.text))) {
    return { tone: 'warn', text: 'המפתח נשמר. האינטרנט שלך עובד, אבל השירות הזה לא ענה לאתר: או שהוא לא מרשה לאתרים לפנות אליו, או שהסינון חוסם אותו. באפליקציה לאנדרואיד הוא נבדק כרגיל.' };
  }
  return { tone: 'bad', text: `המפתח נשמר, אבל הבדיקה נכשלה: ${res.text}` };
}

/** One place to paste every key she has. One button recognises each key by its form, saves it to its service and tests it. */
export function AllKeysCard() {
  const [text, setText] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [account, setAccount] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Status | null>(null);
  const [links, setLinks] = useState(false);
  const onWeb = Platform.OS === 'web';
  const [acctText, setAcctText] = useState('');
  const [cfNeedsAccount, setCfNeedsAccount] = useState(false);
  const refreshCf = async () => { try { const cf = (await loadSettings()).providers.find((c) => c.id === 'cloudflare'); setCfNeedsAccount(!!cf?.key && !/accounts\/[0-9a-f]{32}\//i.test(cf.baseUrl ?? '')); } catch { /* ignore */ } };
  useEffect(() => { refreshCf(); }, []);

  const choose = (i: number, id: string) => setItems((rs) => rs.map((r, k) => (k === i ? { ...r, provider: id, status: undefined } : r)));
  const setOne = (list: Item[], i: number, status: Status) => { list[i] = { ...list[i], status }; setItems([...list]); };

  const saveAndTest = async () => {
    setBusy(true); setMsg(null);
    try {
      // New text is read again; keys already shown keep the service she chose for them.
      let list: Item[] = items.filter((r) => !r.status || r.status.tone !== 'good');
      let acct = account;
      const typed = acctText.trim().toLowerCase();
      if (typed) { if (!/^[0-9a-f]{32}$/.test(typed)) { setMsg({ tone: 'bad', text: 'מזהה החשבון של Cloudflare הוא 32 אותיות (a עד f) וספרות. כדאי להעתיק אותו שוב.' }); return; } acct = typed; }
      if (text.trim()) {
        const found = findKeys(text);
        acct = found.cloudflareAccount ?? acct;
        const known = new Set(list.map((r) => r.key));
        list = [...list, ...found.keys.filter((k) => !known.has(k.key))];
      }
      setAccount(acct);
      if (!list.length && acct) {
        const cf = (await loadSettings()).providers.find((c) => c.id === 'cloudflare');
        if (cf?.key) { await saveProvider('cloudflare', { baseUrl: providerInfo('cloudflare')!.baseUrl.replace('ACCOUNT_ID', acct) }); setAcctText(''); await refreshCf(); setMsg({ tone: 'good', text: onWeb ? 'מזהה החשבון של Cloudflare נשמר. Cloudflare עובד רק באפליקציה לאנדרואיד, כי הוא לא מרשה לאתרים לפנות אליו.' : 'מזהה החשבון של Cloudflare נשמר.' }); return; }
      }
      if (!list.length && !acct) { setItems([]); setMsg({ tone: 'warn', text: 'לא מצאתי כאן מפתח. מדביקים את המפתח עצמו, כל מפתח בשורה משלו.' }); return; }
      setItems([...list]);
      let saved = 0, waiting = 0;
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        if (!r.provider) { waiting++; setOne(list, i, { tone: 'warn', text: 'לא ברור לאיזה שירות המפתח שייך. בוחרים למטה ולוחצים שוב על שמירה ובדיקה.' }); continue; }
        const p = providerInfo(r.provider)!;
        setOne(list, i, { tone: 'info', text: `שומר ובודק מול ${p.name}…` });
        const s = await loadSettings();
        const cur = s.providers.find((c) => c.id === r.provider);
        const enable = p.cost !== 'paid';
        const curBase = cur?.baseUrl && !cur.baseUrl.includes('ACCOUNT_ID') ? cur.baseUrl : '';
        const baseUrl = r.provider === 'cloudflare' ? (acct ? p.baseUrl.replace('ACCOUNT_ID', acct) : curBase) : undefined;
        if (!cur?.key) await saveProvider(r.provider, { key: r.key, enabled: enable, ...(baseUrl ? { baseUrl } : {}) });
        else if (cur.key !== r.key && !(cur.extraKeys ?? []).includes(r.key)) await saveProvider(r.provider, { extraKeys: [...(cur.extraKeys ?? []), r.key], ...(enable ? { enabled: true } : {}), ...(baseUrl ? { baseUrl } : {}) });
        else if (baseUrl) await saveProvider(r.provider, { baseUrl });
        saved++;
        if (r.provider === 'cloudflare' && !baseUrl) { setOne(list, i, { tone: 'warn', text: 'המפתח נשמר. חסר מזהה החשבון של Cloudflare: 32 אותיות וספרות, מופיע ב־Cloudflare בדף Workers AI ← Use REST API. מדביקים אותו כאן בשורה משלו ולוחצים שוב.' }); continue; }
        if (onWeb && p.noBrowser && !(r.provider === 'cloudflare' && cloudflareRelayOn())) { setOne(list, i, { tone: 'warn', text: `המפתח נשמר${r.provider === 'cloudflare' ? ' עם מזהה החשבון' : ''}. ${p.name} לא מרשה לאף אתר לפנות אליו ישירות, והרשת שלך לא מגיעה אליו, ולכן באתר הוא לא ייבדק ולא ישמש. באפליקציה לאנדרואיד הוא עובד גם לצ'אט וגם לתמונות. לתמונות באתר צריך מפתח NVIDIA.` }); continue; }
        const after = (await loadSettings()).providers.find((c) => c.id === r.provider)!;
        const res = await testProvider({ ...after, key: r.key });
        await recordProviderTest(r.provider, res).catch(() => {});
        const st = explainTest(res, onWeb);
        setOne(list, i, enable ? st : { ...st, text: `${st.text} (שירות בתשלום: נשמר כבוי, ופועל רק אם תפעילי אותו במנהל המודלים)` });
      }
      if (acct && !list.some((r) => r.provider === 'cloudflare')) {
        const cf = (await loadSettings()).providers.find((c) => c.id === 'cloudflare');
        if (cf?.key) { await saveProvider('cloudflare', { baseUrl: providerInfo('cloudflare')!.baseUrl.replace('ACCOUNT_ID', acct) }); saved++; }
      }
      setText(''); setAcctText(''); await refreshCf();
      setMsg(waiting
        ? { tone: 'warn', text: `${saved ? `נשמרו ${saved}. ` : ''}${waiting === 1 ? 'מפתח אחד מחכה' : `${waiting} מפתחות מחכים`} שתבחרי לאיזה שירות הם שייכים.` }
        : { tone: 'good', text: `נשמרו ${saved} מפתחות. כל שירות שעובד נכנס לבד לסדר הגיבוי של הצ'אט, ומפתח NVIDIA או Cloudflare משמש גם לתמונות.` });
    } catch (e: any) { setMsg({ tone: 'bad', text: `השמירה נכשלה: ${e?.message ?? e}` }); } finally { setBusy(false); }
  };

  const keyed = PROVIDERS.filter((p) => p.needsKey && p.keyUrl);
  return (
    <Card title="כל המפתחות במקום אחד">
      <P dim>מדביקים כאן את כל המפתחות שיש לך, כל מפתח בשורה משלו, ולוחצים "שמירה ובדיקה". האפליקציה מזהה לבד לאיזה שירות כל מפתח שייך, שומרת בטלפון ובודקת. אפשר גם שני מפתחות לאותו שירות: כשאחד מגיע למכסה, השני ממשיך.</P>
      <Field value={text} onChangeText={setText} multiline autoCapitalize="none" autoCorrect={false} placeholder={'AIza…\nAIza…\nnvapi-…'} accessibilityLabel="המפתחות להדבקה" />
      <Button title="שמירה ובדיקה" busy={busy} disabled={busy || (!text.trim() && !acctText.trim() && !items.some((r) => r.provider && r.status?.tone !== 'good'))} onPress={saveAndTest} />
      {items.map((r, i) => (
        <View key={r.key} style={{ borderTopWidth: 1, borderColor: C.border, paddingTop: 6, gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <P style={{ flex: 1 }}>{maskKey(r.key)}</P>
            {r.provider ? <Badge text={providerInfo(r.provider)?.name ?? r.provider} tone="good" /> : <Badge text="איזה שירות?" tone="warn" />}
          </Row>
          {r.status?.tone !== 'good' && (!r.provider || r.candidates.length > 1) ? <Row>{r.candidates.slice(0, 20).map((id) => <Chip key={id} text={providerInfo(id)?.name ?? id} active={r.provider === id} onPress={() => choose(i, id)} />)}</Row> : null}
          {r.status ? <P style={{ color: toneColor(r.status.tone) }}>{r.status.text}</P> : null}
        </View>
      ))}
      {cfNeedsAccount || items.some((r) => r.provider === 'cloudflare') ? <View style={{ gap: 4 }}>
        <Field label="מזהה החשבון של Cloudflare (Account ID)" value={acctText} onChangeText={setAcctText} autoCapitalize="none" autoCorrect={false} placeholder="32 אותיות וספרות" />
        <P dim>איפה מוצאים: ב־Cloudflare, בתפריט AI ← Workers AI ← Use REST API. ליד "Account ID" יש כפתור העתקה.{onWeb ? ' שימי לב: Cloudflare עובד רק באפליקציה לאנדרואיד, כי הוא לא מרשה לאתרים לפנות אליו.' : ''}</P>
      </View> : null}
      {account ? <P dim>מזהה חשבון Cloudflare זוהה ונשמר עם המפתח של Cloudflare.</P> : null}
      {msg ? <P style={{ color: toneColor(msg.tone) }}>{msg.text}</P> : null}
      <Button small kind="quiet" title={links ? 'סגירת הקישורים' : 'איפה יוצרים מפתח לכל שירות'} onPress={() => setLinks(!links)} />
      {links ? <View style={{ gap: 6 }}>
        <P dim>כל הכפתורים פותחים את דף המפתחות של השירות עצמו. בכולם יש מסלול חינמי, חוץ מאלה שמסומנים בתשלום.</P>
        {keyed.map((p) => <Row key={p.id} style={{ justifyContent: 'space-between' }}>
          <P style={{ flex: 1 }}>{p.name}{p.cost === 'paid' ? ' (בתשלום)' : ''}</P>
          {p.cost !== 'paid' ? <Button small kind="quiet" title="שים מפתח" onPress={() => { setText((t) => `${t.trim() ? `${t.trim()}\n` : ''}${p.id}: `); setMsg({ tone: 'warn', text: `יוצרים מפתח אצל ${p.name}, מדביקים אותו אחרי "${p.id}:" בשדה למעלה ולוחצים "שמירה ובדיקה".` }); }} /> : null}
          <Button small kind="ghost" title="ליצירת מפתח" onPress={() => Linking.openURL(p.keyUrl!).catch(() => setMsg({ tone: 'bad', text: 'לא הצלחתי לפתוח את הקישור בדפדפן.' }))} />
        </Row>)}
        <P>תמונות אמיתיות:</P>
        {IMAGE_SOURCES.map((s) => <P dim key={s.id}>• {s.name}: {s.needs}</P>)}
        <P dim>סרטון: האפליקציה מרכיבה סרטון מתמונה אמיתית לכל סצנה, עם כתוביות ומעברים. עם מפתח Pollinations (sk_) כל כתובית גם מוקראת בקול בעברית, והקול נשמר בקובץ הווידאו. אין היום שירות חינמי שיוצר וידאו AI מלא; שירותים כאלה (למשל Veo של Google) בתשלום.</P>
      </View> : null}
    </Card>
  );
}
