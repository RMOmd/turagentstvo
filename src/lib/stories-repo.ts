import { getDb } from './db';
import { cleanText } from './text-clean';
import { LocalizedBulletsMap, LocalizedTextMap, StoryRecord, StoryRingAccent, StorySlide } from '@/types/admin';
import type { HotelSearchParams } from '@/types/travel';

export interface StoryInput {
  slug?: string;
  ring_title: Partial<LocalizedTextMap>;
  ring_image_url: string;
  ring_accent?: StoryRingAccent;
  slides: Array<{
    id?: string;
    image_url: string;
    badge?: Partial<LocalizedTextMap>;
    title: Partial<LocalizedTextMap>;
    subtitle?: Partial<LocalizedTextMap>;
    bullets?: Partial<LocalizedBulletsMap>;
    cta_text?: Partial<LocalizedTextMap>;
    filter?: Partial<HotelSearchParams>;
  }>;
  filter?: Partial<HotelSearchParams>;
  sort_order?: number;
  is_active?: boolean | number;
  starts_at?: string | null;
  ends_at?: string | null;
}

const DEFAULT_STORIES: StoryInput[] = [
  {
    slug: 'hot-rmo',
    ring_title: { ru: 'Горящий RMO', ro: 'Last-minute RMO', en: 'Hot RMO' },
    ring_image_url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80',
    ring_accent: 'amber',
    sort_order: 10,
    is_active: 1,
    filter: { country: '', no_visa: true, sort_by: 'base_price_night_rub', sort_dir: 'asc' },
    slides: [
      {
        id: 'hot-rmo-1',
        image_url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80',
        badge: { ru: 'Вылет на этой неделе', ro: 'Plecare săptămâna asta', en: 'This week from RMO' },
        title: { ru: 'Горящий Кишинёв (вылет на этой неделе)', ro: 'Chișinău fierbinte (plecare săptămâna asta)', en: 'Hot Chisinau (departing this week)' },
        subtitle: { ru: 'Лучшие безвизовые цены на ближайшие даты с вылетом из RMO', ro: 'Cele mai bune prețuri fără viză din RMO', en: 'Best visa-free deals leaving from RMO' },
        bullets: {
          ru: ['Прямые рейсы из Кишинёва (RMO) 2–3.5 ч', 'Полная цена за все ночи с трансфером', 'Без оформления виз'],
          ro: ['Zboruri directe din Chișinău (RMO)', 'Preț complet pe tot sejurul', 'Fără viză'],
          en: ['Direct flights from Chisinau (RMO)', 'Total stay price with transfer', 'Visa-free entry'],
        },
        cta_text: { ru: 'Смотреть эти отели', ro: 'Vezi aceste hoteluri', en: 'View these hotels' },
      },
    ],
  },
  {
    slug: 'new-charters',
    ring_title: { ru: 'Чартеры RMO', ro: 'Chartere RMO', en: 'New Charters' },
    ring_image_url: 'https://images.unsplash.com/photo-1543783207-ec64e4d95325?auto=format&fit=crop&w=900&q=80',
    ring_accent: 'teal',
    sort_order: 20,
    is_active: 1,
    filter: { country: 'Испания', near_events: true, sort_by: 'event_distance_km', sort_dir: 'asc' },
    slides: [
      {
        id: 'new-charters-1',
        image_url: 'https://images.unsplash.com/photo-1543783207-ec64e4d95325?auto=format&fit=crop&w=900&q=80',
        badge: { ru: 'Новые рейсы', ro: 'Zboruri noi', en: 'New Routes' },
        title: { ru: 'Новые чартеры из RMO', ro: 'Chartere noi din RMO', en: 'New charters from RMO' },
        subtitle: { ru: 'Барселона, Мадрид и побережье Испании + живая афиша событий', ro: 'Barcelona, Madrid și agenda de evenimente', en: 'Barcelona, Madrid + live city events' },
        bullets: {
          ru: ['Прямые перелёты из Кишинёва в Барселону и Аликанте', 'Подбор отелей рядом с концертами и фестивалями', 'Выгодные пакеты на 7 ночей'],
          ro: ['Zboruri din Chișinău spre Barcelona și Alicante', 'Hoteluri aproape de concerte și festivaluri', 'Pachete avantajoase'],
          en: ['Routes from RMO to Barcelona & Alicante', 'Hotels walkable to concerts & festivals', '7-night tour packages'],
        },
        cta_text: { ru: 'Смотреть эти отели', ro: 'Vezi aceste hoteluri', en: 'View these hotels' },
      },
    ],
  },
  {
    slug: 'heated-pools',
    ring_title: { ru: 'Подогрев 🏊', ro: 'Piscine calde', en: 'Heated Pools' },
    ring_image_url: 'https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=900&q=80',
    ring_accent: 'teal',
    sort_order: 30,
    is_active: 1,
    filter: { country: '', has_heated_pool: true, sort_by: 'final_score_10', sort_dir: 'desc' },
    slides: [
      {
        id: 'heated-pools-1',
        image_url: 'https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=900&q=80',
        badge: { ru: 'Комфорт 365', ro: 'Confort 365', en: 'Heated Pools' },
        title: { ru: 'Отели с подогревом бассейнов', ro: 'Hoteluri cu piscine încălzite', en: 'Hotels with heated pools' },
        subtitle: { ru: '82 проверенных отеля с тёплыми бассейнами для зимнего и весеннего отдыха', ro: '82 hoteluri verificate cu piscine încălzite', en: '82 verified hotels with heated pools' },
        bullets: {
          ru: ['Подогрев открытых и детских бассейнов в сезон', 'Египет, ОАЭ и курорты Турции с высоким рейтингом', 'Фильтрация строго по подтверждённому описанию'],
          ro: ['Piscine exterioare și pentru copii încălzite', 'Egipt, EAU și Turcia cu rating ridicat', 'Filtrare exactă din descriere'],
          en: ['Heated main & kids pools in cool season', 'Top-rated Egypt, UAE & Turkey resorts', 'Verified directly from hotel specs'],
        },
        cta_text: { ru: 'Смотреть эти отели', ro: 'Vezi aceste hoteluri', en: 'View these hotels' },
      },
    ],
  },
  {
    slug: 'food-95',
    ring_title: { ru: 'Еда 9.5+', ro: 'Mâncare 9.5+', en: 'Food 9.5+' },
    ring_image_url: 'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=900&q=80',
    ring_accent: 'amber',
    sort_order: 40,
    is_active: 1,
    filter: { country: '', min_food_score: 9.5, sort_by: 'food_score', sort_dir: 'desc' },
    slides: [
      {
        id: 'food-95-1',
        image_url: 'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=900&q=80',
        badge: { ru: 'Гастро-рейтинг', ro: 'Top gastronomie', en: 'Dining 9.5+' },
        title: { ru: 'Топ по питанию 9.5+', ro: 'Top mâncare 9.5+', en: 'Top food score 9.5+' },
        subtitle: { ru: '148 отелей с наивысшими оценками кухни, Ultra All Inclusive и a la carte', ro: '148 hoteluri cu cele mai mari note la bucătărie', en: '148 hotels with 9.5+ verified food ratings' },
        bullets: {
          ru: ['Только отели с оценкой питания от 9.5 / 10', 'Свежие морепродукты, импортные напитки, рестораны a la carte', 'Реальные рейтинги Google и TopHotels'],
          ro: ['Doar hoteluri cu nota la mâncare de la 9.5 / 10', 'Fructe de mare și restaurante a la carte', 'Evaluări reale Google și TopHotels'],
          en: ['Strictly 9.5+ / 10 dining score hotels', 'Seafood, specialty dining & Ultra All Inclusive', 'Real scores from Google & TopHotels'],
        },
        cta_text: { ru: 'Смотреть эти отели', ro: 'Vezi aceste hoteluri', en: 'View these hotels' },
      },
    ],
  },
  {
    slug: 'entry-rules-2026',
    ring_title: { ru: 'Въезд 2026', ro: 'Reguli 2026', en: 'Entry 2026' },
    ring_image_url: 'https://images.unsplash.com/photo-1516483638261-f4dbaf036963?auto=format&fit=crop&w=900&q=80',
    ring_accent: 'dark',
    sort_order: 50,
    is_active: 1,
    filter: { country: '', no_visa: true, sort_by: 'final_score_10', sort_dir: 'desc' },
    slides: [
      {
        id: 'entry-rules-1',
        image_url: 'https://images.unsplash.com/photo-1516483638261-f4dbaf036963?auto=format&fit=crop&w=900&q=80',
        badge: { ru: 'Памятка туриста', ro: 'Ghid călător', en: 'Travel Rules' },
        title: { ru: 'Правила въезда 2026', ro: 'Reguli de intrare 2026', en: 'Entry rules 2026' },
        subtitle: { ru: 'Актуальные визовые правила при вылете из Кишинёва (RMO)', ro: 'Reguli de viză la plecarea din Chișinău (RMO)', en: 'Visa & passport requirements from Chisinau (RMO)' },
        bullets: {
          ru: ['ЕС и Шенген — без визы по биометрическому паспорту (до 90 дней)', 'Турция — без визы до 90 дней; Египет — виза по прилёту $25', 'Срок действия паспорта — минимум 6 месяцев после возвращения'],
          ro: ['UE & Schengen — fără viză cu pașaport biometric (până la 90 zile)', 'Turcia — fără viză; Egipt — viză la sosire $25', 'Valabilitate pașaport — min. 6 luni de la întoarcere'],
          en: ['EU & Schengen — visa-free with biometric passport (up to 90d)', 'Turkey — visa-free; Egypt — $25 visa on arrival', 'Passport valid at least 6 months after return'],
        },
        cta_text: { ru: 'Смотреть эти отели', ro: 'Vezi aceste hoteluri', en: 'View these hotels' },
      },
    ],
  },
];

