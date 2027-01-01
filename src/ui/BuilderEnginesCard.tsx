import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Card, P, Button, Badge, Row } from './kit';
import { C } from './theme';
import {
  BUILDER_ENGINES,
  probeBuilderEngines,
  type BuilderProbeResult,
  type BuilderProofStatus,
} from '../core/builderEngines';
import { rankBuilderEngines } from '../core/builderRegistry';

const STATUS_BADGE: Record<BuilderProofStatus, { text: string; tone: 'good' | 'info' | 'bad' }> = {
  live_verified: { text: 'מאומת חי', tone: 'good' },
  docs_verified: { text: 'מתועד', tone: 'info' },
  failed: { text: 'נכשל', tone: 'bad' },
  cost_blocked: { text: 'חסום עלות', tone: 'bad' },
};

/**
 * מציג את כל מנועי הבנייה (מעל 7), סורק ובודק חי בעברית, ומסדר למעבר אוטומטי.
 */
export function BuilderEnginesCard() {
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Record<string, BuilderProbeResult>>({});
  const [lastScanAt, setLastScanAt] = useState<string | null>(null);

  const ordered = useMemo(() => rankBuilderEngines(BUILDER_ENGINES, results), [results]);
  const liveCount = ordered.filter((e) => results[e.id]?.ok === true).length;
  const failedCount = ordered.filter((e) => results[e.id]?.ok === false).length;
  const docsCount = ordered.length - liveCount - failedCount;

  const scan = async () => {
    setBusy(true);
    try {
      const { results: list } = await probeBuilderEngines(BUILDER_ENGINES, async (engine) => {
        if (engine.proofStatus === 'cost_blocked') return { ok: false, statusCode: 402, error: 'cost_blocked' };
        if (engine.requiresKey) return { ok: false, statusCode: 401, error: 'api key missing' };
        const res = await fetch(engine.endpoint, { method: 'GET' });
        return { ok: res.ok, statusCode: res.status };
      });
      const map: Record<string, BuilderProbeResult> = {};
      for (const r of list) map[r.id] = r;
      setResults(map);
      setLastScanAt(new Date().toLocaleTimeString('he-IL'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title={`מנועי בנייה (${ordered.length})`}
      right={<Badge text={liveCount > 0 ? `חי: ${liveCount}` : 'ממתין לבדיקה חיה'} tone={liveCount > 0 ? 'good' : 'warn'} />}
    >
      <P dim>
        מאומתים חי: {liveCount} · מתועדים: {docsCount} · נכשלו: {failedCount}. כשמנוע נופל המערכת עוברת אוטומטית למנוע הבא.
      </P>
      <Row>
        <Button small title={busy ? 'סורק מנועים…' : 'סרוק ובדוק חי עכשיו'} busy={busy} onPress={scan} />
        {lastScanAt ? <P dim>בדיקה אחרונה: {lastScanAt}</P> : null}
      </Row>
      <View style={{ gap: 8, marginTop: 6 }}>
        {ordered.map((e) => {
          const probe = results[e.id];
          const status: BuilderProofStatus = probe ? (probe.ok ? 'live_verified' : 'failed') : e.proofStatus;
          const badge = STATUS_BADGE[status];
          return (
            <View
              key={e.id}
              style={{
                borderWidth: 1,
                borderColor: C.border,
                borderRadius: 10,
                padding: 8,
                gap: 4,
              }}
            >
              <Row style={{ justifyContent: 'space-between' }}>
                <P style={{ fontWeight: '700' }}>{e.hebrewName} ({e.id})</P>
                <Badge text={badge.text} tone={badge.tone} />
              </Row>
              <P dim>{e.freeNoteHe} · מודל: {e.modelHint}{e.requiresKey ? ' · דורש מפתח' : ' · ללא מפתח'}</P>
              {probe && !probe.ok ? <P style={{ color: C.danger }}>{probe.hebrewStatus}</P> : null}
            </View>
          );
        })}
      </View>
    </Card>
  );
}
