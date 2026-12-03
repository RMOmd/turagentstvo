import { getAppDb, isPostgresDriver, resolveDbPath } from './db';
import { haversineKm } from './geo';
import { cleanText } from './text-clean';
import { CityEvent, EventCategory, Hotel } from '@/types/travel';

export interface CityEventInput {
  event_id: string;
  country: string;
  city: string;
  title: string;
  category: EventCategory;
  start_date: string;
  end_date: string;
  venue_name: string;
  lat: number;
  lng: number;
  source_url?: string | null;
}

export interface EventSearchParams {
  country?: string;
  countries?: string[];
  city?: string;
  cities?: string[];
  date_from?: string;
  date_to?: string;
  category?: EventCategory;
  categories?: EventCategory[];
  limit?: number;
}

const SEED_EUROPE_EVENTS: CityEventInput[] = [
  {
    event_id: 'ev-es-bcn-palau-2026',
    country: 'Испания',
    city: 'Barcelona',
    title: 'Barcelona Winter Symphony & Flamenco Gala',
    category: 'concert',
    start_date: '2026-12-01',
    end_date: '2026-12-20',
    venue_name: 'Palau de la Música Catalana',
    lat: 41.3876,
    lng: 2.1753,
    source_url: 'https://www.palaumusica.cat',
  },
  {
    event_id: 'ev-es-bcn-montjuic-2026',
    country: 'Испания',
    city: 'Barcelona',
    title: 'Fira de Santa Llúcia & Barcelona Lights Festival',
    category: 'festival',
    start_date: '2026-11-28',
    end_date: '2026-12-23',
    venue_name: 'Plaça de Catalunya & Gothic Quarter',
    lat: 41.387,
    lng: 2.17,
    source_url: 'https://www.barcelona.cat',
  },
  {
    event_id: 'ev-es-bcn-campnou-2026',
    country: 'Испания',
    city: 'Barcelona',
    title: 'FC Barcelona Matchday — Estadi Olímpic',
    category: 'sport',
    start_date: '2026-12-04',
    end_date: '2026-12-15',
    venue_name: 'Montjuïc Olympic Stadium',
    lat: 41.3647,
    lng: 2.1556,
    source_url: 'https://www.fcbarcelona.com',
  },
  {
    event_id: 'ev-es-bcn-ny-2027',
    country: 'Испания',
    city: 'Barcelona',
    title: 'Sónar Winter Electronic Showcase & Magic Fountain',
    category: 'festival',
    start_date: '2026-12-26',
    end_date: '2027-01-12',
    venue_name: 'Fira Montjuïc',
    lat: 41.3739,
    lng: 2.1515,
    source_url: 'https://sonar.es',
  },
  {
    event_id: 'ev-es-mad-prado-2026',
    country: 'Испания',
    city: 'Madrid',
    title: 'Museo del Prado Winter Masterpieces & Plaza Mayor Market',
    category: 'exhibition',
    start_date: '2026-12-01',
    end_date: '2027-01-20',
    venue_name: 'Paseo del Prado / Puerta del Sol',
    lat: 40.4153,
    lng: -3.6921,
    source_url: 'https://www.museodelprado.es',
  },
  {
    event_id: 'ev-it-mil-scala-2026',
    country: 'Италия',
    city: 'Milano',
    title: 'Teatro alla Scala Prima & Brera Design Winter',
    category: 'concert',
    start_date: '2026-12-01',
    end_date: '2026-12-24',
    venue_name: 'Teatro alla Scala',
    lat: 45.4676,
    lng: 9.1896,
    source_url: 'https://www.teatroallascala.org',
  },
  {
    event_id: 'ev-it-mil-art-2027',
    country: 'Италия',
    city: 'Milano',
    title: 'Artigiano in Fiera & San Siro Serie A Derby',
    category: 'festival',
    start_date: '2026-12-05',
    end_date: '2027-01-15',
    venue_name: 'Porta Nuova / Duomo',
    lat: 45.4642,
    lng: 9.19,
    source_url: 'https://www.yesmilano.it',
  },
  {
    event_id: 'ev-it-rom-opera-2026',
    country: 'Италия',
    city: 'Rome',
    title: 'Roma Opera & Piazza del Popolo Chamber Concerts',
    category: 'concert',
    start_date: '2026-12-01',
    end_date: '2027-01-10',
    venue_name: 'Teatro dell’Opera / Via del Corso',
    lat: 41.9006,
    lng: 12.4956,
    source_url: 'https://www.operaroma.it',
  },
  {
    event_id: 'ev-it-ven-biennale-2026',
    country: 'Италия',
    city: 'Venice',
    title: 'Venezia Winter Lights & La Fenice Gala',
    category: 'city_event',
    start_date: '2026-12-01',
    end_date: '2027-01-25',
    venue_name: 'Piazza San Marco & Teatro La Fenice',
    lat: 45.4337,
    lng: 12.3338,
    source_url: 'https://www.teatrolafenice.it',
  },
  {
    event_id: 'ev-it-rim-fiera-2026',
    country: 'Италия',
    city: 'Marina Centro',
    title: 'Adriatic Coast Jazz & Christmas Ice Village',
    category: 'festival',
    start_date: '2026-12-01',
    end_date: '2027-01-10',
    venue_name: 'Piazzale Fellini, Rimini',
    lat: 44.0725,
    lng: 12.5782,
    source_url: 'https://www.riminiturismo.it',
  },
  {
    event_id: 'ev-fr-par-opera-2026',
    country: 'Франция',
    city: 'District 9',
    title: 'Palais Garnier Winter Ballet & Haussmann Lights',
    category: 'concert',
    start_date: '2026-12-01',
    end_date: '2027-01-18',
    venue_name: 'Opéra Garnier (9e Arrondissement)',
    lat: 48.8719,
    lng: 2.3316,
    source_url: 'https://www.operadeparis.fr',
  },
  {
    event_id: 'ev-fr-par-louvre-2026',
    country: 'Франция',
    city: 'Paris',
    title: 'Louvre Nocturne & Champs-Élysées Winter Market',
    category: 'exhibition',
    start_date: '2026-12-01',
    end_date: '2027-01-15',
    venue_name: 'Musée du Louvre / Tuileries',
    lat: 48.8606,
    lng: 2.3376,
    source_url: 'https://www.louvre.fr',
  },
  {
    event_id: 'ev-gr-ath-megaron-2026',
    country: 'Греция',
    city: 'Athens',
    title: 'Athens Epidaurus Winter Classics & Syntagma Festival',
    category: 'concert',
    start_date: '2026-12-01',
    end_date: '2027-01-15',
    venue_name: 'Megaron Athens Concert Hall',
    lat: 37.9813,
    lng: 23.754,
    source_url: 'https://www.megaron.gr',
  },
  {
    event_id: 'ev-es-ben-music-2026',
    country: 'Испания',
    city: 'Benidorm',
    title: 'Costa Blanca Acoustic Nights & Seafront Fair',
    category: 'city_event',
    start_date: '2026-12-01',
    end_date: '2027-01-20',
    venue_name: 'Plaza del Castillo, Benidorm',
    lat: 38.5343,
    lng: -0.1306,
    source_url: 'https://en.visitbenidorm.es',
  },
];