let storiesSeeded = false;

function normalizeLoc(map?: Partial<LocalizedTextMap>): LocalizedTextMap {
  const ru = cleanText(map?.ru || map?.en || map?.ro || '');
  const ro = cleanText(map?.ro || '') || ru;
  const en = cleanText(map?.en || '') || ru;
  return { ru, ro, en };
}

function normalizeBullets(map?: Partial<LocalizedBulletsMap>): LocalizedBulletsMap {
  const cleanList = (arr?: string[]) =>
    (arr ?? []).map((x) => cleanText(x)).filter(Boolean);
  const ru = cleanList(map?.ru);
  const ro = cleanList(map?.ro);
  const en = cleanList(map?.en);
  return {
    ru,
    ro: ro.length > 0 ? ro : ru,
    en: en.length > 0 ? en : ru,
  };
}

function normalizeSlides(rawSlides: StoryInput['slides'], fallbackImage: string): StorySlide[] {
  return rawSlides.map((s, idx) => ({
    id: cleanText(s.id) || `slide_${idx + 1}`,
    image_url: cleanText(s.image_url) || fallbackImage,
    badge: normalizeLoc(s.badge),
    title: normalizeLoc(s.title),
    subtitle: normalizeLoc(s.subtitle),
    bullets: normalizeBullets(s.bullets),
    cta_text: normalizeLoc({
      ru: s.cta_text?.ru || 'Смотреть эти отели',
      ro: s.cta_text?.ro || 'Vezi aceste hoteluri',
      en: s.cta_text?.en || 'View these hotels',
    }),
    filter: s.filter,
  }));
}

