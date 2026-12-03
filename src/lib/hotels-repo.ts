import { getAppDb } from './db';
import { ensureSeeded } from './seed';
import { attachNearestEvents } from './events-repo';
import { CountryInfo, Hotel, HotelSearchParams } from '@/types/travel';

function mapCountry(row: Record<string, unknown>): CountryInfo {
  return {
    code: String(row.code),
    name: String(row.name),
    region: row.region as CountryInfo['region'],
    capital: String(row.capital),
    best_season: String(row.best_season),
    visa_info: String(row.visa_info),
    avg_flight_hours: Number(row.avg_flight_hours),
    avg_price_per_week_rub: Number(row.avg_price_per_week_rub),
    vibe_tags: JSON.parse(String(row.vibe_tags)),
    description: String(row.description),
    monthly_prices: JSON.parse(String(row.monthly_prices)),
  };
}

function mapHotel(row: Record<string, unknown>): Hotel {
  const overall = Number(row.overall_score);
  const finalScore =
    row.final_score_10 !== null && row.final_score_10 !== undefined
      ? Number(row.final_score_10)
      : overall;

  return {
    id: Number(row.id),
    slug: String(row.slug),
    nuitee_hotel_id: row.nuitee_hotel_id ? String(row.nuitee_hotel_id) : null,
    name: String(row.name),
    country: String(row.country),
    country_code: String(row.country_code),
    region: row.region as Hotel['region'],
    city: String(row.city),
    stars: Number(row.stars),
    price_tier: row.price_tier as Hotel['price_tier'],
    base_price_night_rub: Number(row.base_price_night_rub),
    lat: Number(row.lat),
    lng: Number(row.lng),
    beach_surface: row.beach_surface as Hotel['beach_surface'],
    vibe_tags: JSON.parse(String(row.vibe_tags)),
    food_score: Number(row.food_score),
    beach_score: Number(row.beach_score),
    sea_distance_m: Number(row.sea_distance_m),
    history_distance_km: Number(row.history_distance_km),
    kids_score: Number(row.kids_score),
    quiet_score: Number(row.quiet_score),
    overall_score: overall,
    final_score_10: finalScore,
    total_reviews: Number(row.total_reviews || 0),
    google_reviews_count: Number(row.google_reviews_count || 0),
    tripadvisor_reviews_count: Number(row.tripadvisor_reviews_count || 0),
    tophotels_reviews_count: Number(row.tophotels_reviews_count || 0),
    tophotels_score:
      row.tophotels_score !== null && row.tophotels_score !== undefined ? Number(row.tophotels_score) : null,
    tripadvisor_score:
      row.tripadvisor_score !== null && row.tripadvisor_score !== undefined ? Number(row.tripadvisor_score) : null,
    google_score:
      row.google_score !== null && row.google_score !== undefined ? Number(row.google_score) : null,
    tophotels_id: row.tophotels_id ? String(row.tophotels_id) : null,
    tripadvisor_url: row.tripadvisor_url ? String(row.tripadvisor_url) : null,
    google_url: row.google_url ? String(row.google_url) : null,
    agent_summary: JSON.parse(String(row.agent_summary)),
    image_url: row.image_url ? String(row.image_url) : null,
    full_description: row.full_description ? String(row.full_description) : null,
    full_description_ru: row.full_description_ru ? String(row.full_description_ru) : null,
    full_description_ro: row.full_description_ro ? String(row.full_description_ro) : null,
    full_description_en: row.full_description_en ? String(row.full_description_en) : null,
    pitch_ru: row.pitch_ru ? String(row.pitch_ru) : null,
    pitch_ro: row.pitch_ro ? String(row.pitch_ro) : null,
    pitch_en: row.pitch_en ? String(row.pitch_en) : null,
    needs_rescore: Number(row.needs_rescore),
    status: row.status === 'draft' ? 'draft' : 'published',
    data_quality: row.data_quality ? String(row.data_quality) : 'complete',
    is_closed: Number(row.is_closed || 0),
    closed_reason: row.closed_reason ? String(row.closed_reason) : null,
    updated_at: String(row.updated_at),
  };
}