let eventsSeededTarget: string | null = null;

function mapEvent(row: Record<string, unknown>): CityEvent {
  return {
    id: Number(row.id),
    event_id: String(row.event_id),
    country: cleanText(String(row.country)),
    city: cleanText(String(row.city)),
    title: cleanText(String(row.title)),
    category: String(row.category) as EventCategory,
    start_date: String(row.start_date),
    end_date: String(row.end_date),
    venue_name: cleanText(String(row.venue_name)),
    lat: Number(row.lat),
    lng: Number(row.lng),
    source_url: row.source_url ? String(row.source_url) : null,
    updated_at: String(row.updated_at),
  };
}

export async function upsertCityEvents(events: CityEventInput[]): Promise<number> {
  const db = await getAppDb();
  const now = new Date().toISOString();
  const sql = `
    INSERT INTO city_events (
      event_id, country, city, title, category, start_date, end_date,
      venue_name, lat, lng, source_url, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(event_id) DO UPDATE SET
      country = excluded.country,
      city = excluded.city,
      title = excluded.title,
      category = excluded.category,
      start_date = excluded.start_date,
      end_date = excluded.end_date,
      venue_name = excluded.venue_name,
      lat = excluded.lat,
      lng = excluded.lng,
      source_url = excluded.source_url,
      updated_at = excluded.updated_at
  `;

  let affected = 0;
  for (const ev of events) {
    const res = await db.run(sql, [
      cleanText(ev.event_id),
      cleanText(ev.country),
      cleanText(ev.city),
      cleanText(ev.title),
      ev.category,
      ev.start_date,
      ev.end_date,
      cleanText(ev.venue_name),
      ev.lat,
      ev.lng,
      ev.source_url ?? null,
      now,
    ]);
    affected += Number(res.changes || 0);
  }
  return affected;
}

export async function ensureEventsSeeded(): Promise<void> {
  const target = isPostgresDriver() ? 'postgres' : resolveDbPath();
  if (eventsSeededTarget === target) return;
  const db = await getAppDb();
  const row = await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM city_events');
  if ((row?.cnt ?? 0) === 0) {
    await upsertCityEvents(SEED_EUROPE_EVENTS);
  }
  eventsSeededTarget = target;
}

