import React, { useState } from 'react';
import { Screen, H1, H2, P, Card, Button, Badge, Row, Field } from '../../src/ui/kit';
import { ROLES } from '../../src/agent/roles';
import { roleEngine } from '../../src/core/services';
import { runTaskHub, HUB_STATUS_HE, type HubResult } from '../../src/core/taskHub';

export default function Hub() {
  const [task, setTask] = useState('');
  const [selected, setSelected] = useState<string[]>(['qa', 'security', 'planner']);
  const [results, setResults] = useState<HubResult[]>([]);
  const [decision, setDecision] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const toggle = (id: string) => setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id].slice(0, 8));
  const run = async () => {
    if (task.trim().length < 3) { setError('צריך לכתוב משימה ברורה.'); return; }
    if (!selected.length) { setError('צריך לבחור לפחות סוכן אחד.'); return; }
    setError(''); setDecision(''); setBusy(true);
    try {
      const out = await runTaskHub(task.trim(), selected, (role) => roleEngine(role), setResults);
      setResults(out.results);
      setDecision(out.decision);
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
        <Button title={busy ? 'עובדים…' : 'שלח לכולם במקביל'} busy={busy} onPress={run} />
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
    </Screen>
  );
}
