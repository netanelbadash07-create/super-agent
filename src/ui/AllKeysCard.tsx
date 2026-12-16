import React, { useState } from 'react';
import { View, Linking } from 'react-native';
import { Card, P, Button, Field, Badge, Row, Chip } from './kit';
import { C } from './theme';
import { loadSettings, saveProvider } from '../core/services';
import { findKeys, maskKey, type FoundKey } from '../core/keyDetect';
import { PROVIDERS, providerInfo, testProvider } from '../ai/providers';
import { IMAGE_SOURCES } from '../core/images';

type Row_ = FoundKey & { result?: { ok: boolean; text: string } };

/** One place to paste every key she has. Each key is recognised by its form, saved to its service and tested. */
export function AllKeysCard() {
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row_[]>([]);
  const [account, setAccount] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [links, setLinks] = useState(false);

  const detect = () => {
    const r = findKeys(text);
    setRows(r.keys); setAccount(r.cloudflareAccount);
    setMsg(r.keys.length ? null : 'לא מצאתי מפתחות. מדביקים כל מפתח בשורה משלו.');
  };
  const choose = (i: number, id: string) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, provider: id } : r)));

  const saveAll = async () => {
    setBusy(true); setMsg(null);
    try {
      const out: Row_[] = [];
      let saved = 0;
      for (const r of rows) {
        if (!r.provider) { out.push({ ...r, result: { ok: false, text: 'לא נשמר: צריך לבחור לאיזה שירות הוא שייך' } }); continue; }
        const p = providerInfo(r.provider)!;
        const s = await loadSettings();
        const cur = s.providers.find((c) => c.id === r.provider);
        const enable = p.cost !== 'paid';
        const baseUrl = r.provider === 'cloudflare' && account ? p.baseUrl.replace('ACCOUNT_ID', account) : undefined;
        if (!cur?.key) await saveProvider(r.provider, { key: r.key, enabled: enable, ...(baseUrl ? { baseUrl } : {}) });
        else if (cur.key !== r.key && !(cur.extraKeys ?? []).includes(r.key)) await saveProvider(r.provider, { extraKeys: [...(cur.extraKeys ?? []), r.key], ...(enable ? { enabled: true } : {}), ...(baseUrl ? { baseUrl } : {}) });
        saved++;
        const after = (await loadSettings()).providers.find((c) => c.id === r.provider)!;
        const res = await testProvider({ ...after, key: r.key });
        out.push({ ...r, result: { ok: res.ok, text: `${res.ok ? 'עובד' : 'נשמר, אבל הבדיקה נכשלה'}: ${res.text}${enable ? '' : ' (שירות בתשלום: נשמר כבוי, ומופעל רק אם תבחרי בו במנהל המודלים)'}` } });
        setRows([...out, ...rows.slice(out.length)]);
      }
      setRows(out);
      setText('');
      setMsg(`נשמרו ${saved} מפתחות. כל שירות שעובד נכנס לבד לסדר הגיבוי של הצ'אט.`);
    } catch (e: any) { setMsg(`השמירה נכשלה: ${e?.message ?? e}`); } finally { setBusy(false); }
  };

  const keyed = PROVIDERS.filter((p) => p.needsKey && p.keyUrl);
  return (
    <Card title="כל המפתחות במקום אחד">
      <P dim>מדביקים כאן את כל המפתחות שיש לך, כל מפתח בשורה משלו. האפליקציה מזהה לבד לאיזה שירות כל מפתח שייך, שומרת בטלפון ובודקת. אפשר גם שני מפתחות לאותו שירות: כשאחד מגיע למכסה, השני ממשיך.</P>
      <Field value={text} onChangeText={setText} multiline autoCapitalize="none" autoCorrect={false} placeholder={'AIza…\nAIza…\ngsk_…\nnvapi-…'} accessibilityLabel="המפתחות להדבקה" />
      <Row><Button small title="זיהוי המפתחות" disabled={!text.trim() || busy} onPress={detect} /></Row>
      {rows.map((r, i) => (
        <View key={i} style={{ borderTopWidth: 1, borderColor: C.border, paddingTop: 6, gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <P style={{ flex: 1 }}>{maskKey(r.key)}</P>
            {r.provider ? <Badge text={providerInfo(r.provider)?.name ?? r.provider} tone="good" /> : <Badge text="לא ברור לאיזה שירות" tone="warn" />}
          </Row>
          {!r.result && (!r.provider || r.candidates.length > 1) ? <Row>{r.candidates.slice(0, 8).map((id) => <Chip key={id} text={providerInfo(id)?.name ?? id} active={r.provider === id} onPress={() => choose(i, id)} />)}</Row> : null}
          {r.result ? <P style={{ color: r.result.ok ? C.success : C.warning }}>{r.result.text}</P> : null}
        </View>
      ))}
      {account ? <P dim>מזהה חשבון Cloudflare זוהה ויישמר עם המפתח של Cloudflare.</P> : null}
      {rows.length && !rows.every((r) => r.result) ? <Button title="שמירה ובדיקה של כל המפתחות" busy={busy} onPress={saveAll} /> : null}
      {msg ? <P>{msg}</P> : null}
      <Button small kind="quiet" title={links ? 'סגירת הקישורים' : 'איפה יוצרים מפתח לכל שירות'} onPress={() => setLinks(!links)} />
      {links ? <View style={{ gap: 6 }}>
        <P dim>כל הכפתורים פותחים את דף המפתחות של השירות עצמו. בכולם יש מסלול חינמי, חוץ מאלה שמסומנים בתשלום.</P>
        {keyed.map((p) => <Row key={p.id} style={{ justifyContent: 'space-between' }}>
          <P style={{ flex: 1 }}>{p.name}{p.cost === 'paid' ? ' (בתשלום)' : ''}</P>
          <Button small kind="ghost" title="ליצירת מפתח" onPress={() => Linking.openURL(p.keyUrl!)} />
        </Row>)}
        <P>תמונות אמיתיות:</P>
        {IMAGE_SOURCES.map((s) => <P dim key={s.id}>• {s.name}: {s.needs}</P>)}
        <P dim>סרטון: האפליקציה מרכיבה סרטון מתמונה אמיתית לכל סצנה, עם כתוביות ומעברים. אין היום שירות חינמי שיוצר וידאו AI מלא; שירותים כאלה (למשל Veo של Google) בתשלום.</P>
      </View> : null}
    </Card>
  );
}