export async function getAllCountries(): Promise<CountryInfo[]> {
  await ensureSeeded();
  const db = await getAppDb();
  const rows = await db.query<Record<string, unknown>>('SELECT * FROM countries ORDER BY name ASC');
  return rows.map(mapCountry);
}

const CITY_MATCH_SYNONYMS: Record<string, string[]> = {
  milan: ['Milano', 'Milan', 'Милан'],
  milano: ['Milano', 'Milan', 'Милан'],
  милан: ['Milano', 'Milan', 'Милан'],
  rome: ['Rome', 'Рим'],
  рим: ['Rome', 'Рим'],
  paris: ['Paris', 'District 9', 'Париж'],
  париж: ['Paris', 'District 9', 'Париж'],
  barcelona: ['Barcelona', 'Барселона'],
  барселона: ['Barcelona', 'Барселона'],
  madrid: ['Madrid', 'Мадрид'],
  мадрид: ['Madrid', 'Мадрид'],
  athens: ['Athens', 'Афины'],
  афины: ['Athens', 'Афины'],
  venice: ['Venice', 'Венеция'],
  венеция: ['Venice', 'Венеция'],
  rimini: ['Rimini', 'Marina Centro', 'Римини'],
  римини: ['Rimini', 'Marina Centro', 'Римини'],
  antalya: ['Antalya', 'Анталья', 'Анталия', 'Lara', 'Kundu'],
  анталья: ['Antalya', 'Анталья', 'Анталия', 'Lara', 'Kundu'],
  анталия: ['Antalya', 'Анталья', 'Анталия', 'Lara', 'Kundu'],
  alanya: ['Alanya', 'Аланья', 'Алания'],
  аланья: ['Alanya', 'Аланья', 'Алания'],
  kemer: ['Kemer', 'Кемер', 'Tekirova', 'Goynuk', 'Beldibi', 'Kiris'],
  кемер: ['Kemer', 'Кемер', 'Tekirova', 'Goynuk', 'Beldibi', 'Kiris'],
  belek: ['Belek', 'Белек', 'Kadriye', 'Bogazkent'],
  белек: ['Belek', 'Белек', 'Kadriye', 'Bogazkent'],
  side: ['Side', 'Сиде', 'Manavgat', 'Kumkoy', 'Evrenseki', 'Colakli'],
  сиде: ['Side', 'Сиде', 'Manavgat', 'Kumkoy', 'Evrenseki', 'Colakli'],
  marmaris: ['Marmaris', 'Мармарис', 'Icmeler'],
  мармарис: ['Marmaris', 'Мармарис', 'Icmeler'],
  bodrum: ['Bodrum', 'Бодрум'],
  бодрум: ['Bodrum', 'Бодрум'],
  sharm: ['Sharm', 'Шарм'],
  'шарм-эш-шейх': ['Шарм-эш-Шейх', 'Sharm El Sheikh', 'Sharm'],
  hurghada: ['Hurghada', 'Хургада'],
  хургада: ['Hurghada', 'Хургада'],
  crete: ['Крит', 'Crete', 'Heraklion', 'Chania', 'Rethymno', 'Lassithi', 'Hersonissos', 'Elounda', 'Agios Nikolaos'],
  крит: ['Крит', 'Crete', 'Heraklion', 'Chania', 'Rethymno', 'Lassithi', 'Hersonissos', 'Elounda', 'Agios Nikolaos'],
  rhodes: ['Родос', 'Rhodes', 'Kalathos', 'Faliraki', 'Lindos', 'Ixia'],
  родос: ['Родос', 'Rhodes', 'Kalathos', 'Faliraki', 'Lindos', 'Ixia'],
  limassol: ['Лимасол', 'Лимассол', 'Limassol'],
  лимасол: ['Лимасол', 'Лимассол', 'Limassol'],
  paphos: ['Пафос', 'Paphos'],
  пафос: ['Пафос', 'Paphos'],
  budva: ['Budva', 'Будва', 'Becici'],
  будва: ['Budva', 'Будва', 'Becici'],
  dubai: ['Dubai', 'Дубай'],
  дубай: ['Dubai', 'Дубай'],
  phuket: ['Пхукет', 'Phuket'],
  пхукет: ['Пхукет', 'Phuket'],
  samui: ['Самуи', 'Samui', 'Koh Samui'],
  самуи: ['Самуи', 'Samui', 'Koh Samui'],
  hammamet: ['Hammamet', 'Хаммамет'],
  хаммамет: ['Hammamet', 'Хаммамет'],
  djerba: ['Djerba', 'Джерба'],
  джерба: ['Djerba', 'Джерба'],
  sousse: ['Sousse', 'Сусс'],
  сусс: ['Sousse', 'Сусс'],
};

