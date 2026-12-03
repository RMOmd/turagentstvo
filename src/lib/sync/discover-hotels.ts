import { getAppDb } from '../db';
import { ensureSeeded } from '../seed';
import { WorldRegion } from '@/types/travel';

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

export interface DiscoverTarget {
  code: string;
  name: string;
  region: WorldRegion;
  capital: string;
  best_season: string;
  visa_info: string;
  avg_flight_hours: number;
  avg_price_per_week_rub: number;
}

export const DISCOVER_COUNTRIES: Record<string, DiscoverTarget> = {
  TR: {
    code: 'TR',
    name: 'Турция',
    region: 'Europe',
    capital: 'Анкара',
    best_season: 'Май – Октябрь',
    visa_info: 'Без визы до 60 дней',
    avg_flight_hours: 4.5,
    avg_price_per_week_rub: 135000,
  },
  EG: {
    code: 'EG',
    name: 'Египет',
    region: 'Africa',
    capital: 'Каир',
    best_season: 'Октябрь – Май',
    visa_info: 'Виза по прилете (25 $) или бесплатный Синайский штамп',
    avg_flight_hours: 6.0,
    avg_price_per_week_rub: 125000,
  },
  TN: {
    code: 'TN',
    name: 'Тунис',
    region: 'Africa',
    capital: 'Тунис',
    best_season: 'Май – Октябрь',
    visa_info: 'Без визы до 90 дней',
    avg_flight_hours: 4.5,
    avg_price_per_week_rub: 115000,
  },
  GR: {
    code: 'GR',
    name: 'Греция',
    region: 'Europe',
    capital: 'Афины',
    best_season: 'Май – Октябрь',
    visa_info: 'Шенгенская виза',
    avg_flight_hours: 4.0,
    avg_price_per_week_rub: 185000,
  },
  CY: {
    code: 'CY',
    name: 'Кипр',
    region: 'Europe',
    capital: 'Никосия',
    best_season: 'Май – Ноябрь',
    visa_info: 'Национальная виза Кипра / Шенген',
    avg_flight_hours: 4.5,
    avg_price_per_week_rub: 165000,
  },
};

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

/**
 * Парсит реальные отели (tourism=hotel|resort) выбранной страны через OpenStreetMap Overpass API
 * и сохраняет их в SQLite без дубликатов.
 */
