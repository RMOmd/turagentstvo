import { getAppDb } from '@/lib/db';
import { estimateGeoMetrics } from '@/lib/geo';
import { computeWeightedFinalScore } from '@/lib/rating';
import { cleanText } from '@/lib/text-clean';
import { WorldRegion } from '@/types/travel';

export interface NuiteeHotelRaw {
  id: string;
  name: string;
  city?: string;
  country?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  stars?: number;
  main_photo?: string;
  hotelDescription?: string;
  rating?: number;
  reviewCount?: number;
}

export interface NuiteeSyncOptions {
  countryCode?: string;
  city?: string;
  limit?: number;
  staleDays?: number;
  dryRun?: boolean;
  useOverpass?: boolean;
}

export interface NuiteeSyncResult {
  mcp_ok: boolean;
  mcp_status?: number;
  fetched: number;
  inserted: number;
  updated: number;
  skipped_fresh: number;
  errors: string[];
  hotels: { id: number; nuitee_hotel_id: string; name: string; final_score_10: number | null }[];
}

const COUNTRY_META: Record<string, { name: string; region: WorldRegion }> = {
  ES: { name: 'Испания', region: 'Europe' },
  IT: { name: 'Италия', region: 'Europe' },
  FR: { name: 'Франция', region: 'Europe' },
  GR: { name: 'Греция', region: 'Europe' },
  CY: { name: 'Кипр', region: 'Europe' },
  TR: { name: 'Турция', region: 'Europe' },
  BG: { name: 'Болгария', region: 'Europe' },
  ME: { name: 'Черногория', region: 'Europe' },
  HR: { name: 'Хорватия', region: 'Europe' },
  SI: { name: 'Словения', region: 'Europe' },
  EG: { name: 'Египет', region: 'Africa' },
  TN: { name: 'Тунис', region: 'Africa' },
  TZ: { name: 'Танзания', region: 'Africa' },
  AE: { name: 'ОАЭ', region: 'Middle East' },
  TH: { name: 'Таиланд', region: 'Asia' },
  VN: { name: 'Вьетнам', region: 'Asia' },
  MV: { name: 'Мальдивы', region: 'Asia' },
  ID: { name: 'Индонезия', region: 'Asia' },
  LK: { name: 'Шри-Ланка', region: 'Asia' },
  DO: { name: 'Доминикана', region: 'Americas' },
  MX: { name: 'Мексика', region: 'Americas' },
};

export function getNuiteeConfig() {
  return {
    apiKey: process.env.NUITEE_API_KEY || process.env['nuitee.com_api_key'] || '',
    mcpUrl: process.env.NUITEE_MCP_URL || process.env['nuitee.com_mcp'] || '',
  };
}

