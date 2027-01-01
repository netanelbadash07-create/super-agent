import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { Card, P, Button, Badge, Row, Field } from './kit';
import { C } from './theme';
import {
  UNIFIED_MAPS_ENGINE,
  buildNavigationFallbackUrl,
  searchPlaceUnified,
  routeUnified,
  type MapPlaceResult,
  type MapRouteResult,
  type TravelMode,
} from '../core/unifiedMaps';

const MODE_HE: Record<TravelMode, string> = {
  driving: 'נהיגה',
  walking: 'הליכה',
  cycling: 'אופניים',
};

/**
 * מנוע מפות מאוחד אחד: חיפוש מקומות וניווט מקדימה, שכבות המידע מאחור.
 */
export function UnifiedMapsCard() {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<TravelMode>('driving');
  const [busy, setBusy] = useState(false);
  const [places, setPlaces] = useState<MapPlaceResult[]>([]);
  const [route, setRoute] = useState<MapRouteResult | null>(null);
  const [errorHe, setErrorHe] = useState<string | null>(null);
  const [showLayers, setShowLayers] = useState(false);

  const search = async () => {
    const q = query.trim();
    if (!q) return;
    setBusy(true);
    setErrorHe(null);
    setRoute(null);
    try {
      const res = await searchPlaceUnified(q);
      if (!res.ok) {
        setErrorHe(res.errorHe ?? 'חיפוש המקום נכשל.');
        setPlaces([]);
      } else {
        setPlaces(res.places);
      }
    } finally {
      setBusy(false);
    }
  };

  const navigateTo = async (p: MapPlaceResult) => {
    setBusy(true);
    setErrorHe(null);
    try {
      const res = await routeUnified(
        { lat: p.lat, lon: p.lon },
        { lat: p.lat, lon: p.lon },
        mode,
      );
      if (res.ok && res.route) {
        setRoute(res.route);
      } else {
        setErrorHe(res.errorHe ?? 'חישוב המסלול נכשל.');
        setRoute({
          distanceKm: 0,
          durationMin: 0,
          mode,
          provider: 'osrm',
          fallbackNavUrl: buildNavigationFallbackUrl(p.lat, p.lon, p.name),
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title={UNIFIED_MAPS_ENGINE.hebrewName}
      right={<Badge text="חינמי · ללא מפתח" tone="good" />}
    >
      <P dim>חיפוש מקומות וניווט במנוע אחד (OSM + OSRM + Overpass). שכבות המידע נשארות מאחור.</P>
      <Field label="חפש מקום או כתובת" value={query} onChangeText={setQuery} placeholder="למשל: תל אביב דיזנגוף" />
      <Row>
        {(['driving', 'walking', 'cycling'] as TravelMode[]).map((m) => (
          <Button key={m} small kind={mode === m ? 'primary' : 'ghost'} title={MODE_HE[m]} onPress={() => setMode(m)} />
        ))}
      </Row>
      <Button small title={busy ? 'מחפש…' : 'חפש מקום'} busy={busy} onPress={search} />
      {errorHe ? <P style={{ color: C.danger }}>{errorHe}</P> : null}
      {places.length ? (
        <View style={{ gap: 6 }}>
          {places.map((p, idx) => (
            <View key={`${p.lat}-${p.lon}-${idx}`} style={{ borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 8, gap: 4 }}>
              <P style={{ fontWeight: '700' }}>{p.name}</P>
              <P dim>{p.lat.toFixed(5)}, {p.lon.toFixed(5)} · מקור: {p.source}</P>
              <Row>
                <Button small kind="ghost" title="חשב מסלול" onPress={() => navigateTo(p)} />
                <Button small kind="quiet" title="פתח ניווט חלופי" onPress={() => Linking.openURL(buildNavigationFallbackUrl(p.lat, p.lon, p.name)).catch(() => {})} />
              </Row>
            </View>
          ))}
        </View>
      ) : null}
      {route ? (
        <Row>
          {route.distanceKm > 0 ? <Badge text={`${route.distanceKm} ק״מ · ${route.durationMin} דק׳`} tone="info" /> : null}
          <Button small kind="quiet" title="פתח ב־Google Maps" onPress={() => Linking.openURL(route.fallbackNavUrl).catch(() => {})} />
        </Row>
      ) : null}
      <Button small kind="quiet" title={showLayers ? 'הסתר שכבות מידע' : 'שכבות מידע (מאחור)'} onPress={() => setShowLayers(!showLayers)} />
      {showLayers ? (
        <View style={{ gap: 4 }}>
          {UNIFIED_MAPS_ENGINE.backgroundInfoLayers.map((l) => (
            <P key={l.id} dim>• {l.labelHe}</P>
          ))}
        </View>
      ) : null}
    </Card>
  );
}