const PUBLIC_HOTEL_VISIBILITY_SQL =
  "(is_closed IS NULL OR is_closed = 0) AND (status IS NULL OR status = 'published')";

const HOTEL_SELECT_SQL = `SELECT *,
  (SELECT hotel_external_id FROM hotel_source_sync WHERE hotel_id = hotels.id AND source = 'tophotels' LIMIT 1) as tophotels_id,
  (SELECT COALESCE(source_url, CASE WHEN hotel_external_id LIKE 'http%' THEN hotel_external_id ELSE NULL END) FROM hotel_source_sync WHERE hotel_id = hotels.id AND source = 'tripadvisor' LIMIT 1) as tripadvisor_url,
  (SELECT COALESCE(source_url, CASE WHEN hotel_external_id LIKE 'http%' THEN hotel_external_id ELSE NULL END) FROM hotel_source_sync WHERE hotel_id = hotels.id AND source = 'google' LIMIT 1) as google_url
  FROM hotels`;

function expandCityTerms(city: string): string[] {
  const key = city.trim().toLowerCase();
  const list = CITY_MATCH_SYNONYMS[key];
  if (list && list.length > 0) return list;
  const trimmed = city.trim();
  const cap = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return Array.from(new Set([trimmed, cap]));
}

const ALLOWED_SORT_COLUMNS = new Set([
  'overall_score',
  'final_score_10',
  'total_reviews',
  'food_score',
  'beach_score',
  'sea_distance_m',
  'history_distance_km',
  'kids_score',
  'quiet_score',
  'stars',
  'base_price_night_rub',
]);

export async function getHotelById(id: number, opts?: { includeDrafts?: boolean }): Promise<Hotel | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  await ensureSeeded();
  const db = await getAppDb();
  const visibility = opts?.includeDrafts ? '(is_closed IS NULL OR is_closed = 0)' : PUBLIC_HOTEL_VISIBILITY_SQL;
  const row = await db.get<Record<string, unknown>>(
    `${HOTEL_SELECT_SQL} WHERE id = ? AND ${visibility} LIMIT 1`,
    [id]
  );
  return row ? mapHotel(row) : null;
}

export async function getHotelsByIds(ids: number[], opts?: { includeDrafts?: boolean }): Promise<Hotel[]> {
  const cleanIds = Array.from(new Set(ids.filter((id) => Number.isInteger(id) && id > 0))).slice(0, 50);
  if (cleanIds.length === 0) return [];
  await ensureSeeded();
  const db = await getAppDb();
  const visibility = opts?.includeDrafts ? '(is_closed IS NULL OR is_closed = 0)' : PUBLIC_HOTEL_VISIBILITY_SQL;
  const placeholders = cleanIds.map(() => '?').join(', ');
  const rows = await db.query<Record<string, unknown>>(
    `${HOTEL_SELECT_SQL} WHERE id IN (${placeholders}) AND ${visibility}`,
    cleanIds
  );
  const byId = new Map<number, Hotel>();
  for (const r of rows) {
    const mapped = mapHotel(r);
    byId.set(mapped.id, mapped);
  }
  return cleanIds.map((id) => byId.get(id)).filter((h): h is Hotel => Boolean(h));
}

