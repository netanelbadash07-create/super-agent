import React, { useState } from 'react';
import { Screen, H1, H2, P, Card, Button, Badge, Row, Field } from '../../src/ui/kit';
import { ROLES } from '../../src/agent/roles';
import { roleEngine } from '../../src/core/services';
import { runTaskHub, HUB_STATUS_HE, saveHubHistory, listHubHistory, type HubResult, type HubHistoryItem } from '../../src/core/taskHub';
import { routeAnyRequest, type CapabilityClass } from '../../src/core/capabilityRouter';
import { initServices } from '../../src/core/services';

export default function Hub() {
  const [task, setTask] = useState('');
  const [selected, setSelected] = useState<string[]>(['qa', 'security', 'planner']);
  const [results, setResults] = useState<HubResult[]>([]);
  const [decision, setDecision] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<HubHistoryItem[]>([]);
  const liveRoute = task.trim().length >= 3 ? routeAnyRequest(task.trim()) : null;
  const CAP_LABEL_HE: Record<CapabilityClass, string> = { builders: 'בונה', creators: 'יוצר', doers: 'עושה', info: 'מידע' };
  const abortRef = React.useRef<AbortController | null>(null);
  React.useEffect(() => { initServices().then((db) => listHubHistory(db)).then(setHistory).catch(() => {}); }, []);

  const toggle = (id: string) => setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id].slice(0, 8));
  const run = async () => {
    if (task.trim().length < 3) { setError('צריך לכתוב משימה ברורה.'); return; }
    if (!selected.length) { setError('צריך לבחור לפחות סוכן אחד.'); return; }
    setError(''); setDecision(''); setBusy(true);
    const controller = new AbortController(); abortRef.current = controller;
    try {
      const out = await runTaskHub(task.trim(), selected, (role) => roleEngine(role, controller.signal), setResults, controller.signal);
      setResults(out.results);
      setDecision(out.decision);
      try { const db = await initServices(); await saveHubHistory(db, { task: task.trim(), roles: selected, decision: out.decision, at: new Date().toISOString() }); setHistory(await listHubHistory(db)); } catch { /* history is best effort */ }
    } catch (e: any) {
      setError(e?.hebrew || e?.message || 'המשימה נכשלה.');
    } finally { setBusy(false); }
  };

  return (
    <Screen>
      <H1>מרכז משימות</H1>
      <P dim>משימה אחת, כל הסוכנים עובדים במקביל כאן. לא צריך לעבור בין צ׳אטים. אישור מיזוג ותשלום נשארים שלך.</P>
      <Card title="המשימה">
        <Field label="מה לעשות" value={task} onChangeText={setTask} multiline placeholder="כתוב במילים פשוטות מה אתה רוצה" />
        <H2>סוכנים</H2>
        <Row>
          {ROLES.map((r) => (
            <Button key={r.id} small kind={selected.includes(r.id) ? 'primary' : 'ghost'} title={r.name} onPress={() => toggle(r.id)} />
          ))}
        </Row>
        {error ? <P>{error}</P> : null}
        {liveRoute ? (
          <Row>
            <Badge text={`ניתוב חופשי: ${CAP_LABEL_HE[liveRoute.primary]}`} tone={liveRoute.primary === 'info' ? 'info' : 'good'} />
            {liveRoute.requiresApproval ? <Badge text="עוצר לאישור שלך" tone="warn" /> : null}
            <P dim>{liveRoute.reasonHe}</P>
          </Row>
        ) : null}
        <Button title={busy ? 'עובדים…' : 'שלח לכולם במקביל'} busy={busy} onPress={run} />
        {busy ? <Button title="עצור משימה" kind="danger" onPress={() => abortRef.current?.abort()} /> : null}
      </Card>
      {results.length ? (
        <Card title="סטטוס חי">
          {results.map((r) => (
            <Row key={r.roleId}>
              <P>{r.role}</P>
              <Badge text={HUB_STATUS_HE[r.status]} />
              {r.attempt > 1 ? <P dim>ניסיון {r.attempt}</P> : null}
            </Row>
          ))}
        </Card>
      ) : null}
      {results.filter((r) => r.text).map((r) => (
        <Card key={r.roleId} title={r.role}><P selectable>{r.text}</P></Card>
      ))}
      {decision ? <Card title="תוצאה מאוחדת"><P selectable>{decision}</P></Card> : null}
      {history.length ? <Card title="היסטוריית משימות">{history.map((h) => <Row key={h.id}><P>{h.task}</P><Button small kind="ghost" title="פתח" onPress={() => { setTask(h.task); setSelected(h.roles); setDecision(h.decision); }} /></Row>)}</Card> : null}
    </Screen>
  );
}