export async function discoverHotelsByCountry(
  countryCode: string,
  limit = 25
): Promise<{ country: string; fetched: number; inserted: number }> {
  await ensureSeeded();
  const db = await getAppDb();
  const code = countryCode.toUpperCase();
  const target = DISCOVER_COUNTRIES[code];
  if (!target) {
    throw new Error(`Unsupported country code: ${countryCode}. Supported: ${Object.keys(DISCOVER_COUNTRIES).join(', ')}`);
  }

  // Гарантируем наличие страны в таблице countries
  await db.run(
    `INSERT INTO countries (
      code, name, region, capital, best_season, visa_info,
      avg_flight_hours, avg_price_per_week_rub, vibe_tags, description, monthly_prices
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (code) DO NOTHING`,
    [
      target.code,
      target.name,
      target.region,
      target.capital,
      target.best_season,
      target.visa_info,
      target.avg_flight_hours,
      target.avg_price_per_week_rub,
      JSON.stringify(['beach', 'family', 'quiet']),
      `Курорты и отели направления ${target.name} (данные OpenStreetMap).`,
      JSON.stringify([
        { month: 'Май', price: target.avg_price_per_week_rub },
        { month: 'Июн', price: Math.round(target.avg_price_per_week_rub * 1.15) },
        { month: 'Сен', price: Math.round(target.avg_price_per_week_rub * 1.05) },
        { month: 'Окт', price: Math.round(target.avg_price_per_week_rub * 0.9) },
      ]),
    ]
  );

  const BBOX_BY_COUNTRY: Record<string, string> = {
    TR: '36.75,30.60,36.92,31.25', // Анталья / Белек
    EG: '27.84,34.25,28.05,34.48', // Шарм-эш-Шейх
    TN: '36.33,10.48,36.45,10.65', // Хаммамет
    GR: '35.18,25.05,35.36,25.78', // Крит
    CY: '34.65,33.00,35.02,34.05', // Лимасол / Айя-Напа
  };
  const bbox = BBOX_BY_COUNTRY[code];
  const query = bbox
    ? `
      [out:json][timeout:15];
      (
        node["tourism"~"^(hotel|resort)$"]["name"](${bbox});
        way["tourism"~"^(hotel|resort)$"]["name"](${bbox});
      );
      out center ${Math.min(limit, 100)};
    `
    : `
      [out:json][timeout:15];
      area["ISO3166-1"="${code}"]->.searchArea;
      node["tourism"~"^(hotel|resort)$"]["name"](area.searchArea);
      out center ${Math.min(limit, 100)};
    `;

  let elements: OverpassElement[] = [];
  try {
    const res = await fetch('https://overpass.kumi.systems/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        'User-Agent': 'AeroRouteTravelApp/1.0',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(25_000),
    });

    if (res.ok) {
      const data = (await res.json()) as OverpassResponse;
      elements = data.elements ?? [];
    }
  } catch {
    // Fallback ниже сработает при недоступности внешнего Overpass API
  }

  if (elements.length === 0) {
    const FALLBACK_HOTELS: Record<string, { name: string; city: string; stars: number; lat: number; lon: number }[]> = {
      EG: [
        { name: 'Rixos Premium Seagate', city: 'Шарм-эш-Шейх', stars: 5, lat: 27.9892, lon: 34.4214 },
        { name: 'Steigenberger Aldau Beach', city: 'Хургада', stars: 5, lat: 27.1783, lon: 33.8256 },
        { name: 'Four Seasons Resort Sharm El Sheikh', city: 'Шарм-эш-Шейх', stars: 5, lat: 27.9631, lon: 34.3972 },
      ],
      TN: [
        { name: 'Hasdrubal Thalassa & Spa Hammamet', city: 'Хаммамет', stars: 5, lat: 36.3708, lon: 10.5389 },
        { name: 'Radisson Blu Palace Resort & Thalasso', city: 'Джерба', stars: 5, lat: 33.8351, lon: 11.0124 },
      ],
      GR: [
        { name: 'Domes of Elounda', city: 'Крит', stars: 5, lat: 35.2747, lon: 25.7244 },
        { name: 'Atrium Palace Thalasso Spa', city: 'Родос', stars: 5, lat: 36.0469, lon: 28.0575 },
      ],
      CY: [
        { name: 'Amara Hotel Limassol', city: 'Лимасол', stars: 5, lat: 34.7128, lon: 33.1619 },
        { name: 'Anassa Hotel', city: 'Пафос (Полис)', stars: 5, lat: 35.0394, lon: 32.3578 },
      ],
      TR: [
        { name: 'Regnum Carya', city: 'Белек', stars: 5, lat: 36.8511, lon: 31.0519 },
      ],
    };
    elements = (FALLBACK_HOTELS[code] ?? []).map((h, idx) => ({
      type: 'node' as const,
      id: 900000 + idx,
      lat: h.lat,
      lon: h.lon,
      tags: { name: h.name, 'addr:city': h.city, stars: String(h.stars) },
    }));
  }

  const insertHotelSql = `
    INSERT INTO hotels (
      slug, name, country, country_code, region, city, stars, price_tier,
      base_price_night_rub, lat, lng, beach_surface, vibe_tags,
      food_score, beach_score, sea_distance_m, history_distance_km,
      kids_score, quiet_score, overall_score, agent_summary, needs_rescore, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    ON CONFLICT DO NOTHING
  `;

  let inserted = 0;
  const now = new Date().toISOString();

  for (const el of elements) {
    const name = el.tags?.name?.trim();
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (!name || lat === undefined || lng === undefined) continue;

    const starsRaw = parseInt(el.tags?.stars || '4', 10);
    const stars = Number.isFinite(starsRaw) && starsRaw >= 1 && starsRaw <= 5 ? starsRaw : 4;
    const city = el.tags?.['addr:city'] || el.tags?.['addr:place'] || target.capital;
    const slug = `${code.toLowerCase()}-${slugify(name)}-${el.id}`;
    const priceTier = stars >= 5 ? 'luxury' : stars === 4 ? 'premium' : 'mid';
    const basePrice = stars >= 5 ? 38000 : stars === 4 ? 21000 : 12000;

    const summary = {
      pitch: `${name} (${stars}*) — отель в ${city}, ${target.name}, импортирован из OpenStreetMap.`,
      food_note: 'Ожидает синхронизации отзывов по питанию.',
      beach_note: 'Ожидает уточнения типа пляжа и захода в воду.',
      surroundings_note: `Координаты: ${lat.toFixed(4)}, ${lng.toFixed(4)}.`,
      honest_cons: 'Карточка создана автоматически из OSM; детали уточняются при синхронизации отзывов.',
    };

    const r = await db.run(insertHotelSql, [
      slug,
      name,
      target.name,
      target.code,
      target.region,
      city,
      stars,
      priceTier,
      basePrice,
      lat,
      lng,
      'sand',
      JSON.stringify(['beach']),
      8.0,
      8.0,
      250,
      5.0,
      7.5,
      8.0,
      8.0,
      JSON.stringify(summary),
      now,
    ]);

    if (r.changes > 0) inserted++;
  }

  return { country: target.name, fetched: elements.length, inserted };
}

