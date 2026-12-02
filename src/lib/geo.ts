/**
 * Формула гаверсинусов: расстояние по сфере между двумя точками (в км).
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface GeoMetricsResult {
  sea_distance_m: number;
  history_distance_km: number;
  source: 'overpass' | 'heuristic';
}

const CITY_CENTERS: Record<string, [number, number]> = {
  Barcelona: [41.3874, 2.1686],
  Madrid: [40.4168, -3.7038],
  Rome: [41.8902, 12.4922],
  Рим: [41.8902, 12.4922],
  Milano: [45.4642, 9.19],
  Paris: [48.8566, 2.3522],
  'District 9': [48.8769, 2.3372],
  Athens: [37.9715, 23.7257],
  Venice: [45.4342, 12.3388],
  Rimini: [44.0609, 12.5656],
};

/**
 * Вычисляет гео-метрики отеля (близость к морю / историческому центру) по координатам
 * через Overpass API или локальную опорную базу центров городов.
 */
export async function estimateGeoMetrics(
  lat: number,
  lng: number,
  city?: string,
  useOverpass = false
): Promise<GeoMetricsResult> {
  const centerCoords = city ? CITY_CENTERS[city] : undefined;
  const historyKm = centerCoords
    ? Math.round(haversineKm(lat, lng, centerCoords[0], centerCoords[1]) * 10) / 10
    : 3.5;

  if (!useOverpass || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { sea_distance_m: 350, history_distance_km: historyKm, source: 'heuristic' };
  }

  try {
    const query = `[out:json][timeout:6];(way["natural"="coastline"](around:5000,${lat},${lng}););out center 1;`;
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(6_000),
    });
    if (res.ok) {
      const json = (await res.json()) as { elements?: { center?: { lat: number; lon: number } }[] };
      const first = json.elements?.[0]?.center;
      if (first) {
        const seaM = Math.max(20, Math.round(haversineKm(lat, lng, first.lat, first.lon) * 1000));
        return { sea_distance_m: seaM, history_distance_km: historyKm, source: 'overpass' };
      }
    }
  } catch {
    // Fallback на эвристику без падения синхронизации
  }

  return { sea_distance_m: 350, history_distance_km: historyKm, source: 'heuristic' };
}