export async function getAvailableCities(
  countries?: string[]
): Promise<Array<{ country: string; city: string; count: number }>> {
  await ensureSeeded();
  const db = await getAppDb();
  const cleanCountries = (countries ?? []).map((c) => c.trim()).filter(Boolean);
  if (cleanCountries.length > 0) {
    const placeholders = cleanCountries.map(() => '?').join(', ');
    return db.query<{ country: string; city: string; count: number }>(
      `SELECT country, city, COUNT(*) as count
       FROM hotels
       WHERE ${PUBLIC_HOTEL_VISIBILITY_SQL} AND country IN (${placeholders})
       GROUP BY country, city
       ORDER BY count DESC, city ASC`,
      cleanCountries
    );
  }
  return db.query<{ country: string; city: string; count: number }>(
    `SELECT country, city, COUNT(*) as count
     FROM hotels
     WHERE ${PUBLIC_HOTEL_VISIBILITY_SQL}
     GROUP BY country, city
     ORDER BY count DESC, city ASC`
  );
}

export async function searchHotels(params: HotelSearchParams = {}): Promise<Hotel[]> {
  await ensureSeeded();
  const db = await getAppDb();

  const where: string[] = [
    params.include_drafts ? '(is_closed IS NULL OR is_closed = 0)' : PUBLIC_HOTEL_VISIBILITY_SQL,
  ];
  const values: (string | number)[] = [];

  if (params.q) {
    where.push('(LOWER(name) LIKE LOWER(?) OR LOWER(city) LIKE LOWER(?) OR LOWER(country) LIKE LOWER(?))');
    values.push(`%${params.q}%`, `%${params.q}%`, `%${params.q}%`);
  }
  if (params.countries && params.countries.length > 0) {
    const clean = Array.from(new Set(params.countries.map((c) => c.trim()).filter(Boolean)));
    if (clean.length > 0) {
      const ors = clean.map(() => '(country = ? OR UPPER(country_code) = UPPER(?))');
      where.push(`(${ors.join(' OR ')})`);
      for (const c of clean) values.push(c, c);
    }
  } else if (params.country) {
    where.push('(country = ? OR UPPER(country_code) = UPPER(?))');
    values.push(params.country, params.country);
  }
  if (params.cities && params.cities.length > 0) {
    const terms = Array.from(new Set(params.cities.flatMap((c) => expandCityTerms(c))));
    if (terms.length > 0) {
      where.push(`(${terms.map(() => 'LOWER(city) LIKE LOWER(?)').join(' OR ')})`);
      for (const s of terms) values.push(`%${s}%`);
    }
  } else if (params.city) {
    const syms = expandCityTerms(params.city);
    where.push(`(${syms.map(() => 'LOWER(city) LIKE LOWER(?)').join(' OR ')})`);
    for (const s of syms) values.push(`%${s}%`);
  }
  if (params.region) {
    where.push('LOWER(region) = LOWER(?)');
    values.push(params.region);
  }
  if (params.beach_surface) {
    where.push('beach_surface = ?');
    values.push(params.beach_surface);
  }
  if (params.price_tier) {
    where.push('price_tier = ?');
    values.push(params.price_tier);
  }
  if (params.max_sea_distance_m !== undefined) {
    where.push('sea_distance_m <= ?');
    values.push(params.max_sea_distance_m);
  }
  if (params.max_history_distance_km !== undefined) {
    where.push('history_distance_km <= ?');
    values.push(params.max_history_distance_km);
  }
  if (params.max_price_night_rub !== undefined) {
    where.push('base_price_night_rub <= ?');
    values.push(params.max_price_night_rub);
  }
  if (params.min_food_score !== undefined) {
    where.push('food_score >= ?');
    values.push(params.min_food_score);
  }
  if (params.min_quiet_score !== undefined) {
    where.push('quiet_score >= ?');
    values.push(params.min_quiet_score);
  }
  if (params.min_kids_score !== undefined) {
    where.push('kids_score >= ?');
    values.push(params.min_kids_score);
  }
  if (params.min_score !== undefined) {
    where.push('COALESCE(final_score_10, overall_score) >= ?');
    values.push(params.min_score);
  }
  if (params.min_stars !== undefined) {
    where.push('stars >= ?');
    values.push(params.min_stars);
  }
  if (params.no_visa) {
    where.push(
      `EXISTS (SELECT 1 FROM countries c WHERE c.name = hotels.country AND (c.visa_info LIKE '%Без виз%' OR c.visa_info LIKE '%без виз%'))`
    );
  }
  if (params.has_heated_pool) {
    where.push(
      `(LOWER(full_description) LIKE LOWER('%подогрев%') OR LOWER(full_description) LIKE LOWER('%heated%') OR LOWER(full_description_ru) LIKE LOWER('%подогрев%'))`
    );
  }
  if (params.vibes && params.vibes.length > 0) {
    const cleanVibes = Array.from(new Set(params.vibes.map((v) => v.trim()).filter(Boolean)));
    if (cleanVibes.length > 0) {
      where.push(`(${cleanVibes.map(() => 'vibe_tags LIKE ?').join(' OR ')})`);
      for (const v of cleanVibes) values.push(`%"${v}"%`);
    }
  } else if (params.vibe) {
    where.push('vibe_tags LIKE ?');
    values.push(`%"${params.vibe}"%`);
  }
  if (params.only_verified) {
    where.push('needs_rescore = 0 AND (tophotels_score IS NOT NULL OR tripadvisor_score IS NOT NULL OR google_score IS NOT NULL)');
  }
  if (params.only_unrated) {
    where.push('(needs_rescore = 1 OR (tophotels_score IS NULL AND tripadvisor_score IS NULL AND google_score IS NULL))');
  }
  if (params.exclude_ids && params.exclude_ids.length > 0) {
    const cleanExcl = Array.from(new Set(params.exclude_ids.filter((id) => Number.isInteger(id) && id > 0))).slice(0, 300);
    if (cleanExcl.length > 0) {
      where.push(`id NOT IN (${cleanExcl.map(() => '?').join(', ')})`);
      values.push(...cleanExcl);
    }
  }

  const sqlSortCol =
    params.sort_by && ALLOWED_SORT_COLUMNS.has(params.sort_by)
      ? params.sort_by
      : 'overall_score';

  const defaultDir =
    sqlSortCol === 'sea_distance_m' || sqlSortCol === 'history_distance_km' || sqlSortCol === 'base_price_night_rub'
      ? 'ASC'
      : 'DESC';
  const sortDir = params.sort_dir ? (params.sort_dir.toUpperCase() === 'ASC' ? 'ASC' : 'DESC') : defaultDir;

  const isEventSort = params.sort_by === 'event_distance_km' || Boolean(params.near_events);
  const requestedLimit = Math.min(Math.max(params.limit ?? 5000, 1), 5000);
  const offset = Math.max(0, Math.floor(params.offset ?? 0));
  const sqlLimit = isEventSort ? 5000 : requestedLimit;
  const sqlOffset = isEventSort ? 0 : offset;
  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const orderClause =
    sqlSortCol === 'overall_score' || sqlSortCol === 'final_score_10'
      ? `ORDER BY ${sqlSortCol} ${sortDir}`
      : `ORDER BY ${sqlSortCol} ${sortDir}, overall_score DESC`;

  const sql = `${HOTEL_SELECT_SQL} ${whereClause} ${orderClause} LIMIT ? OFFSET ?`;

  const rows = await db.query<Record<string, unknown>>(sql, [...values, sqlLimit, sqlOffset]);
  let hotels = rows.map(mapHotel);

  // Привязываем ближайшие пересекающиеся события Европы по датам поездки
  hotels = await attachNearestEvents(hotels, params.date_from, params.date_to);

  if (params.near_events) {
    hotels = hotels.filter((h) => h.nearest_event !== null && h.nearest_event !== undefined);
  }

  if (params.sort_by === 'event_distance_km' || params.near_events) {
    hotels.sort((a, b) => {
      const da = a.nearest_event_distance_km ?? Number.POSITIVE_INFINITY;
      const dbDist = b.nearest_event_distance_km ?? Number.POSITIVE_INFINITY;
      if (da !== dbDist) return da - dbDist;
      return (b.final_score_10 ?? b.overall_score) - (a.final_score_10 ?? a.overall_score);
    });
    return hotels.slice(offset, offset + requestedLimit);
  }

  return hotels.slice(0, requestedLimit);
}