export async function pingNuiteeMcp(): Promise<{ ok: boolean; status?: number; error?: string }> {
  const { mcpUrl } = getNuiteeConfig();
  if (!mcpUrl) return { ok: false, error: 'NUITEE_MCP_URL not set' };
  try {
    const res = await fetch(mcpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'aeroroute-webapp', version: '2.0' },
        },
      }),
      signal: AbortSignal.timeout(8_000),
    });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function fetchNuiteeHotelsApi(opts: {
  countryCode: string;
  city?: string;
  limit?: number;
}): Promise<NuiteeHotelRaw[]> {
  const { apiKey } = getNuiteeConfig();
  if (!apiKey) throw new Error('NUITEE_API_KEY is not configured');

  const url = new URL('https://api.liteapi.travel/v3.0/data/hotels');
  url.searchParams.set('countryCode', opts.countryCode.toUpperCase());
  if (opts.city) url.searchParams.set('cityName', opts.city);
  url.searchParams.set('limit', String(opts.limit ?? 10));

  const res = await fetch(url.toString(), {
    headers: { 'X-API-Key': apiKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Nuitée API HTTP ${res.status}`);
  }
  const json = (await res.json()) as { data?: NuiteeHotelRaw[] };
  return json.data ?? [];
}

/**
 * Инкрементальный UPSERT отелей из Nuitée API без дублей:
 * - Ключ: nuitee_hotel_id или нормализованный slug / (country, city, name)
 * - Пропуск свежих записей (--stale-days)
 * - Пересчёт гео-метрик и логарифмического рейтинга final_score_10
 */
export async function syncHotelsFromNuitee(opts: NuiteeSyncOptions = {}): Promise<NuiteeSyncResult> {
  const countryCode = (opts.countryCode || 'ES').toUpperCase();
  const limit = Math.min(Math.max(opts.limit ?? 10, 1), 100);
  const staleDays = opts.staleDays ?? 7;
  const staleCutoff = new Date(Date.now() - staleDays * 86_400_000).toISOString();
  const now = new Date().toISOString();

  const mcpPing = await pingNuiteeMcp();
  const errors: string[] = [];
  let rawHotels: NuiteeHotelRaw[] = [];
  try {
    rawHotels = await fetchNuiteeHotelsApi({ countryCode, city: opts.city, limit });
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
  }

  const result: NuiteeSyncResult = {
    mcp_ok: mcpPing.ok,
    mcp_status: mcpPing.status,
    fetched: rawHotels.length,
    inserted: 0,
    updated: 0,
    skipped_fresh: 0,
    errors,
    hotels: [],
  };

  if (rawHotels.length === 0) return result;

  const db = await getAppDb();
  const meta = COUNTRY_META[countryCode] ?? { name: countryCode, region: 'Europe' as WorldRegion };

  for (const nh of rawHotels) {
    const cleanName = cleanText(nh.name);
    const cleanCity = cleanText(nh.city || opts.city || meta.name);
    if (!cleanName) continue;

    const existing = await db.get<{
      id: number;
      google_score: number | null;
      google_reviews_count: number | null;
      tripadvisor_score: number | null;
      tripadvisor_reviews_count: number | null;
      tophotels_score: number | null;
      tophotels_reviews_count: number | null;
      updated_at: string;
    }>(
      `SELECT id, google_score, google_reviews_count, tripadvisor_score, tripadvisor_reviews_count,
              tophotels_score, tophotels_reviews_count, updated_at
       FROM hotels
       WHERE nuitee_hotel_id = ?
          OR (country_code = ? AND LOWER(city) = LOWER(?) AND LOWER(name) = LOWER(?))
       LIMIT 1`,
      [nh.id, countryCode, cleanCity, cleanName]
    );

    if (existing && existing.updated_at > staleCutoff) {
      result.skipped_fresh++;
      continue;
    }

    const weighted = computeWeightedFinalScore([
      {
        source: 'Google',
        score: existing?.google_score ?? nh.rating ?? null,
        reviewsCount: existing?.google_reviews_count || nh.reviewCount || (nh.rating ? 120 : 0),
      },
      {
        source: 'TripAdvisor',
        score: existing?.tripadvisor_score ?? null,
        reviewsCount: existing?.tripadvisor_reviews_count ?? 0,
      },
      {
        source: 'TopHotels',
        score: existing?.tophotels_score ?? null,
        reviewsCount: existing?.tophotels_reviews_count ?? 0,
      },
    ]);

    if (opts.dryRun) {
      result.hotels.push({
        id: existing?.id ?? 0,
        nuitee_hotel_id: nh.id,
        name: cleanName,
        final_score_10: weighted.final_score_10,
      });
      continue;
    }

    const lat = Number(nh.latitude || 0);
    const lng = Number(nh.longitude || 0);
    const geo = await estimateGeoMetrics(lat, lng, cleanCity, opts.useOverpass);
    const cleanDesc = cleanText(nh.hotelDescription);
    const stars = Math.min(5, Math.max(1, Number(nh.stars || 4)));

    if (existing) {
      await db.run(
        `UPDATE hotels SET
          nuitee_hotel_id = ?,
          lat = CASE WHEN ? != 0 THEN ? ELSE lat END,
          lng = CASE WHEN ? != 0 THEN ? ELSE lng END,
          image_url = COALESCE(?, image_url),
          full_description = COALESCE(full_description, ?),
          final_score_10 = COALESCE(?, final_score_10, overall_score),
          total_reviews = CASE WHEN ? > 0 THEN ? ELSE total_reviews END,
          updated_at = ?
        WHERE id = ?`,
        [
          nh.id,
          lat,
          lat,
          lng,
          lng,
          nh.main_photo || null,
          cleanDesc || null,
          weighted.final_score_10,
          weighted.total_reviews,
          weighted.total_reviews,
          now,
          existing.id,
        ]
      );

      await db.run(
        `INSERT INTO hotel_source_sync (hotel_id, source, hotel_external_id, last_synced_at, sync_status)
         VALUES (?, 'nuitee', ?, ?, 'ok')
         ON CONFLICT(hotel_id, source) DO UPDATE SET
           hotel_external_id = excluded.hotel_external_id,
           last_synced_at = excluded.last_synced_at,
           sync_status = 'ok'`,
        [existing.id, nh.id, now]
      );

      result.updated++;
      result.hotels.push({
        id: existing.id,
        nuitee_hotel_id: nh.id,
        name: cleanName,
        final_score_10: weighted.final_score_10,
      });
    } else {
      const slug = `${countryCode.toLowerCase()}-nu-${nh.id}`;
      const score = weighted.final_score_10 ?? 8.5;
      const summary = {
        pitch: cleanDesc ? cleanDesc.slice(0, 220) : `${cleanName} (${stars}★) — ${cleanCity}, ${meta.name}.`,
        food_note: `Питание по стандарту ${stars}★.`,
        beach_note: `Курорт / город ${cleanCity}.`,
        surroundings_note: cleanText(nh.address) || `${cleanCity}, ${meta.name}.`,
        honest_cons: 'Уточняйте категорию номера перед бронированием.',
      };

      const ins = await db.run(
        `INSERT INTO hotels (
          slug, nuitee_hotel_id, name, country, country_code, region, city, stars, price_tier,
          base_price_night_rub, lat, lng, beach_surface, vibe_tags,
          food_score, beach_score, sea_distance_m, history_distance_km,
          kids_score, quiet_score, overall_score, final_score_10, total_reviews,
          agent_summary, image_url, full_description, needs_rescore, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        ON CONFLICT(slug) DO UPDATE SET
          nuitee_hotel_id = excluded.nuitee_hotel_id,
          image_url = COALESCE(excluded.image_url, hotels.image_url),
          final_score_10 = COALESCE(excluded.final_score_10, hotels.final_score_10),
          updated_at = excluded.updated_at`,
        [
          slug,
          nh.id,
          cleanName,
          meta.name,
          countryCode,
          meta.region,
          cleanCity,
          stars,
          stars >= 5 ? 'luxury' : stars === 4 ? 'premium' : 'mid',
          stars >= 5 ? 36000 : stars === 4 ? 24000 : 17500,
          lat,
          lng,
          meta.region === 'Europe' ? 'none' : 'sand',
          JSON.stringify(meta.region === 'Europe' ? ['sightseeing', 'city_event'] : ['beach', 'family']),
          8.4,
          meta.region === 'Europe' ? 7.8 : 8.6,
          geo.sea_distance_m,
          geo.history_distance_km,
          8.0,
          8.2,
          score,
          score,
          weighted.total_reviews,
          JSON.stringify(summary),
          nh.main_photo || null,
          cleanDesc || null,
          now,
        ]
      );

      const newId = Number(ins.lastInsertRowid);
      if (newId > 0) {
        await db.run(
          `INSERT INTO hotel_source_sync (hotel_id, source, hotel_external_id, last_synced_at, sync_status)
           VALUES (?, 'nuitee', ?, ?, 'ok')
           ON CONFLICT(hotel_id, source) DO UPDATE SET
             hotel_external_id = excluded.hotel_external_id,
             last_synced_at = excluded.last_synced_at,
             sync_status = 'ok'`,
          [newId, nh.id, now]
        );
      }

      result.inserted++;
      result.hotels.push({
        id: newId,
        nuitee_hotel_id: nh.id,
        name: cleanName,
        final_score_10: score,
      });
    }
  }

  return result;
}
