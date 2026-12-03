import crypto from 'node:crypto';
import { getAppDb, isPostgresDriver, resolveDbPath } from './db';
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

let storiesSeededTarget: string | null = null;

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

function safeParseJson<T>(raw: unknown, fallback: T): T {
  try {
    if (typeof raw === 'string' && raw.trim()) {
      return JSON.parse(raw) as T;
    }
  } catch {
    // fallback
  }
  return fallback;
}

async function ensureImageMediaRow(rawUrl: string, adminId: number | null, now: string): Promise<number | null> {
  const url = cleanText(rawUrl);
  if (!url) return null;
  const db = await getAppDb();
  const key = `url:${crypto.createHash('sha1').update(url).digest('hex')}`;
  const existing = await db.get<{ id: number }>('SELECT id FROM story_media WHERE storage_key = ? LIMIT 1', [key]);
  if (existing) return existing.id;
  const ins = await db.run(
    `INSERT INTO story_media (
      storage_key, media_url, media_type, mime_type, file_size, created_by, created_at
    ) VALUES (?, ?, 'image', 'image/jpeg', 0, ?, ?)`,
    [key, url, adminId, now]
  );
  return Number(ins.lastInsertRowid);
}

function mapStorySlideFromV2Row(row: Record<string, unknown>): StorySlide {
  const title = safeParseJson<LocalizedTextMap>(row.title_json, { ru: '', ro: '', en: '' });
  const subtitle = safeParseJson<LocalizedTextMap>(row.subtitle_json, { ru: '', ro: '', en: '' });
  const badge = safeParseJson<LocalizedTextMap>(row.badge_json, { ru: '', ro: '', en: '' });
  const bullets = safeParseJson<LocalizedBulletsMap>(row.bullets_json, { ru: [], ro: [], en: [] });
  const ctaText = safeParseJson<LocalizedTextMap>(row.cta_label_json, {
    ru: 'Смотреть эти отели',
    ro: 'Vezi aceste hoteluri',
    en: 'View these hotels',
  });
  return {
    id: String(row.slug || `slide_${row.id}`),
    image_url: String(row.media_url || ''),
    badge,
    title,
    subtitle,
    bullets,
    cta_text: ctaText,
    filter: safeParseJson<Partial<HotelSearchParams>>(row.filter_json, {}),
  };
}