const CITY_SYNONYMS: Record<string, string[]> = {
  rome: ['Rome', 'Рим'],
  рим: ['Rome', 'Рим'],
  paris: ['Paris', 'District 9', 'Париж'],
  париж: ['Paris', 'District 9', 'Париж'],
  milan: ['Milano', 'Милан'],
  milano: ['Milano', 'Милан'],
  милан: ['Milano', 'Милан'],
  barcelona: ['Barcelona', 'Барселона'],
  барселона: ['Barcelona', 'Барселона'],
  madrid: ['Madrid', 'Мадрид'],
  мадрид: ['Madrid', 'Мадрид'],
  rimini: ['Rimini', 'Marina Centro'],
  venice: ['Venice', 'Венеция'],
  athens: ['Athens', 'Афины'],
};

export async function searchCityEvents(params: EventSearchParams = {}): Promise<CityEvent[]> {
  await ensureEventsSeeded();
  const db = await getAppDb();

  const where: string[] = [];
  const values: (string | number)[] = [];

  if (params.countries && params.countries.length > 0) {
    const clean = params.countries.map((c) => c.trim()).filter(Boolean);
    if (clean.length > 0) {
      where.push(`country IN (${clean.map(() => '?').join(', ')})`);
      values.push(...clean);
    }
  } else if (params.country) {
    where.push('LOWER(country) = LOWER(?)');
    values.push(params.country);
  }
  if (params.cities && params.cities.length > 0) {
    const expanded = new Set<string>();
    for (const c of params.cities) {
      expanded.add(c);
      for (const s of CITY_SYNONYMS[c.toLowerCase()] || []) expanded.add(s);
    }
    const list = Array.from(expanded);
    where.push(`(${list.map(() => 'LOWER(city) LIKE LOWER(?)').join(' OR ')})`);
    for (const s of list) values.push(`%${s}%`);
  } else if (params.city) {
    const syms = CITY_SYNONYMS[params.city.toLowerCase()] || [params.city];
    where.push(`(${syms.map(() => 'LOWER(city) LIKE LOWER(?)').join(' OR ')})`);
    for (const s of syms) values.push(`%${s}%`);
  }
  if (params.categories && params.categories.length > 0) {
    const cats = Array.from(new Set(params.categories));
    where.push(`category IN (${cats.map(() => '?').join(', ')})`);
    values.push(...cats);
  } else if (params.category) {
    where.push('category = ?');
    values.push(params.category);
  }
  if (params.date_from && params.date_to) {
    where.push('start_date <= ? AND end_date >= ?');
    values.push(params.date_to, params.date_from);
  } else if (params.date_from) {
    where.push('end_date >= ?');
    values.push(params.date_from);
  } else if (params.date_to) {
    where.push('start_date <= ?');
    values.push(params.date_to);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.min(Math.max(params.limit ?? 100, 1), 500);
  const rows = await db.query<Record<string, unknown>>(
    `SELECT * FROM city_events ${whereClause} ORDER BY start_date ASC LIMIT ?`,
    [...values, limit]
  );

  return rows.map(mapEvent);
}

/**
 * Привязывает к каждому отелю ближайшее пересекающееся событие в стране/городе
 * с реальной гео-дистанцией по формуле гаверсинусов (в км).
 */
export async function attachNearestEvents(
  hotels: Hotel[],
  dateFrom?: string,
  dateTo?: string
): Promise<Hotel[]> {
  if (hotels.length === 0) return hotels;
  const activeEvents = await searchCityEvents({ date_from: dateFrom, date_to: dateTo, limit: 250 });
  if (activeEvents.length === 0) return hotels;

  const eventsByCountry = new Map<string, CityEvent[]>();
  for (const ev of activeEvents) {
    const arr = eventsByCountry.get(ev.country) ?? [];
    arr.push(ev);
    eventsByCountry.set(ev.country, arr);
  }

  return hotels.map((hotel) => {
    if (!Number.isFinite(hotel.lat) || !Number.isFinite(hotel.lng) || (hotel.lat === 0 && hotel.lng === 0)) {
      return hotel;
    }
    const countryEvents = eventsByCountry.get(hotel.country);
    if (!countryEvents || countryEvents.length === 0) {
      return hotel;
    }

    let bestEvent: CityEvent | null = null;
    let bestDist = Infinity;

    for (const ev of countryEvents) {
      const dist = haversineKm(hotel.lat, hotel.lng, ev.lat, ev.lng);
      // Показываем событие отеля в радиусе 25 км (пешком/такси до площадки)
      if (dist <= 25 && dist < bestDist) {
        bestDist = dist;
        bestEvent = ev;
      }
    }

    if (!bestEvent) return hotel;

    return {
      ...hotel,
      nearest_event: bestEvent,
      nearest_event_distance_km: Math.round(bestDist * 10) / 10,
    };
  });
}