function mapStoryRow(row: Record<string, unknown>): StoryRecord {
  return {
    id: Number(row.id),
    slug: String(row.slug),
    ring_title: JSON.parse(String(row.ring_title_json)) as LocalizedTextMap,
    ring_image_url: String(row.ring_image_url),
    ring_accent: (String(row.ring_accent) as StoryRingAccent) || 'teal',
    slides: JSON.parse(String(row.slides_json)) as StorySlide[],
    filter: JSON.parse(String(row.filter_json || '{}')) as Partial<HotelSearchParams>,
    sort_order: Number(row.sort_order),
    is_active: Number(row.is_active),
    starts_at: row.starts_at ? String(row.starts_at) : null,
    ends_at: row.ends_at ? String(row.ends_at) : null,
    created_by: row.created_by ? Number(row.created_by) : null,
    updated_by: row.updated_by ? Number(row.updated_by) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function ensureStoriesSeeded(): void {
  if (storiesSeeded) return;
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) as cnt FROM stories').get() as { cnt: number };
  if ((row?.cnt ?? 0) === 0) {
    for (const s of DEFAULT_STORIES) {
      createStory(s, null);
    }
  }
  storiesSeeded = true;
}

export function listAllStories(): StoryRecord[] {
  ensureStoriesSeeded();
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM stories ORDER BY sort_order ASC, id ASC')
    .all() as Record<string, unknown>[];
  return rows.map(mapStoryRow);
}

export function getPublicStories(): StoryRecord[] {
  ensureStoriesSeeded();
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const rows = db
    .prepare(
      `SELECT * FROM stories
       WHERE is_active = 1
         AND (starts_at IS NULL OR starts_at = '' OR starts_at <= ?)
         AND (ends_at IS NULL OR ends_at = '' OR ends_at >= ?)
       ORDER BY sort_order ASC, id ASC`
    )
    .all(today, today) as Record<string, unknown>[];
  return rows.map(mapStoryRow);
}

export function getStoryById(id: number): StoryRecord | null {
  ensureStoriesSeeded();
  const db = getDb();
  const row = db.prepare('SELECT * FROM stories WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? mapStoryRow(row) : null;
}

export function createStory(input: StoryInput, adminId: number | null): StoryRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const ringTitle = normalizeLoc(input.ring_title);
  const ringImage = cleanText(input.ring_image_url);
  const slides = normalizeSlides(input.slides, ringImage);
  const baseSlug =
    cleanText(input.slug)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '') || `story-${Date.now()}`;

  let slug = baseSlug;
  let suffix = 1;
  while (db.prepare('SELECT 1 FROM stories WHERE slug = ?').get(slug)) {
    slug = `${baseSlug}-${++suffix}`;
  }

  const res = db
    .prepare(
      `INSERT INTO stories (
        slug, ring_title_json, ring_image_url, ring_accent, slides_json, filter_json,
        sort_order, is_active, starts_at, ends_at, created_by, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      slug,
      JSON.stringify(ringTitle),
      ringImage,
      input.ring_accent || 'teal',
      JSON.stringify(slides),
      JSON.stringify(input.filter || {}),
      Number(input.sort_order ?? 100),
      input.is_active === false || input.is_active === 0 ? 0 : 1,
      input.starts_at || null,
      input.ends_at || null,
      adminId,
      adminId,
      now,
      now
    );

  return getStoryById(Number(res.lastInsertRowid))!;
}

export function updateStory(id: number, input: Partial<StoryInput>, adminId: number | null): StoryRecord | null {
  const existing = getStoryById(id);
  if (!existing) return null;

  const db = getDb();
  const now = new Date().toISOString();
  const ringTitle = input.ring_title ? normalizeLoc(input.ring_title) : existing.ring_title;
  const ringImage = input.ring_image_url !== undefined ? cleanText(input.ring_image_url) : existing.ring_image_url;
  const slides = input.slides ? normalizeSlides(input.slides, ringImage) : existing.slides;
  const filter = input.filter !== undefined ? input.filter : existing.filter;
  const sortOrder = input.sort_order !== undefined ? Number(input.sort_order) : existing.sort_order;
  const isActive =
    input.is_active !== undefined ? (input.is_active === false || input.is_active === 0 ? 0 : 1) : existing.is_active;

  db.prepare(
    `UPDATE stories SET
      ring_title_json = ?,
      ring_image_url = ?,
      ring_accent = ?,
      slides_json = ?,
      filter_json = ?,
      sort_order = ?,
      is_active = ?,
      starts_at = ?,
      ends_at = ?,
      updated_by = ?,
      updated_at = ?
     WHERE id = ?`
  ).run(
    JSON.stringify(ringTitle),
    ringImage,
    input.ring_accent ?? existing.ring_accent,
    JSON.stringify(slides),
    JSON.stringify(filter),
    sortOrder,
    isActive,
    input.starts_at !== undefined ? input.starts_at : existing.starts_at,
    input.ends_at !== undefined ? input.ends_at : existing.ends_at,
    adminId,
    now,
    id
  );

  return getStoryById(id);
}

export function deleteStory(id: number): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM stories WHERE id = ?').run(id);
  return Number(res.changes || 0) > 0;
}