async function mapHighlightRowToLegacyStory(
  row: Record<string, unknown>,
  publicOnly: boolean
): Promise<StoryRecord | null> {
  const db = await getAppDb();
  const highlightId = Number(row.id);
  const childRows = await db.query<Record<string, unknown>>(
    `SELECT s.*, hs.sort_order as hs_sort_order
     FROM highlight_stories hs
     JOIN stories s ON s.id = hs.story_id
     WHERE hs.highlight_id = ?
     ORDER BY hs.sort_order ASC, hs.id ASC`,
    [highlightId]
  );

  const today = new Date().toISOString().slice(0, 10);
  const visibleChildren = publicOnly
    ? childRows.filter((c) => {
        const st = String(c.status || 'draft');
        if (st !== 'published') return false;
        const from = c.active_from ? String(c.active_from) : '';
        const until = c.active_until ? String(c.active_until) : '';
        if (from && from > today) return false;
        if (until && until < today) return false;
        return true;
      })
    : childRows;

  if (publicOnly && visibleChildren.length === 0) {
    return null;
  }

  const firstChild = childRows[0];
  const slides = visibleChildren.map(mapStorySlideFromV2Row);
  const ringStatus = String(row.status || 'draft');

  return {
    id: highlightId,
    slug: String(row.slug),
    ring_title: safeParseJson<LocalizedTextMap>(row.title_json, { ru: '', ro: '', en: '' }),
    ring_image_url: String(row.cover_url || ''),
    ring_accent: (String(row.accent) as StoryRingAccent) || 'teal',
    slides,
    filter: safeParseJson<Partial<HotelSearchParams>>(row.filter_json, {}),
    sort_order: Number(row.sort_order ?? 100),
    is_active: ringStatus === 'published' ? 1 : 0,
    starts_at: firstChild?.active_from ? String(firstChild.active_from) : null,
    ends_at: firstChild?.active_until ? String(firstChild.active_until) : null,
    created_by: row.created_by ? Number(row.created_by) : null,
    updated_by: row.updated_by ? Number(row.updated_by) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export async function ensureStoriesSeeded(): Promise<void> {
  const target = isPostgresDriver() ? 'postgres' : resolveDbPath();
  if (storiesSeededTarget === target) return;
  const db = await getAppDb();
  const hlRow = await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM highlights');
  const stRow = await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM stories');
  if ((hlRow?.cnt ?? 0) === 0 && (stRow?.cnt ?? 0) === 0) {
    for (const s of DEFAULT_STORIES) {
      await createStory(s, null);
    }
  }
  storiesSeededTarget = target;
}

export async function listAllStories(): Promise<StoryRecord[]> {
  await ensureStoriesSeeded();
  const db = await getAppDb();
  const rows = await db.query<Record<string, unknown>>(
    'SELECT * FROM highlights ORDER BY sort_order ASC, id ASC'
  );
  const items = await Promise.all(rows.map((r) => mapHighlightRowToLegacyStory(r, false)));
  return items.filter((item): item is StoryRecord => item !== null);
}

export async function getPublicStories(): Promise<StoryRecord[]> {
  await ensureStoriesSeeded();
  const db = await getAppDb();
  const rows = await db.query<Record<string, unknown>>(
    `SELECT * FROM highlights
     WHERE status = 'published'
     ORDER BY sort_order ASC, id ASC`
  );
  const items = await Promise.all(rows.map((r) => mapHighlightRowToLegacyStory(r, true)));
  return items.filter((item): item is StoryRecord => item !== null);
}

export async function getStoryById(id: number): Promise<StoryRecord | null> {
  await ensureStoriesSeeded();
  const db = await getAppDb();
  const row = await db.get<Record<string, unknown>>('SELECT * FROM highlights WHERE id = ?', [id]);
  return row ? mapHighlightRowToLegacyStory(row, false) : null;
}

async function makeUniqueHighlightSlug(base: string): Promise<string> {
  const db = await getAppDb();
  let slug = base;
  let suffix = 1;
  while (await db.get('SELECT 1 FROM highlights WHERE slug = ?', [slug])) {
    slug = `${base}-${++suffix}`;
  }
  return slug;
}

async function makeUniqueStorySlug(base: string): Promise<string> {
  const db = await getAppDb();
  let slug = base;
  let suffix = 1;
  while (await db.get('SELECT 1 FROM stories WHERE slug = ?', [slug])) {
    slug = `${base}-${++suffix}`;
  }
  return slug;
}

export async function createStory(input: StoryInput, adminId: number | null): Promise<StoryRecord> {
  const db = await getAppDb();
  const now = new Date().toISOString();
  const ringTitle = normalizeLoc(input.ring_title);
  const ringImage = cleanText(input.ring_image_url);
  const slides = normalizeSlides(input.slides, ringImage);
  const baseSlug =
    cleanText(input.slug)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '') || `highlight-${Date.now()}`;

  const slug = await makeUniqueHighlightSlug(baseSlug);
  const coverMediaId = await ensureImageMediaRow(ringImage, adminId, now);
  const isActive = input.is_active === false || input.is_active === 0 ? 0 : 1;
  const hlStatus = isActive ? 'published' : 'hidden';
  const storyStatus = isActive ? 'published' : 'draft';
  const sortOrder = Number(input.sort_order ?? 100);

  const hlRes = await db.run(
    `INSERT INTO highlights (
      slug, title_json, description_json, cover_media_id, cover_url, accent,
      status, sort_order, filter_json, created_by, updated_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      slug,
      JSON.stringify(ringTitle),
      JSON.stringify({ ru: '', ro: '', en: '' }),
      coverMediaId,
      ringImage,
      input.ring_accent || 'teal',
      hlStatus,
      sortOrder,
      JSON.stringify(input.filter || {}),
      adminId,
      adminId,
      now,
      now,
    ]
  );

  const highlightId = Number(hlRes.lastInsertRowid);

  for (let idx = 0; idx < slides.length; idx++) {
    const slide = slides[idx];
    const slideMediaId = (await ensureImageMediaRow(slide.image_url, adminId, now)) ?? coverMediaId;
    const slideSlug = await makeUniqueStorySlug(`${slug}-s${idx + 1}`);
    const descObj: LocalizedTextMap = {
      ru: (slide.bullets?.ru ?? []).join('\n'),
      ro: (slide.bullets?.ro ?? []).join('\n'),
      en: (slide.bullets?.en ?? []).join('\n'),
    };
    const stRes = await db.run(
      `INSERT INTO stories (
        slug, internal_name, title_json, subtitle_json, description_json, badge_json, bullets_json,
        content_type, media_type, media_id, media_url, status, show_in_active_feed,
        active_from, active_until, priority, photo_duration_seconds,
        cta_type, cta_label_json, filter_json, created_by, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'recommendation', 'image', ?, ?, ?, ?, ?, ?, ?, 6, 'tours', ?, ?, ?, ?, ?, ?)`,
      [
        slideSlug,
        slide.title.ru || slideSlug,
        JSON.stringify(slide.title),
        JSON.stringify(slide.subtitle),
        JSON.stringify(descObj),
        JSON.stringify(slide.badge),
        JSON.stringify(slide.bullets),
        slideMediaId,
        slide.image_url,
        storyStatus,
        isActive,
        input.starts_at || null,
        input.ends_at || null,
        sortOrder + idx,
        JSON.stringify(slide.cta_text),
        JSON.stringify(slide.filter || input.filter || {}),
        adminId,
        adminId,
        now,
        now,
      ]
    );

    await db.run(
      `INSERT INTO highlight_stories (highlight_id, story_id, sort_order, added_at)
       VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      [highlightId, Number(stRes.lastInsertRowid), (idx + 1) * 10, now]
    );
  }

  return (await getStoryById(highlightId))!;
}

