export type TravelMode = 'driving' | 'walking' | 'cycling';

export type MapInfoLayerId = 'weather' | 'elevation' | 'transit' | 'wiki_places' | 'satellite_imagery';

export interface MapPlaceResult {
  name: string;
  lat: number;
  lon: number;
  source: 'nominatim' | 'overpass';
}

export interface MapRouteResult {
  distanceKm: number;
  durationMin: number;
  mode: TravelMode;
  provider: 'osrm';
  fallbackNavUrl: string;
}

export const UNIFIED_MAPS_ENGINE = {
  id: 'unified-osm-osrm',
  name: 'Unified Maps (OSM + OSRM + Overpass)',
  hebrewName: 'מפות מאוחד (ניווט ומקומות)',
  primaryCapabilities: ['places_search', 'geocoding', 'turn_by_turn_routing', 'nearby_pois'] as const,
  backgroundInfoLayers: [
    { id: 'weather', labelHe: 'מזג אוויר (שכבת מידע מאחור)' },
    { id: 'elevation', labelHe: 'גובה טופוגרפי (שכבת מידע מאחור)' },
    { id: 'transit', labelHe: 'תחבורה ציבורית (שכבת מידע מאחור)' },
    { id: 'wiki_places', labelHe: 'ערכי ויקיפדיה למקומות (שכבת מידע מאחור)' },
    { id: 'satellite_imagery', labelHe: 'תמונות לוויין (שכבת מידע מאחור)' },
  ] as { id: MapInfoLayerId; labelHe: string }[],
  endpoints: {
    search: 'https://nominatim.openstreetmap.org/search',
    route: 'https://router.project-osrm.org/route/v1',
    places: 'https://overpass-api.de/api/interpreter',
  },
  requiresKey: false,
  trulyFree: true,
  proofStatus: 'docs_verified' as const,
};

export function buildNavigationFallbackUrl(lat: number, lon: number, label = ''): string {
  const q = encodeURIComponent(label ? `${lat},${lon} (${label})` : `${lat},${lon}`);
  return `https://www.google.com/maps/dir/?api=1&destination=${q}`;
}

export async function searchPlaceUnified(
  query: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; places: MapPlaceResult[]; errorHe?: string }> {
  const q = query.trim();
  if (!q) return { ok: false, places: [], errorHe: 'נא להזין כתובת או שם מקום.' };
  try {
    const url = `${UNIFIED_MAPS_ENGINE.endpoints.search}?format=json&limit=5&q=${encodeURIComponent(q)}`;
    const r = await fetchFn(url, { headers: { 'User-Agent': 'SUPER-AGENT-Maps/1.0' } });
    if (r.status === 429) return { ok: false, places: [], errorHe: 'עומס בקשות בחיפוש מפות (429). נסה שוב בעוד רגע.' };
    if (r.status === 403) return { ok: false, places: [], errorHe: 'גישה לחיפוש מפות נחסמה (403).' };
    if (!r.ok) return { ok: false, places: [], errorHe: 'חיפוש המקום נכשל כרגע.' };
    const data = (await r.json()) as any[];
    const places: MapPlaceResult[] = (Array.isArray(data) ? data : []).map((x) => ({
      name: String(x.display_name ?? ''),
      lat: Number(x.lat),
      lon: Number(x.lon),
      source: 'nominatim' as const,
    })).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
    return { ok: true, places };
  } catch {
    return { ok: false, places: [], errorHe: 'אין חיבור לשירות המפות כרגע.' };
  }
}

export async function routeUnified(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number; label?: string },
  mode: TravelMode = 'driving',
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; route?: MapRouteResult; fallbackNavUrl: string; errorHe?: string }> {
  const fallbackNavUrl = buildNavigationFallbackUrl(to.lat, to.lon, to.label);
  const profile = mode === 'walking' ? 'foot' : mode === 'cycling' ? 'bike' : 'driving';
  try {
    const url = `${UNIFIED_MAPS_ENGINE.endpoints.route}/${profile}/${from.lon},${from.lat};${to.lon},${to.lat}?overview=false`;
    const r = await fetchFn(url);
    if (!r.ok) {
      return {
        ok: false,
        fallbackNavUrl,
        errorHe: r.status === 429 ? 'מגבלת קצב בניווט (429). נפתח קישור ניווט חלופי.' : 'חישוב המסלול נכשל כרגע. נפתח קישור ניווט חלופי.',
      };
    }
    const data = (await r.json()) as any;
    const first = data?.routes?.[0];
    if (!first) return { ok: false, fallbackNavUrl, errorHe: 'לא נמצא מסלול מתאים. ניתן לפתוח ניווט חיצוני.' };
    return {
      ok: true,
      fallbackNavUrl,
      route: {
        distanceKm: Math.round((Number(first.distance ?? 0) / 1000) * 10) / 10,
        durationMin: Math.round(Number(first.duration ?? 0) / 60),
        mode,
        provider: 'osrm',
        fallbackNavUrl,
      },
    };
  } catch {
    return { ok: false, fallbackNavUrl, errorHe: 'אין חיבור לשרת הניווט. ניתן לפתוח קישור ניווט חיצוני.' };
  }
}
