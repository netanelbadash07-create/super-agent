import React, { useMemo } from 'react';
import { View } from 'react-native';
import { Card, P, Badge, Row } from './kit';
import { computeHonestCounts, type HonestCountItem } from '../core/honestCounts';

/**
 * מציג מספרים כנים ונפרדים בקוד: בונים, יוצרים, עושים, מידע — ללא כפילויות.
 */
export function HonestCountsCard({ items }: { items: HonestCountItem[] }) {
  const r = useMemo(() => computeHonestCounts(items), [items]);

  return (
    <Card
      title="מספרים כנים (ללא כפילויות)"
      right={<Badge text={`סה״כ ייחודיים: ${r.totalUnique}`} tone="info" />}
    >
      <View style={{ gap: 6 }}>
        <Row style={{ justifyContent: 'space-between' }}><P>בונים (קוד ומוצרים)</P><Badge text={String(r.builders)} tone="good" /></Row>
        <Row style={{ justifyContent: 'space-between' }}><P>יוצרים (מדיה, קול, תוכן)</P><Badge text={String(r.creators)} tone="good" /></Row>
        <Row style={{ justifyContent: 'space-between' }}><P>עושים (פעולות, ניווט, טלפון)</P><Badge text={String(r.doers)} tone="good" /></Row>
        <Row style={{ justifyContent: 'space-between' }}><P>שכבות מידע (מאחור בלבד)</P><Badge text={String(r.info)} tone="neutral" /></Row>
      </View>
      <P dim style={{ marginTop: 6 }}>
        מאומתים חי: {r.liveVerified} · מתועדים: {r.docsVerified} · לא מאומתים / נכשלו: {r.failedOrUnverified}
      </P>
    </Card>
  );
}