export async function updateStory(
  id: number,
  input: Partial<StoryInput>,
  adminId: number | null
): Promise<StoryRecord | null> {
  const existing = await getStoryById(id);
  if (!existing) return null;

  const db = await getAppDb();
  const now = new Date().toISOString();
  const ringTitle = input.ring_title ? normalizeLoc(input.ring_title) : existing.ring_title;
  const ringImage = input.ring_image_url !== undefined ? cleanText(input.ring_image_url) : existing.ring_image_url;
  const filter = input.filter !== undefined ? input.filter : existing.filter;
  const sortOrder = input.sort_order !== undefined ? Number(input.sort_order) : existing.sort_order;
  const isActive =
    input.is_active !== undefined ? (input.is_active === false || input.is_active === 0 ? 0 : 1) : existing.is_active;
  const coverMediaId = await ensureImageMediaRow(ringImage, adminId, now);

  await db.run(
    `UPDATE highlights SET
      title_json = ?,
      cover_media_id = ?,
      cover_url = ?,
      accent = ?,
      status = ?,
      sort_order = ?,
      filter_json = ?,
      updated_by = ?,
      updated_at = ?
     WHERE id = ?`,
    [
      JSON.stringify(ringTitle),
      coverMediaId,
      ringImage,
      input.ring_accent ?? existing.ring_accent,
      isActive ? 'published' : 'hidden',
      sortOrder,
      JSON.stringify(filter),
      adminId,
      now,
      id,
    ]
  );

  if (input.slides) {
    const slides = normalizeSlides(input.slides, ringImage);
    const currentLinks = await db.query<{ story_id: number }>(
      'SELECT story_id FROM highlight_stories WHERE highlight_id = ? ORDER BY sort_order ASC, id ASC',
      [id]
    );

    await db.run('DELETE FROM highlight_stories WHERE highlight_id = ?', [id]);

    for (let idx = 0; idx < slides.length; idx++) {
      const slide = slides[idx];
      const slideMediaId = (await ensureImageMediaRow(slide.image_url, adminId, now)) ?? coverMediaId;
      const descObj: LocalizedTextMap = {
        ru: (slide.bullets?.ru ?? []).join('\n'),
        ro: (slide.bullets?.ro ?? []).join('\n'),
        en: (slide.bullets?.en ?? []).join('\n'),
      };
      const existingStoryId = currentLinks[idx]?.story_id;
      let targetStoryId: number;
      if (existingStoryId) {
        await db.run(
          `UPDATE stories SET
            internal_name = ?,
            title_json = ?,
            subtitle_json = ?,
            description_json = ?,
            badge_json = ?,
            bullets_json = ?,
            media_id = ?,
            media_url = ?,
            status = ?,
            show_in_active_feed = ?,
            active_from = ?,
            active_until = ?,
            cta_label_json = ?,
            filter_json = ?,
            updated_by = ?,
            updated_at = ?
           WHERE id = ?`,
          [
            slide.title.ru || `slide-${idx + 1}`,
            JSON.stringify(slide.title),
            JSON.stringify(slide.subtitle),
            JSON.stringify(descObj),
            JSON.stringify(slide.badge),
            JSON.stringify(slide.bullets),
            slideMediaId,
            slide.image_url,
            isActive ? 'published' : 'draft',
            isActive,
            input.starts_at !== undefined ? input.starts_at : existing.starts_at,
            input.ends_at !== undefined ? input.ends_at : existing.ends_at,
            JSON.stringify(slide.cta_text),
            JSON.stringify(slide.filter || filter),
            adminId,
            now,
            existingStoryId,
          ]
        );
        targetStoryId = existingStoryId;
      } else {
        const slideSlug = await makeUniqueStorySlug(`${existing.slug}-s${idx + 1}`);
        const stRes = await db.run(
          `INSERT INTO stories (
            slug, internal_name, title_json, subtitle_json, description_json, badge_json, bullets_json,
            content_type, media_type, media_id, media_url, status, show_in_active_feed,
            active_from, active_until, priority, photo_duration_seconds,
            cta_type, cta_label_json, filter_json, created_by, updated_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'recommendation', 'image', ?, ?, ?, ?, ?, ?, ?, 6, 'tours', ?, ?, ?, ?, ?, ?)`,
          [
            slideSlug,
            slide.title.ru || slideSlug,
            JSON.stringify(slide.title),
            JSON.stringify(slide.subtitle),
            JSON.stringify(descObj),
            JSON.stringify(slide.badge),
            JSON.stringify(slide.bullets),
            slideMediaId,
            slide.image_url,
            isActive ? 'published' : 'draft',
            isActive,
            input.starts_at !== undefined ? input.starts_at : existing.starts_at,
            input.ends_at !== undefined ? input.ends_at : existing.ends_at,
            sortOrder + idx,
            JSON.stringify(slide.cta_text),
            JSON.stringify(slide.filter || filter),
            adminId,
            adminId,
            now,
            now,
          ]
        );
        targetStoryId = Number(stRes.lastInsertRowid);
      }
      await db.run(
        `INSERT INTO highlight_stories (highlight_id, story_id, sort_order, added_at)
         VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
        [id, targetStoryId, (idx + 1) * 10, now]
      );
    }
  } else if (input.is_active !== undefined || input.starts_at !== undefined || input.ends_at !== undefined) {
    await db.run(
      `UPDATE stories SET
        status = ?,
        show_in_active_feed = ?,
        active_from = ?,
        active_until = ?,
        updated_by = ?,
        updated_at = ?
       WHERE id IN (SELECT story_id FROM highlight_stories WHERE highlight_id = ?)`,
      [
        isActive ? 'published' : 'draft',
        isActive,
        input.starts_at !== undefined ? input.starts_at : existing.starts_at,
        input.ends_at !== undefined ? input.ends_at : existing.ends_at,
        adminId,
        now,
        id,
      ]
    );
  }

  return getStoryById(id);
}

export async function deleteStory(id: number): Promise<boolean> {
  const db = await getAppDb();
  const res = await db.run('DELETE FROM highlights WHERE id = ?', [id]);
  return Number(res.changes || 0) > 0;
}
