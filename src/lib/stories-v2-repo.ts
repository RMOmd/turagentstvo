import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getAppDb, type AppDb } from './db';
import { cleanText } from './text-clean';
import { ensureStoriesSeeded } from './stories-repo';
import { resolveSafeUploadFilePath, resolveUploadsDir } from './uploads';
import type { AdminRole, LocalizedBulletsMap, LocalizedTextMap, StoryRingAccent } from '@/types/admin';
import type { HotelSearchParams } from '@/types/travel';
import type {
  CollectionRecord,
  CollectionStatus,
  HighlightRecord,
  HighlightStatus,
  LinkedHotelPreview,
  PublicStoriesOverview,
  StoriesModuleSettings,
  StoryContentType,
  StoryCtaType,
  StoryEventType,
  StoryItemRecord,
  StoryMediaRecord,
  StoryMediaType,
  StoryStatus,
  StoryTextPosition,
} from '@/types/stories';

export const ALLOWED_STORY_EVENT_TYPES: ReadonlySet<StoryEventType> = new Set([
  'highlights_impression',
  'highlight_open',
  'highlight_complete',
  'story_open',
  'story_view_complete',
  'story_skip',
  'story_previous',
  'story_next',
  'story_pause',
  'story_resume',
  'story_cta_click',
  'hotel_open',
  'destination_open',
  'promotion_open',
  'collection_open',
  'collection_complete',
]);

export const DEFAULT_STORIES_SETTINGS: StoriesModuleSettings = {
  editor_can_publish: true,
  editor_can_delete: false,
  editor_can_manage_collections: true,
  default_photo_duration: 6,
  video_completion_threshold: 90,
  max_video_mb: 40,
};

function safeParseJson<T>(raw: unknown, fallback: T): T {
  try {
    if (typeof raw === 'string' && raw.trim()) {
      return JSON.parse(raw) as T;
    }
  } catch {
    // ignore malformed JSON
  }
  return fallback;
}

export function normalizeLocalizedText(
  map?: Partial<LocalizedTextMap> | null,
  fallbackRu = ''
): LocalizedTextMap {
  const ru = cleanText(map?.ru || map?.en || map?.ro || fallbackRu);
  const ro = cleanText(map?.ro || '') || ru;
  const en = cleanText(map?.en || '') || ru;
  return { ru, ro, en };
}

export function normalizeLocalizedBullets(map?: Partial<LocalizedBulletsMap> | null): LocalizedBulletsMap {
  const cleanList = (arr?: string[]) => (arr ?? []).map((item) => cleanText(item)).filter(Boolean);
  const ru = cleanList(map?.ru);
  const ro = cleanList(map?.ro);
  const en = cleanList(map?.en);
  return {
    ru,
    ro: ro.length > 0 ? ro : ru,
    en: en.length > 0 ? en : ru,
  };
}

/**
 * Валидирует внешнюю ссылку или внутренний относительный путь.
 * Отклоняет javascript:, data:, http:, userinfo и приватные/локальные IP-адреса.
 */
export function safeStoryActionUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = cleanText(raw);
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === '::1' ||
      host.startsWith('[fe80:') ||
      host.startsWith('[fc') ||
      host.startsWith('[fd')
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function validateViewerId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(trimmed)) return null;
  return trimmed;
}

function parseStartMs(value: string | null | undefined): number | null {
  if (!value || !value.trim()) return null;
  const trimmed = value.trim();
  const iso = trimmed.length === 10 ? `${trimmed}T00:00:00.000Z` : trimmed;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : null;
}

function parseEndMs(value: string | null | undefined): number | null {
  if (!value || !value.trim()) return null;
  const trimmed = value.trim();
  const iso = trimmed.length === 10 ? `${trimmed}T23:59:59.999Z` : trimmed;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : null;
}

export function isStoryActiveInFeed(
  row: {
    status: string;
    show_in_active_feed: number;
    active_from: string | null;
    active_until: string | null;
  },
  nowMs = Date.now()
): boolean {
  if (Number(row.show_in_active_feed) !== 1) return false;
  if (row.status !== 'published' && row.status !== 'scheduled') return false;
  const fromMs = parseStartMs(row.active_from);
  const untilMs = parseEndMs(row.active_until);
  if (row.status === 'scheduled' && (!fromMs || fromMs > nowMs)) return false;
  if (fromMs && fromMs > nowMs) return false;
  if (untilMs && untilMs < nowMs) return false;
  return true;
}

export function isStoryVisibleInsideCollectionOrHighlight(
  row: {
    status: string;
    active_from: string | null;
  },
  nowMs = Date.now()
): boolean {
  if (row.status === 'draft' || row.status === 'archived') return false;
  if (row.status === 'scheduled') {
    const fromMs = parseStartMs(row.active_from);
    if (!fromMs || fromMs > nowMs) return false;
  }
  return true;
}

async function makeUniqueSlug(
  db: AppDb,
  table: 'stories' | 'highlights' | 'collections',
  raw: string | undefined,
  fallbackPrefix: string,
  excludeId?: number
): Promise<string> {
  const base =
    cleanText(raw)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || `${fallbackPrefix}-${Date.now()}`;
  let slug = base;
  let n = 1;
  while (true) {
    const hit = excludeId
      ? await db.get(`SELECT 1 FROM ${table} WHERE slug = ? AND id != ?`, [slug, excludeId])
      : await db.get(`SELECT 1 FROM ${table} WHERE slug = ?`, [slug]);
    if (!hit) return slug;
    slug = `${base}-${++n}`;
  }
}

export async function getStoriesModuleSettings(): Promise<StoriesModuleSettings> {
  const db = await getAppDb();
  const row = await db.get<{ value_json: string }>(
    'SELECT value_json FROM stories_module_settings WHERE key = ? LIMIT 1',
    ['config']
  );
  if (!row) return { ...DEFAULT_STORIES_SETTINGS };
  const parsed = safeParseJson<Partial<StoriesModuleSettings>>(row.value_json, {});
  return {
    editor_can_publish: parsed.editor_can_publish ?? DEFAULT_STORIES_SETTINGS.editor_can_publish,
    editor_can_delete: parsed.editor_can_delete ?? DEFAULT_STORIES_SETTINGS.editor_can_delete,
    editor_can_manage_collections:
      parsed.editor_can_manage_collections ?? DEFAULT_STORIES_SETTINGS.editor_can_manage_collections,
    default_photo_duration: Math.min(20, Math.max(3, Number(parsed.default_photo_duration ?? 6))),
    video_completion_threshold: Math.min(100, Math.max(50, Number(parsed.video_completion_threshold ?? 90))),
    max_video_mb: Math.min(100, Math.max(5, Number(parsed.max_video_mb ?? 40))),
  };
}

export async function updateStoriesModuleSettings(
  patch: Partial<StoriesModuleSettings>
): Promise<StoriesModuleSettings> {
  const current = await getStoriesModuleSettings();
  const next: StoriesModuleSettings = {
    editor_can_publish:
      patch.editor_can_publish !== undefined ? Boolean(patch.editor_can_publish) : current.editor_can_publish,
    editor_can_delete:
      patch.editor_can_delete !== undefined ? Boolean(patch.editor_can_delete) : current.editor_can_delete,
    editor_can_manage_collections:
      patch.editor_can_manage_collections !== undefined
        ? Boolean(patch.editor_can_manage_collections)
        : current.editor_can_manage_collections,
    default_photo_duration:
      patch.default_photo_duration !== undefined
        ? Math.min(20, Math.max(3, Math.round(Number(patch.default_photo_duration) || 6)))
        : current.default_photo_duration,
    video_completion_threshold:
      patch.video_completion_threshold !== undefined
        ? Math.min(100, Math.max(50, Math.round(Number(patch.video_completion_threshold) || 90)))
        : current.video_completion_threshold,
    max_video_mb:
      patch.max_video_mb !== undefined
        ? Math.min(100, Math.max(5, Math.round(Number(patch.max_video_mb) || 40)))
        : current.max_video_mb,
  };
  const db = await getAppDb();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO stories_module_settings (key, value_json, updated_at)
     VALUES ('config', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    [JSON.stringify(next), now]
  );
  return next;
}

export function checkStoryPermission(
  role: AdminRole,
  action: 'publish' | 'delete' | 'collections' | 'settings',
  settings: StoriesModuleSettings = DEFAULT_STORIES_SETTINGS
): { allowed: boolean; reason?: string } {
  if (role === 'superadmin') return { allowed: true };
  if (action === 'settings') {
    return { allowed: false, reason: 'Только суперадминистратор может менять системные настройки Stories' };
  }
  if (action === 'publish' && !settings.editor_can_publish) {
    return { allowed: false, reason: 'Редактору запрещена публикация и изменение статуса публикации (обратитесь к администратору)' };
  }
  if (action === 'delete' && !settings.editor_can_delete) {
    return { allowed: false, reason: 'Редактору запрещено удаление сущностей (разрешено только архивирование)' };
  }
  if (action === 'collections' && !settings.editor_can_manage_collections) {
    return { allowed: false, reason: 'Редактору запрещено управление сериями (Collections)' };
  }
  return { allowed: true };
}

/* ==================== MEDIA REPOSITORY ==================== */

export interface CreateStoryMediaInput {
  storage_key: string;
  media_url: string;
  media_type: StoryMediaType;
  mime_type: string;
  file_size: number;
  width?: number | null;
  height?: number | null;
  duration_seconds?: number | null;
  poster_storage_key?: string | null;
  poster_url?: string | null;
  alt_text?: Partial<LocalizedTextMap>;
  focal_point_x?: number;
  focal_point_y?: number;
}

function mapMediaRow(row: Record<string, unknown>, usageCount = 0): StoryMediaRecord {
  return {
    id: Number(row.id),
    storage_key: String(row.storage_key),
    media_url: String(row.media_url),
    media_type: (String(row.media_type) as StoryMediaType) || 'image',
    mime_type: String(row.mime_type || 'image/jpeg'),
    file_size: Number(row.file_size ?? 0),
    width: row.width != null ? Number(row.width) : null,
    height: row.height != null ? Number(row.height) : null,
    duration_seconds: row.duration_seconds != null ? Number(row.duration_seconds) : null,
    poster_storage_key: row.poster_storage_key ? String(row.poster_storage_key) : null,
    poster_url: row.poster_url ? String(row.poster_url) : null,
    alt_text: safeParseJson<LocalizedTextMap>(row.alt_text_json, { ru: '', ro: '', en: '' }),
    focal_point_x: Number(row.focal_point_x ?? 50),
    focal_point_y: Number(row.focal_point_y ?? 50),
    created_by: row.created_by != null ? Number(row.created_by) : null,
    created_at: String(row.created_at),
    usage_count: usageCount,
  };
}

export async function getMediaUsageCount(mediaId: number): Promise<number> {
  const db = await getAppDb();
  const sCnt = (await db.get<{ c: number }>('SELECT COUNT(*) as c FROM stories WHERE media_id = ?', [mediaId]))?.c ?? 0;
  const hCnt = (await db.get<{ c: number }>('SELECT COUNT(*) as c FROM highlights WHERE cover_media_id = ?', [mediaId]))?.c ?? 0;
  const cCnt = (await db.get<{ c: number }>('SELECT COUNT(*) as c FROM collections WHERE cover_media_id = ?', [mediaId]))?.c ?? 0;
  return Number(sCnt) + Number(hCnt) + Number(cCnt);
}

export async function getStoryMediaById(id: number): Promise<StoryMediaRecord | null> {
  const db = await getAppDb();
  const row = await db.get<Record<string, unknown>>('SELECT * FROM story_media WHERE id = ?', [id]);
  if (!row) return null;
  return mapMediaRow(row, await getMediaUsageCount(id));
}

export async function registerStoryMedia(
  input: CreateStoryMediaInput,
  adminId: number | null
): Promise<StoryMediaRecord> {
  const db = await getAppDb();
  const now = new Date().toISOString();
  const alt = normalizeLocalizedText(input.alt_text);
  const existing = await db.get<Record<string, unknown>>(
    'SELECT * FROM story_media WHERE storage_key = ? LIMIT 1',
    [input.storage_key]
  );
  if (existing) {
    return mapMediaRow(existing, await getMediaUsageCount(Number(existing.id)));
  }
  const res = await db.run(
    `INSERT INTO story_media (
      storage_key, media_url, media_type, mime_type, file_size, width, height,
      duration_seconds, poster_storage_key, poster_url, alt_text_json,
      focal_point_x, focal_point_y, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.storage_key,
      cleanText(input.media_url),
      input.media_type,
      cleanText(input.mime_type),
      Number(input.file_size ?? 0),
      input.width ?? null,
      input.height ?? null,
      input.duration_seconds ?? null,
      input.poster_storage_key ?? null,
      input.poster_url ? cleanText(input.poster_url) : null,
      JSON.stringify(alt),
      Math.min(100, Math.max(0, Number(input.focal_point_x ?? 50))),
      Math.min(100, Math.max(0, Number(input.focal_point_y ?? 50))),
      adminId,
      now,
    ]
  );
  return (await getStoryMediaById(Number(res.lastInsertRowid)))!;
}

export async function ensureUrlMediaRecord(
  rawUrl: string,
  mediaType: StoryMediaType = 'image',
  adminId: number | null = null,
  posterUrl?: string | null
): Promise<number | null> {
  const url = cleanText(rawUrl);
  if (!url) return null;
  const db = await getAppDb();
  const byUrl = await db.get<{ id: number }>('SELECT id FROM story_media WHERE media_url = ? LIMIT 1', [url]);
  if (byUrl) return byUrl.id;

  const storageKey = url.startsWith('/uploads/')
    ? url.replace(/^\/uploads\//, '')
    : `url:${crypto.createHash('sha1').update(url).digest('hex')}`;
  const mime = mediaType === 'video' ? 'video/mp4' : 'image/jpeg';
  const created = await registerStoryMedia(
    {
      storage_key: storageKey,
      media_url: url,
      media_type: mediaType,
      mime_type: mime,
      file_size: 0,
      poster_url: posterUrl ?? null,
    },
    adminId
  );
  return created.id;
}

export async function listStoryMedia(opts?: {
  type?: StoryMediaType;
  search?: string;
}): Promise<StoryMediaRecord[]> {
  await ensureStoriesSeeded();
  const db = await getAppDb();
  const clauses: string[] = [];
  const params: Array<string> = [];
  if (opts?.type === 'image' || opts?.type === 'video') {
    clauses.push('m.media_type = ?');
    params.push(opts.type);
  }
  if (opts?.search?.trim()) {
    clauses.push('(LOWER(m.media_url) LIKE LOWER(?) OR LOWER(m.storage_key) LIKE LOWER(?) OR LOWER(m.alt_text_json) LIKE LOWER(?))');
    const q = `%${opts.search.trim()}%`;
    params.push(q, q, q);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.query<Record<string, unknown>>(
    `SELECT m.*,
      (SELECT COUNT(*) FROM stories s WHERE s.media_id = m.id) +
      (SELECT COUNT(*) FROM highlights h WHERE h.cover_media_id = m.id) +
      (SELECT COUNT(*) FROM collections c WHERE c.cover_media_id = m.id) AS usage_count
     FROM story_media m
     ${where}
     ORDER BY m.created_at DESC, m.id DESC`,
    params
  );

  return rows.map((row) => mapMediaRow(row, Number(row.usage_count ?? 0)));
}

export async function deleteStoryMedia(
  id: number
): Promise<{ deleted: boolean; reason?: 'not_found' | 'in_use'; usage_count?: number }> {
  const media = await getStoryMediaById(id);
  if (!media) return { deleted: false, reason: 'not_found' };
  const usage = await getMediaUsageCount(id);
  if (usage > 0) return { deleted: false, reason: 'in_use', usage_count: usage };

  const db = await getAppDb();
  await db.run('DELETE FROM story_media WHERE id = ?', [id]);

  const safeRemove = async (key: string | null) => {
    if (!key || key.startsWith('url:') || !key.startsWith('stories/')) return;
    const stillUsed = await db.get(
      'SELECT 1 FROM story_media WHERE storage_key = ? OR poster_storage_key = ? LIMIT 1',
      [key, key]
    );
    if (stillUsed) return;
    const resolved = resolveSafeUploadFilePath(key.split('/'));
    if (resolved) {
      await fs.unlink(resolved.filePath).catch(() => undefined);
    }
  };

  await safeRemove(media.storage_key);
  await safeRemove(media.poster_storage_key);
  return { deleted: true };
}

export async function cleanupUnusedStoryMedia(): Promise<{ deletedCount: number; freedBytes: number }> {
  const all = await listStoryMedia();
  let deletedCount = 0;
  let freedBytes = 0;
  for (const item of all) {
    if ((item.usage_count ?? 0) === 0 && !item.storage_key.startsWith('url:')) {
      const res = await deleteStoryMedia(item.id);
      if (res.deleted) {
        deletedCount += 1;
        freedBytes += item.file_size;
      }
    }
  }

  const storiesDir = path.join(resolveUploadsDir(), 'stories');
  try {
    const files = await fs.readdir(storiesDir);
    const db = await getAppDb();
    for (const fileName of files) {
      const url = `/uploads/stories/${fileName}`;
      const key = `stories/${fileName}`;
      const usedInMedia = await db.get(
        'SELECT 1 FROM story_media WHERE storage_key = ? OR poster_storage_key = ? OR media_url = ? LIMIT 1',
        [key, key, url]
      );
      const usedInStories = await db.get(
        'SELECT 1 FROM stories WHERE media_url = ? OR poster_url = ? LIMIT 1',
        [url, url]
      );
      const usedInHighlights = await db.get('SELECT 1 FROM highlights WHERE cover_url = ? LIMIT 1', [url]);
      if (!usedInMedia && !usedInStories && !usedInHighlights) {
        const abs = path.join(storiesDir, fileName);
        const st = await fs.stat(abs).catch(() => null);
        await fs.unlink(abs).catch(() => undefined);
        deletedCount += 1;
        freedBytes += st?.size ?? 0;
      }
    }
  } catch {
    // directory might not exist yet
  }
  return { deletedCount, freedBytes };
}

/* ==================== STORIES REPOSITORY ==================== */

export interface StoryItemInput {
  slug?: string;
  internal_name?: string;
  title: Partial<LocalizedTextMap>;
  subtitle?: Partial<LocalizedTextMap>;
  description?: Partial<LocalizedTextMap>;
  caption?: Partial<LocalizedTextMap>;
  badge?: Partial<LocalizedTextMap>;
  bullets?: Partial<LocalizedBulletsMap>;
  content_type?: StoryContentType;
  media_type?: StoryMediaType;
  media_id?: number | null;
  media_url: string;
  poster_url?: string | null;
  alt_text?: Partial<LocalizedTextMap>;
  focal_point_x?: number;
  focal_point_y?: number;
  duration_seconds?: number | null;
  text_position?: StoryTextPosition;
  status?: StoryStatus;
  show_in_active_feed?: boolean | number;
  active_from?: string | null;
  active_until?: string | null;
  timezone?: string;
  priority?: number;
  photo_duration_seconds?: number;
  hotel_id?: number | null;
  country_code?: string | null;
  resort_city?: string | null;
  region?: string | null;
  offer_title?: Partial<LocalizedTextMap> | null;
  offer_price?: number | null;
  offer_currency?: 'MDL' | 'USD' | 'EUR' | null;
  offer_date_from?: string | null;
  offer_date_to?: string | null;
  offer_nights?: number | null;
  offer_guests?: number | null;
  offer_board?: string | null;
  offer_valid_from?: string | null;
  offer_valid_until?: string | null;
  offer_url?: string | null;
  cta_type?: StoryCtaType;
  cta_label?: Partial<LocalizedTextMap>;
  cta_url?: string | null;
  filter?: Partial<HotelSearchParams>;
  highlight_ids?: number[];
  collection_ids?: number[];
}

async function fetchHotelPreviewMap(hotelIds: number[]): Promise<Map<number, LinkedHotelPreview>> {
  const map = new Map<number, LinkedHotelPreview>();
  const uniq = Array.from(new Set(hotelIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (uniq.length === 0) return map;
  const db = await getAppDb();
  const placeholders = uniq.map(() => '?').join(',');
  const rows = await db.query<Record<string, unknown>>(
    `SELECT id, name, country, country_code, city, stars, overall_score, image_url, status, is_closed, base_price_night_rub
     FROM hotels WHERE id IN (${placeholders})`,
    uniq
  );

  for (const r of rows) {
    map.set(Number(r.id), {
      id: Number(r.id),
      name: cleanText(String(r.name || '')),
      country: cleanText(String(r.country || '')),
      country_code: String(r.country_code || ''),
      city: cleanText(String(r.city || '')),
      stars: Number(r.stars ?? 0),
      overall_score: Number(r.overall_score ?? 0),
      image_url: r.image_url ? String(r.image_url) : null,
      status: String(r.status || 'published') === 'draft' ? 'draft' : 'published',
      is_closed: Number(r.is_closed ?? 0),
      base_price_night_rub: Number(r.base_price_night_rub ?? 0),
    });
  }
  return map;
}

async function hydrateStories(
  rows: Record<string, unknown>[],
  opts?: { forPublic?: boolean }
): Promise<StoryItemRecord[]> {
  if (rows.length === 0) return [];
  const db = await getAppDb();
  const storyIds = rows.map((r) => Number(r.id));
  const placeholders = storyIds.map(() => '?').join(',');

  const hlLinks = await db.query<{ story_id: number; highlight_id: number }>(
    `SELECT story_id, highlight_id FROM highlight_stories WHERE story_id IN (${placeholders})`,
    storyIds
  );
  const colLinks = await db.query<{ story_id: number; collection_id: number }>(
    `SELECT story_id, collection_id FROM collection_stories WHERE story_id IN (${placeholders})`,
    storyIds
  );

  const hlMap = new Map<number, number[]>();
  for (const l of hlLinks) {
    const sid = Number(l.story_id);
    const arr = hlMap.get(sid) ?? [];
    arr.push(Number(l.highlight_id));
    hlMap.set(sid, arr);
  }
  const colMap = new Map<number, number[]>();
  for (const l of colLinks) {
    const sid = Number(l.story_id);
    const arr = colMap.get(sid) ?? [];
    arr.push(Number(l.collection_id));
    colMap.set(sid, arr);
  }

  const mediaIds = Array.from(
    new Set(rows.map((r) => (r.media_id != null ? Number(r.media_id) : 0)).filter((id) => id > 0))
  );
  const mediaMap = new Map<number, Record<string, unknown>>();
  if (mediaIds.length > 0) {
    const mPh = mediaIds.map(() => '?').join(',');
    const mRows = await db.query<Record<string, unknown>>(
      `SELECT * FROM story_media WHERE id IN (${mPh})`,
      mediaIds
    );
    for (const m of mRows) mediaMap.set(Number(m.id), m);
  }

  const hotelMap = await fetchHotelPreviewMap(rows.map((r) => (r.hotel_id != null ? Number(r.hotel_id) : 0)));
  const nowMs = Date.now();
  const forPublic = Boolean(opts?.forPublic);

  return rows.map((r) => {
    const id = Number(r.id);
    const mediaId = r.media_id != null ? Number(r.media_id) : null;
    const mediaRow = mediaId ? mediaMap.get(mediaId) : undefined;
    const hotelId = r.hotel_id != null ? Number(r.hotel_id) : null;
    const rawHotel = hotelId ? hotelMap.get(hotelId) ?? null : null;
    const hotelIsAvailable = Boolean(rawHotel && rawHotel.status === 'published' && rawHotel.is_closed === 0);
    const linkedHotel = forPublic ? (hotelIsAvailable ? rawHotel : null) : rawHotel;

    const offerValidUntil = r.offer_valid_until ? String(r.offer_valid_until) : null;
    const endOfferMs = parseEndMs(offerValidUntil);
    const offerExpired = Boolean(endOfferMs && endOfferMs < nowMs);

    const ctaType = (String(r.cta_type || 'none') as StoryCtaType) || 'none';
    const rawCtaUrl = r.cta_url ? safeStoryActionUrl(String(r.cta_url)) : null;
    const rawOfferUrl = r.offer_url ? safeStoryActionUrl(String(r.offer_url)) : null;

    let ctaAvailable = ctaType !== 'none';
    if ((ctaType === 'hotel' || ctaType === 'booking') && hotelId && !hotelIsAvailable) {
      ctaAvailable = false;
    }
    if (ctaType === 'external_url' && !rawCtaUrl) {
      ctaAvailable = false;
    }
    if ((ctaType === 'promotion' || ctaType === 'get_offer') && offerExpired) {
      ctaAvailable = false;
    }

    return {
      id,
      slug: String(r.slug),
      internal_name: cleanText(String(r.internal_name || '')),
      title: safeParseJson<LocalizedTextMap>(r.title_json, { ru: '', ro: '', en: '' }),
      subtitle: safeParseJson<LocalizedTextMap>(r.subtitle_json, { ru: '', ro: '', en: '' }),
      description: safeParseJson<LocalizedTextMap>(r.description_json, { ru: '', ro: '', en: '' }),
      caption: safeParseJson<LocalizedTextMap>(r.caption_json, { ru: '', ro: '', en: '' }),
      badge: safeParseJson<LocalizedTextMap>(r.badge_json, { ru: '', ro: '', en: '' }),
      bullets: safeParseJson<LocalizedBulletsMap>(r.bullets_json, { ru: [], ro: [], en: [] }),
      content_type: (String(r.content_type || 'general') as StoryContentType) || 'general',
      media_type: (String(r.media_type || 'image') as StoryMediaType) || 'image',
      media_id: mediaId,
      media_url: String(r.media_url || ''),
      poster_url: r.poster_url ? String(r.poster_url) : mediaRow?.poster_url ? String(mediaRow.poster_url) : null,
      alt_text: mediaRow
        ? safeParseJson<LocalizedTextMap>(mediaRow.alt_text_json, { ru: '', ro: '', en: '' })
        : { ru: '', ro: '', en: '' },
      focal_point_x: mediaRow ? Number(mediaRow.focal_point_x ?? 50) : 50,
      focal_point_y: mediaRow ? Number(mediaRow.focal_point_y ?? 50) : 50,
      duration_seconds: mediaRow?.duration_seconds != null ? Number(mediaRow.duration_seconds) : null,
      text_position: (String(r.text_position || 'bottom') as StoryTextPosition) || 'bottom',
      status: (String(r.status || 'draft') as StoryStatus) || 'draft',
      show_in_active_feed: Number(r.show_in_active_feed ?? 1),
      active_from: r.active_from ? String(r.active_from) : null,
      active_until: r.active_until ? String(r.active_until) : null,
      timezone: String(r.timezone || 'Europe/Chisinau'),
      priority: Number(r.priority ?? 100),
      photo_duration_seconds: Number(r.photo_duration_seconds ?? 6),
      hotel_id: hotelId,
      linked_hotel: linkedHotel,
      country_code: r.country_code ? String(r.country_code) : null,
      resort_city: r.resort_city ? cleanText(String(r.resort_city)) : null,
      region: r.region ? cleanText(String(r.region)) : null,
      offer_title: r.offer_title_json ? safeParseJson<LocalizedTextMap>(r.offer_title_json, { ru: '', ro: '', en: '' }) : null,
      offer_price: forPublic && offerExpired ? null : r.offer_price != null ? Number(r.offer_price) : null,
      offer_currency: (r.offer_currency as 'MDL' | 'USD' | 'EUR' | null) ?? null,
      offer_date_from: r.offer_date_from ? String(r.offer_date_from) : null,
      offer_date_to: r.offer_date_to ? String(r.offer_date_to) : null,
      offer_nights: r.offer_nights != null ? Number(r.offer_nights) : null,
      offer_guests: r.offer_guests != null ? Number(r.offer_guests) : null,
      offer_board: r.offer_board ? cleanText(String(r.offer_board)) : null,
      offer_valid_from: r.offer_valid_from ? String(r.offer_valid_from) : null,
      offer_valid_until: offerValidUntil,
      offer_url: forPublic && offerExpired ? null : rawOfferUrl,
      offer_expired: offerExpired,
      cta_type: ctaType,
      cta_label: safeParseJson<LocalizedTextMap>(r.cta_label_json, { ru: '', ro: '', en: '' }),
      cta_url: rawCtaUrl,
      cta_available: ctaAvailable,
      filter: safeParseJson<Partial<HotelSearchParams>>(r.filter_json, {}),
      highlight_ids: hlMap.get(id) ?? [],
      collection_ids: colMap.get(id) ?? [],
      created_by: r.created_by != null ? Number(r.created_by) : null,
      updated_by: r.updated_by != null ? Number(r.updated_by) : null,
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    };
  });
}

export interface ListStoriesFilters {
  status?: StoryStatus | 'all';
  content_type?: StoryContentType | 'all';
  media_type?: StoryMediaType | 'all';
  highlight_id?: number;
  collection_id?: number;
  in_active_feed?: boolean;
  country_code?: string;
  search?: string;
}

export async function listStoriesV2(filters?: ListStoriesFilters): Promise<StoryItemRecord[]> {
  await ensureStoriesSeeded();
  const db = await getAppDb();
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.status && filters.status !== 'all') {
    clauses.push('s.status = ?');
    params.push(filters.status);
  }
  if (filters?.content_type && filters.content_type !== 'all') {
    clauses.push('s.content_type = ?');
    params.push(filters.content_type);
  }
  if (filters?.media_type && filters.media_type !== 'all') {
    clauses.push('s.media_type = ?');
    params.push(filters.media_type);
  }
  if (filters?.in_active_feed !== undefined) {
    clauses.push('s.show_in_active_feed = ?');
    params.push(filters.in_active_feed ? 1 : 0);
  }
  if (filters?.country_code?.trim()) {
    clauses.push('UPPER(s.country_code) = ?');
    params.push(filters.country_code.trim().toUpperCase());
  }
  if (filters?.highlight_id) {
    clauses.push('EXISTS (SELECT 1 FROM highlight_stories hs WHERE hs.story_id = s.id AND hs.highlight_id = ?)');
    params.push(filters.highlight_id);
  }
  if (filters?.collection_id) {
    clauses.push('EXISTS (SELECT 1 FROM collection_stories cs WHERE cs.story_id = s.id AND cs.collection_id = ?)');
    params.push(filters.collection_id);
  }
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim()}%`;
    clauses.push(
      '(LOWER(s.internal_name) LIKE LOWER(?) OR LOWER(s.slug) LIKE LOWER(?) OR LOWER(s.title_json) LIKE LOWER(?) OR LOWER(s.resort_city) LIKE LOWER(?))'
    );
    params.push(q, q, q, q);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.query<Record<string, unknown>>(
    `SELECT s.* FROM stories s ${where} ORDER BY s.priority ASC, s.updated_at DESC, s.id DESC`,
    params
  );

  return hydrateStories(rows, { forPublic: false });
}

export async function getStoryV2ById(
  id: number,
  opts?: { forPublic?: boolean }
): Promise<StoryItemRecord | null> {
  await ensureStoriesSeeded();
  const db = await getAppDb();
  const row = await db.get<Record<string, unknown>>('SELECT * FROM stories WHERE id = ?', [id]);
  if (!row) return null;
  if (opts?.forPublic) {
    const okInFeed = isStoryActiveInFeed(
      row as { status: string; show_in_active_feed: number; active_from: string | null; active_until: string | null }
    );
    const inPublishedHighlight = Boolean(
      await db.get(
        `SELECT 1 FROM highlight_stories hs
         JOIN highlights h ON h.id = hs.highlight_id
         WHERE hs.story_id = ? AND h.status = 'published' LIMIT 1`,
        [id]
      )
    );
    const inPublishedCollection = Boolean(
      await db.get(
        `SELECT 1 FROM collection_stories cs
         JOIN collections c ON c.id = cs.collection_id
         WHERE cs.story_id = ? AND c.status = 'published' LIMIT 1`,
        [id]
      )
    );
    if (!isStoryVisibleInsideCollectionOrHighlight(row as { status: string; active_from: string | null })) {
      return null;
    }
    if (!okInFeed && !inPublishedHighlight && !inPublishedCollection) {
      return null;
    }
  }
  return (await hydrateStories([row], { forPublic: Boolean(opts?.forPublic) }))[0] ?? null;
}

export async function getPublicActiveFeed(): Promise<StoryItemRecord[]> {
  await ensureStoriesSeeded();
  const db = await getAppDb();
  const rows = await db.query<Record<string, unknown>>(
    `SELECT * FROM stories
     WHERE show_in_active_feed = 1
       AND status IN ('published', 'scheduled')
     ORDER BY priority ASC, created_at DESC, id DESC`
  );
  const nowMs = Date.now();
  const visible = rows.filter((r) =>
    isStoryActiveInFeed(
      r as { status: string; show_in_active_feed: number; active_from: string | null; active_until: string | null },
      nowMs
    )
  );
  return hydrateStories(visible, { forPublic: true });
}

async function syncStoryMemberships(
  storyId: number,
  highlightIds: number[] | undefined,
  collectionIds: number[] | undefined,
  now: string
): Promise<void> {
  const db = await getAppDb();
  if (highlightIds !== undefined) {
    const uniq = Array.from(new Set(highlightIds.filter((id) => Number.isInteger(id) && id > 0)));
    const current = (
      await db.query<{ highlight_id: number }>('SELECT highlight_id FROM highlight_stories WHERE story_id = ?', [
        storyId,
      ])
    ).map((r) => Number(r.highlight_id));
    for (const hid of current) {
      if (!uniq.includes(hid)) {
        await db.run('DELETE FROM highlight_stories WHERE story_id = ? AND highlight_id = ?', [storyId, hid]);
      }
    }
    for (const hid of uniq) {
      const exists = await db.get('SELECT 1 FROM highlights WHERE id = ?', [hid]);
      if (!exists) continue;
      const maxRow = await db.get<{ m: number | null }>(
        'SELECT MAX(sort_order) as m FROM highlight_stories WHERE highlight_id = ?',
        [hid]
      );
      const maxOrder = maxRow?.m ?? 0;
      await db.run(
        `INSERT INTO highlight_stories (highlight_id, story_id, sort_order, added_at)
         VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
        [hid, storyId, maxOrder + 10, now]
      );
    }
  }

  if (collectionIds !== undefined) {
    const uniq = Array.from(new Set(collectionIds.filter((id) => Number.isInteger(id) && id > 0)));
    const current = (
      await db.query<{ collection_id: number }>(
        'SELECT collection_id FROM collection_stories WHERE story_id = ?',
        [storyId]
      )
    ).map((r) => Number(r.collection_id));
    for (const cid of current) {
      if (!uniq.includes(cid)) {
        await db.run('DELETE FROM collection_stories WHERE story_id = ? AND collection_id = ?', [storyId, cid]);
      }
    }
    for (const cid of uniq) {
      const exists = await db.get('SELECT 1 FROM collections WHERE id = ?', [cid]);
      if (!exists) continue;
      const maxRow = await db.get<{ m: number | null }>(
        'SELECT MAX(sort_order) as m FROM collection_stories WHERE collection_id = ?',
        [cid]
      );
      const maxOrder = maxRow?.m ?? 0;
      await db.run(
        `INSERT INTO collection_stories (collection_id, story_id, sort_order, added_at)
         VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
        [cid, storyId, maxOrder + 10, now]
      );
    }
  }
}

export async function createStoryV2(input: StoryItemInput, adminId: number | null): Promise<StoryItemRecord> {
  const db = await getAppDb();
  const now = new Date().toISOString();
  const settings = await getStoriesModuleSettings();
  const title = normalizeLocalizedText(input.title);
  const subtitle = normalizeLocalizedText(input.subtitle);
  const description = normalizeLocalizedText(input.description);
  const caption = normalizeLocalizedText(input.caption);
  const badge = normalizeLocalizedText(input.badge);
  const bullets = normalizeLocalizedBullets(input.bullets);
  const ctaLabel = normalizeLocalizedText(input.cta_label, '');
  const offerTitle = input.offer_title ? normalizeLocalizedText(input.offer_title) : null;

  const mediaUrl = cleanText(input.media_url);
  const mediaType: StoryMediaType = input.media_type === 'video' ? 'video' : 'image';
  const posterUrl = input.poster_url ? cleanText(input.poster_url) : null;
  const mediaId =
    input.media_id && Number.isInteger(input.media_id)
      ? input.media_id
      : await ensureUrlMediaRecord(mediaUrl, mediaType, adminId, posterUrl);

  const slug = await makeUniqueSlug(db, 'stories', input.slug || title.en || title.ru, 'story');
  const ctaUrl = safeStoryActionUrl(input.cta_url);
  const offerUrl = safeStoryActionUrl(input.offer_url);

  const res = await db.run(
    `INSERT INTO stories (
      slug, internal_name, title_json, subtitle_json, description_json, caption_json, badge_json, bullets_json,
      content_type, media_type, media_id, media_url, poster_url, text_position,
      status, show_in_active_feed, active_from, active_until, timezone, priority, photo_duration_seconds,
      hotel_id, country_code, resort_city, region,
      offer_title_json, offer_price, offer_currency, offer_date_from, offer_date_to,
      offer_nights, offer_guests, offer_board, offer_valid_from, offer_valid_until, offer_url,
      cta_type, cta_label_json, cta_url, filter_json, created_by, updated_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      slug,
      cleanText(input.internal_name) || title.ru || slug,
      JSON.stringify(title),
      JSON.stringify(subtitle),
      JSON.stringify(description),
      JSON.stringify(caption),
      JSON.stringify(badge),
      JSON.stringify(bullets),
      input.content_type || 'general',
      mediaType,
      mediaId,
      mediaUrl,
      posterUrl,
      input.text_position || 'bottom',
      input.status || 'draft',
      input.show_in_active_feed === false || input.show_in_active_feed === 0 ? 0 : 1,
      input.active_from || null,
      input.active_until || null,
      cleanText(input.timezone) || 'Europe/Chisinau',
      Number(input.priority ?? 100),
      Math.min(20, Math.max(3, Number(input.photo_duration_seconds ?? settings.default_photo_duration))),
      input.hotel_id || null,
      input.country_code ? cleanText(input.country_code).toUpperCase().slice(0, 4) : null,
      input.resort_city ? cleanText(input.resort_city) : null,
      input.region ? cleanText(input.region) : null,
      offerTitle ? JSON.stringify(offerTitle) : null,
      input.offer_price != null ? Number(input.offer_price) : null,
      input.offer_currency || null,
      input.offer_date_from || null,
      input.offer_date_to || null,
      input.offer_nights != null ? Number(input.offer_nights) : null,
      input.offer_guests != null ? Number(input.offer_guests) : null,
      input.offer_board ? cleanText(input.offer_board) : null,
      input.offer_valid_from || null,
      input.offer_valid_until || null,
      offerUrl,
      input.cta_type || 'none',
      JSON.stringify(ctaLabel),
      ctaUrl,
      JSON.stringify(input.filter || {}),
      adminId,
      adminId,
      now,
      now,
    ]
  );

  const storyId = Number(res.lastInsertRowid);
  await syncStoryMemberships(storyId, input.highlight_ids, input.collection_ids, now);

  if (input.country_code || input.resort_city || input.region) {
    await db.run('INSERT INTO story_destinations (story_id, country_code, region, city) VALUES (?, ?, ?, ?)', [
      storyId,
      input.country_code ? cleanText(input.country_code).toUpperCase() : null,
      input.region ? cleanText(input.region) : null,
      input.resort_city ? cleanText(input.resort_city) : null,
    ]);
  }

  return (await getStoryV2ById(storyId))!;
}

export async function updateStoryV2(
  id: number,
  input: Partial<StoryItemInput>,
  adminId: number | null
): Promise<StoryItemRecord | null> {
  const existing = await getStoryV2ById(id);
  if (!existing) return null;

  const db = await getAppDb();
  const now = new Date().toISOString();

  const title = input.title ? normalizeLocalizedText(input.title) : existing.title;
  const subtitle = input.subtitle ? normalizeLocalizedText(input.subtitle) : existing.subtitle;
  const description = input.description ? normalizeLocalizedText(input.description) : existing.description;
  const caption = input.caption ? normalizeLocalizedText(input.caption) : existing.caption;
  const badge = input.badge ? normalizeLocalizedText(input.badge) : existing.badge;
  const bullets = input.bullets ? normalizeLocalizedBullets(input.bullets) : existing.bullets;
  const ctaLabel = input.cta_label ? normalizeLocalizedText(input.cta_label) : existing.cta_label;
  const offerTitle =
    input.offer_title === null
      ? null
      : input.offer_title
        ? normalizeLocalizedText(input.offer_title)
        : existing.offer_title;

  const mediaUrl = input.media_url !== undefined ? cleanText(input.media_url) : existing.media_url;
  const mediaType: StoryMediaType = input.media_type ?? existing.media_type;
  const posterUrl =
    input.poster_url !== undefined ? (input.poster_url ? cleanText(input.poster_url) : null) : existing.poster_url;
  let mediaId = input.media_id !== undefined ? input.media_id : existing.media_id;
  if (input.media_url !== undefined && input.media_id === undefined) {
    mediaId = await ensureUrlMediaRecord(mediaUrl, mediaType, adminId, posterUrl);
  }

  const slug =
    input.slug && cleanText(input.slug) !== existing.slug
      ? await makeUniqueSlug(db, 'stories', input.slug, 'story', id)
      : existing.slug;

  const ctaUrl = input.cta_url !== undefined ? safeStoryActionUrl(input.cta_url) : existing.cta_url;
  const offerUrl = input.offer_url !== undefined ? safeStoryActionUrl(input.offer_url) : existing.offer_url;

  await db.run(
    `UPDATE stories SET
      slug = ?, internal_name = ?, title_json = ?, subtitle_json = ?, description_json = ?,
      caption_json = ?, badge_json = ?, bullets_json = ?, content_type = ?, media_type = ?,
      media_id = ?, media_url = ?, poster_url = ?, text_position = ?, status = ?,
      show_in_active_feed = ?, active_from = ?, active_until = ?, timezone = ?,
      priority = ?, photo_duration_seconds = ?, hotel_id = ?, country_code = ?,
      resort_city = ?, region = ?, offer_title_json = ?, offer_price = ?, offer_currency = ?,
      offer_date_from = ?, offer_date_to = ?, offer_nights = ?, offer_guests = ?,
      offer_board = ?, offer_valid_from = ?, offer_valid_until = ?, offer_url = ?,
      cta_type = ?, cta_label_json = ?, cta_url = ?, filter_json = ?, updated_by = ?, updated_at = ?
     WHERE id = ?`,
    [
      slug,
      input.internal_name !== undefined ? cleanText(input.internal_name) : existing.internal_name,
      JSON.stringify(title),
      JSON.stringify(subtitle),
      JSON.stringify(description),
      JSON.stringify(caption),
      JSON.stringify(badge),
      JSON.stringify(bullets),
      input.content_type ?? existing.content_type,
      mediaType,
      mediaId,
      mediaUrl,
      posterUrl,
      input.text_position ?? existing.text_position,
      input.status ?? existing.status,
      input.show_in_active_feed !== undefined
        ? input.show_in_active_feed === false || input.show_in_active_feed === 0
          ? 0
          : 1
        : existing.show_in_active_feed,
      input.active_from !== undefined ? input.active_from : existing.active_from,
      input.active_until !== undefined ? input.active_until : existing.active_until,
      input.timezone !== undefined ? cleanText(input.timezone) : existing.timezone,
      input.priority !== undefined ? Number(input.priority) : existing.priority,
      input.photo_duration_seconds !== undefined
        ? Math.min(20, Math.max(3, Number(input.photo_duration_seconds)))
        : existing.photo_duration_seconds,
      input.hotel_id !== undefined ? input.hotel_id : existing.hotel_id,
      input.country_code !== undefined
        ? input.country_code
          ? cleanText(input.country_code).toUpperCase().slice(0, 4)
          : null
        : existing.country_code,
      input.resort_city !== undefined ? (input.resort_city ? cleanText(input.resort_city) : null) : existing.resort_city,
      input.region !== undefined ? (input.region ? cleanText(input.region) : null) : existing.region,
      offerTitle ? JSON.stringify(offerTitle) : null,
      input.offer_price !== undefined ? (input.offer_price != null ? Number(input.offer_price) : null) : existing.offer_price,
      input.offer_currency !== undefined ? input.offer_currency : existing.offer_currency,
      input.offer_date_from !== undefined ? input.offer_date_from : existing.offer_date_from,
      input.offer_date_to !== undefined ? input.offer_date_to : existing.offer_date_to,
      input.offer_nights !== undefined ? input.offer_nights : existing.offer_nights,
      input.offer_guests !== undefined ? input.offer_guests : existing.offer_guests,
      input.offer_board !== undefined ? (input.offer_board ? cleanText(input.offer_board) : null) : existing.offer_board,
      input.offer_valid_from !== undefined ? input.offer_valid_from : existing.offer_valid_from,
      input.offer_valid_until !== undefined ? input.offer_valid_until : existing.offer_valid_until,
      offerUrl,
      input.cta_type ?? existing.cta_type,
      JSON.stringify(ctaLabel),
      ctaUrl,
      JSON.stringify(input.filter !== undefined ? input.filter : existing.filter),
      adminId,
      now,
      id,
    ]
  );

  await syncStoryMemberships(id, input.highlight_ids, input.collection_ids, now);

  if (input.country_code !== undefined || input.resort_city !== undefined || input.region !== undefined) {
    await db.run('DELETE FROM story_destinations WHERE story_id = ?', [id]);
    const updated = (await getStoryV2ById(id))!;
    if (updated.country_code || updated.resort_city || updated.region) {
      await db.run('INSERT INTO story_destinations (story_id, country_code, region, city) VALUES (?, ?, ?, ?)', [
        id,
        updated.country_code,
        updated.region,
        updated.resort_city,
      ]);
    }
  }

  return getStoryV2ById(id);
}

export async function deleteStoryV2(id: number): Promise<boolean> {
  const db = await getAppDb();
  const res = await db.run('DELETE FROM stories WHERE id = ?', [id]);
  return Number(res.changes || 0) > 0;
}

/* ==================== HIGHLIGHTS REPOSITORY ==================== */

export interface HighlightInput {
  slug?: string;
  title: Partial<LocalizedTextMap>;
  description?: Partial<LocalizedTextMap>;
  cover_media_id?: number | null;
  cover_url: string;
  accent?: StoryRingAccent;
  status?: HighlightStatus;
  sort_order?: number;
  filter?: Partial<HotelSearchParams>;
}

async function hydrateHighlights(
  rows: Record<string, unknown>[],
  opts?: { forPublic?: boolean; viewerId?: string | null }
): Promise<HighlightRecord[]> {
  if (rows.length === 0) return [];
  const db = await getAppDb();
  const ids = rows.map((r) => Number(r.id));
  const ph = ids.map(() => '?').join(',');

  const links = await db.query<{
    highlight_id: number;
    story_id: number;
    status: string;
    active_from: string | null;
  }>(
    `SELECT hs.highlight_id, hs.story_id, s.status, s.active_from
     FROM highlight_stories hs
     JOIN stories s ON s.id = hs.story_id
     WHERE hs.highlight_id IN (${ph})
     ORDER BY hs.sort_order ASC, hs.id ASC`,
    ids
  );

  const nowMs = Date.now();
  const storyIdsByHl = new Map<number, number[]>();
  for (const link of links) {
    if (opts?.forPublic && !isStoryVisibleInsideCollectionOrHighlight(link, nowMs)) {
      continue;
    }
    const hid = Number(link.highlight_id);
    const list = storyIdsByHl.get(hid) ?? [];
    list.push(Number(link.story_id));
    storyIdsByHl.set(hid, list);
  }

  const viewerMap = new Map<number, { seenIds: Set<number> }>();
  if (opts?.viewerId) {
    const viewRows = await db.query<{ highlight_id: number; seen_story_ids_json: string }>(
      `SELECT highlight_id, seen_story_ids_json FROM highlight_views WHERE viewer_id = ? AND highlight_id IN (${ph})`,
      [opts.viewerId, ...ids]
    );
    for (const vr of viewRows) {
      const seenArr = safeParseJson<number[]>(vr.seen_story_ids_json, []);
      viewerMap.set(Number(vr.highlight_id), { seenIds: new Set(seenArr.map(Number)) });
    }
  }

  const result: HighlightRecord[] = [];
  for (const r of rows) {
    const id = Number(r.id);
    const storyIds = storyIdsByHl.get(id) ?? [];
    if (opts?.forPublic && storyIds.length === 0) continue;

    const viewState = viewerMap.get(id);
    const hasNew = viewState ? storyIds.some((sid) => !viewState.seenIds.has(sid)) : false;
    const seen = Boolean(viewState) && !hasNew;

    result.push({
      id,
      slug: String(r.slug),
      title: safeParseJson<LocalizedTextMap>(r.title_json, { ru: '', ro: '', en: '' }),
      description: safeParseJson<LocalizedTextMap>(r.description_json, { ru: '', ro: '', en: '' }),
      cover_media_id: r.cover_media_id != null ? Number(r.cover_media_id) : null,
      cover_url: String(r.cover_url || ''),
      accent: (String(r.accent || 'teal') as StoryRingAccent) || 'teal',
      status: (String(r.status || 'draft') as HighlightStatus) || 'draft',
      sort_order: Number(r.sort_order ?? 100),
      filter: safeParseJson<Partial<HotelSearchParams>>(r.filter_json, {}),
      stories_count: storyIds.length,
      story_ids: storyIds,
      latest_story_id: storyIds.length > 0 ? storyIds[storyIds.length - 1] : null,
      seen: opts?.viewerId ? seen : undefined,
      has_new: opts?.viewerId ? hasNew : undefined,
      created_by: r.created_by != null ? Number(r.created_by) : null,
      updated_by: r.updated_by != null ? Number(r.updated_by) : null,
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    });
  }

  return result;
}

export async function listHighlightsV2(opts?: {
  status?: HighlightStatus | 'all';
  forPublic?: boolean;
  viewerId?: string | null;
}): Promise<HighlightRecord[]> {
  await ensureStoriesSeeded();
  const db = await getAppDb();
  const clauses: string[] = [];
  const params: string[] = [];
  if (opts?.forPublic) {
    clauses.push("status = 'published'");
  } else if (opts?.status && opts.status !== 'all') {
    clauses.push('status = ?');
    params.push(opts.status);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.query<Record<string, unknown>>(
    `SELECT * FROM highlights ${where} ORDER BY sort_order ASC, id ASC`,
    params
  );
  return hydrateHighlights(rows, { forPublic: opts?.forPublic, viewerId: opts?.viewerId });
}

export async function getHighlightV2ById(
  id: number,
  opts?: { forPublic?: boolean; viewerId?: string | null }
): Promise<{ highlight: HighlightRecord; stories: StoryItemRecord[] } | null> {
  await ensureStoriesSeeded();
  const db = await getAppDb();
  const row = await db.get<Record<string, unknown>>('SELECT * FROM highlights WHERE id = ?', [id]);
  if (!row) return null;
  if (opts?.forPublic && String(row.status) !== 'published') return null;

  const [highlight] = await hydrateHighlights([row], opts);
  if (!highlight) return null;

  const storyRows = await db.query<Record<string, unknown>>(
    `SELECT s.* FROM highlight_stories hs
     JOIN stories s ON s.id = hs.story_id
     WHERE hs.highlight_id = ?
     ORDER BY hs.sort_order ASC, hs.id ASC`,
    [id]
  );

  const nowMs = Date.now();
  const filteredRows = opts?.forPublic
    ? storyRows.filter((sr) =>
        isStoryVisibleInsideCollectionOrHighlight(sr as { status: string; active_from: string | null }, nowMs)
      )
    : storyRows;

  if (opts?.forPublic && filteredRows.length === 0) return null;

  return {
    highlight,
    stories: await hydrateStories(filteredRows, { forPublic: Boolean(opts?.forPublic) }),
  };
}

export async function createHighlightV2(input: HighlightInput, adminId: number | null): Promise<HighlightRecord> {
  const db = await getAppDb();
  const now = new Date().toISOString();
  const title = normalizeLocalizedText(input.title);
  const description = normalizeLocalizedText(input.description);
  const coverUrl = cleanText(input.cover_url);
  const coverMediaId =
    input.cover_media_id && Number.isInteger(input.cover_media_id)
      ? input.cover_media_id
      : await ensureUrlMediaRecord(coverUrl, 'image', adminId);
  const slug = await makeUniqueSlug(db, 'highlights', input.slug || title.en || title.ru, 'highlight');

  const res = await db.run(
    `INSERT INTO highlights (
      slug, title_json, description_json, cover_media_id, cover_url, accent,
      status, sort_order, filter_json, created_by, updated_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      slug,
      JSON.stringify(title),
      JSON.stringify(description),
      coverMediaId,
      coverUrl,
      input.accent || 'teal',
      input.status || 'draft',
      Number(input.sort_order ?? 100),
      JSON.stringify(input.filter || {}),
      adminId,
      adminId,
      now,
      now,
    ]
  );

  return (await getHighlightV2ById(Number(res.lastInsertRowid)))!.highlight;
}

export async function updateHighlightV2(
  id: number,
  input: Partial<HighlightInput>,
  adminId: number | null
): Promise<HighlightRecord | null> {
  const existing = (await getHighlightV2ById(id))?.highlight;
  if (!existing) return null;
  const db = await getAppDb();
  const now = new Date().toISOString();
  const title = input.title ? normalizeLocalizedText(input.title) : existing.title;
  const description = input.description ? normalizeLocalizedText(input.description) : existing.description;
  const coverUrl = input.cover_url !== undefined ? cleanText(input.cover_url) : existing.cover_url;
  let coverMediaId = input.cover_media_id !== undefined ? input.cover_media_id : existing.cover_media_id;
  if (input.cover_url !== undefined && input.cover_media_id === undefined) {
    coverMediaId = await ensureUrlMediaRecord(coverUrl, 'image', adminId);
  }
  const slug =
    input.slug && cleanText(input.slug) !== existing.slug
      ? await makeUniqueSlug(db, 'highlights', input.slug, 'highlight', id)
      : existing.slug;

  await db.run(
    `UPDATE highlights SET
      slug = ?, title_json = ?, description_json = ?, cover_media_id = ?,
      cover_url = ?, accent = ?, status = ?, sort_order = ?, filter_json = ?,
      updated_by = ?, updated_at = ?
     WHERE id = ?`,
    [
      slug,
      JSON.stringify(title),
      JSON.stringify(description),
      coverMediaId,
      coverUrl,
      input.accent ?? existing.accent,
      input.status ?? existing.status,
      input.sort_order !== undefined ? Number(input.sort_order) : existing.sort_order,
      JSON.stringify(input.filter !== undefined ? input.filter : existing.filter),
      adminId,
      now,
      id,
    ]
  );

  return (await getHighlightV2ById(id))?.highlight ?? null;
}

export async function deleteHighlightV2(id: number): Promise<boolean> {
  const db = await getAppDb();
  const res = await db.run('DELETE FROM highlights WHERE id = ?', [id]);
  return Number(res.changes || 0) > 0;
}

export async function reorderHighlightsV2(
  orderedIds: number[],
  adminId: number | null
): Promise<HighlightRecord[]> {
  const db = await getAppDb();
  const now = new Date().toISOString();
  await db.transaction(async (tx) => {
    for (let idx = 0; idx < orderedIds.length; idx++) {
      const id = orderedIds[idx];
      if (Number.isInteger(id) && id > 0) {
        await tx.run('UPDATE highlights SET sort_order = ?, updated_by = ?, updated_at = ? WHERE id = ?', [
          (idx + 1) * 10,
          adminId,
          now,
          id,
        ]);
      }
    }
  });
  return listHighlightsV2();
}

export async function addStoryToHighlightV2(highlightId: number, storyId: number): Promise<boolean> {
  const db = await getAppDb();
  const h = await db.get('SELECT 1 FROM highlights WHERE id = ?', [highlightId]);
  const s = await db.get('SELECT 1 FROM stories WHERE id = ?', [storyId]);
  if (!h || !s) return false;
  const maxRow = await db.get<{ m: number | null }>(
    'SELECT MAX(sort_order) as m FROM highlight_stories WHERE highlight_id = ?',
    [highlightId]
  );
  const maxOrder = maxRow?.m ?? 0;
  await db.run(
    `INSERT INTO highlight_stories (highlight_id, story_id, sort_order, added_at)
     VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    [highlightId, storyId, maxOrder + 10, new Date().toISOString()]
  );
  return true;
}

export async function removeStoryFromHighlightV2(highlightId: number, storyId: number): Promise<boolean> {
  const db = await getAppDb();
  const res = await db.run('DELETE FROM highlight_stories WHERE highlight_id = ? AND story_id = ?', [
    highlightId,
    storyId,
  ]);
  return Number(res.changes || 0) > 0;
}

export async function reorderHighlightStoriesV2(
  highlightId: number,
  orderedStoryIds: number[]
): Promise<boolean> {
  const db = await getAppDb();
  return db.transaction(async (tx) => {
    for (let idx = 0; idx < orderedStoryIds.length; idx++) {
      await tx.run('UPDATE highlight_stories SET sort_order = ? WHERE highlight_id = ? AND story_id = ?', [
        (idx + 1) * 10,
        highlightId,
        orderedStoryIds[idx],
      ]);
    }
    return true;
  });
}

/* ==================== COLLECTIONS REPOSITORY ==================== */

export interface CollectionInput {
  slug?: string;
  title: Partial<LocalizedTextMap>;
  description?: Partial<LocalizedTextMap>;
  cover_media_id?: number | null;
  cover_url: string;
  status?: CollectionStatus;
  sort_order?: number;
  published_at?: string | null;
  expires_at?: string | null;
}

async function hydrateCollections(
  rows: Record<string, unknown>[],
  opts?: { forPublic?: boolean }
): Promise<CollectionRecord[]> {
  if (rows.length === 0) return [];
  const db = await getAppDb();
  const ids = rows.map((r) => Number(r.id));
  const ph = ids.map(() => '?').join(',');
  const links = await db.query<{
    collection_id: number;
    story_id: number;
    status: string;
    active_from: string | null;
  }>(
    `SELECT cs.collection_id, cs.story_id, s.status, s.active_from
     FROM collection_stories cs
     JOIN stories s ON s.id = cs.story_id
     WHERE cs.collection_id IN (${ph})
     ORDER BY cs.sort_order ASC, cs.id ASC`,
    ids
  );

  const nowMs = Date.now();
  const map = new Map<number, number[]>();
  for (const link of links) {
    if (opts?.forPublic && !isStoryVisibleInsideCollectionOrHighlight(link, nowMs)) continue;
    const cid = Number(link.collection_id);
    const arr = map.get(cid) ?? [];
    arr.push(Number(link.story_id));
    map.set(cid, arr);
  }

  const out: CollectionRecord[] = [];
  for (const r of rows) {
    const id = Number(r.id);
    if (opts?.forPublic) {
      const pubAt = parseStartMs(r.published_at ? String(r.published_at) : null);
      const expAt = parseEndMs(r.expires_at ? String(r.expires_at) : null);
      if (pubAt && pubAt > nowMs) continue;
      if (expAt && expAt < nowMs) continue;
    }
    const storyIds = map.get(id) ?? [];
    if (opts?.forPublic && storyIds.length === 0) continue;
    out.push({
      id,
      slug: String(r.slug),
      title: safeParseJson<LocalizedTextMap>(r.title_json, { ru: '', ro: '', en: '' }),
      description: safeParseJson<LocalizedTextMap>(r.description_json, { ru: '', ro: '', en: '' }),
      cover_media_id: r.cover_media_id != null ? Number(r.cover_media_id) : null,
      cover_url: String(r.cover_url || ''),
      status: (String(r.status || 'draft') as CollectionStatus) || 'draft',
      sort_order: Number(r.sort_order ?? 100),
      published_at: r.published_at ? String(r.published_at) : null,
      expires_at: r.expires_at ? String(r.expires_at) : null,
      stories_count: storyIds.length,
      story_ids: storyIds,
      created_by: r.created_by != null ? Number(r.created_by) : null,
      updated_by: r.updated_by != null ? Number(r.updated_by) : null,
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    });
  }
  return out;
}

export async function listCollectionsV2(opts?: {
  status?: CollectionStatus | 'all';
  forPublic?: boolean;
}): Promise<CollectionRecord[]> {
  await ensureStoriesSeeded();
  const db = await getAppDb();
  const clauses: string[] = [];
  const params: string[] = [];
  if (opts?.forPublic) {
    clauses.push("status = 'published'");
  } else if (opts?.status && opts.status !== 'all') {
    clauses.push('status = ?');
    params.push(opts.status);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.query<Record<string, unknown>>(
    `SELECT * FROM collections ${where} ORDER BY sort_order ASC, id DESC`,
    params
  );
  return hydrateCollections(rows, { forPublic: opts?.forPublic });
}

export async function getCollectionV2ById(
  id: number,
  opts?: { forPublic?: boolean }
): Promise<{ collection: CollectionRecord; stories: StoryItemRecord[] } | null> {
  await ensureStoriesSeeded();
  const db = await getAppDb();
  const row = await db.get<Record<string, unknown>>('SELECT * FROM collections WHERE id = ?', [id]);
  if (!row) return null;
  if (opts?.forPublic && String(row.status) !== 'published') return null;
  const [collection] = await hydrateCollections([row], opts);
  if (!collection) return null;

  const storyRows = await db.query<Record<string, unknown>>(
    `SELECT s.* FROM collection_stories cs
     JOIN stories s ON s.id = cs.story_id
     WHERE cs.collection_id = ?
     ORDER BY cs.sort_order ASC, cs.id ASC`,
    [id]
  );

  const nowMs = Date.now();
  const filteredRows = opts?.forPublic
    ? storyRows.filter((sr) =>
        isStoryVisibleInsideCollectionOrHighlight(sr as { status: string; active_from: string | null }, nowMs)
      )
    : storyRows;
  if (opts?.forPublic && filteredRows.length === 0) return null;

  return {
    collection,
    stories: await hydrateStories(filteredRows, { forPublic: Boolean(opts?.forPublic) }),
  };
}

export async function createCollectionV2(input: CollectionInput, adminId: number | null): Promise<CollectionRecord> {
  const db = await getAppDb();
  const now = new Date().toISOString();
  const title = normalizeLocalizedText(input.title);
  const description = normalizeLocalizedText(input.description);
  const coverUrl = cleanText(input.cover_url);
  const coverMediaId =
    input.cover_media_id && Number.isInteger(input.cover_media_id)
      ? input.cover_media_id
      : await ensureUrlMediaRecord(coverUrl, 'image', adminId);
  const slug = await makeUniqueSlug(db, 'collections', input.slug || title.en || title.ru, 'collection');

  const res = await db.run(
    `INSERT INTO collections (
      slug, title_json, description_json, cover_media_id, cover_url,
      status, sort_order, published_at, expires_at, created_by, updated_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      slug,
      JSON.stringify(title),
      JSON.stringify(description),
      coverMediaId,
      coverUrl,
      input.status || 'draft',
      Number(input.sort_order ?? 100),
      input.published_at || null,
      input.expires_at || null,
      adminId,
      adminId,
      now,
      now,
    ]
  );

  return (await getCollectionV2ById(Number(res.lastInsertRowid)))!.collection;
}

export async function updateCollectionV2(
  id: number,
  input: Partial<CollectionInput>,
  adminId: number | null
): Promise<CollectionRecord | null> {
  const existing = (await getCollectionV2ById(id))?.collection;
  if (!existing) return null;
  const db = await getAppDb();
  const now = new Date().toISOString();
  const title = input.title ? normalizeLocalizedText(input.title) : existing.title;
  const description = input.description ? normalizeLocalizedText(input.description) : existing.description;
  const coverUrl = input.cover_url !== undefined ? cleanText(input.cover_url) : existing.cover_url;
  let coverMediaId = input.cover_media_id !== undefined ? input.cover_media_id : existing.cover_media_id;
  if (input.cover_url !== undefined && input.cover_media_id === undefined) {
    coverMediaId = await ensureUrlMediaRecord(coverUrl, 'image', adminId);
  }
  const slug =
    input.slug && cleanText(input.slug) !== existing.slug
      ? await makeUniqueSlug(db, 'collections', input.slug, 'collection', id)
      : existing.slug;

  await db.run(
    `UPDATE collections SET
      slug = ?, title_json = ?, description_json = ?, cover_media_id = ?, cover_url = ?,
      status = ?, sort_order = ?, published_at = ?, expires_at = ?, updated_by = ?, updated_at = ?
     WHERE id = ?`,
    [
      slug,
      JSON.stringify(title),
      JSON.stringify(description),
      coverMediaId,
      coverUrl,
      input.status ?? existing.status,
      input.sort_order !== undefined ? Number(input.sort_order) : existing.sort_order,
      input.published_at !== undefined ? input.published_at : existing.published_at,
      input.expires_at !== undefined ? input.expires_at : existing.expires_at,
      adminId,
      now,
      id,
    ]
  );

  return (await getCollectionV2ById(id))?.collection ?? null;
}

export async function deleteCollectionV2(id: number): Promise<boolean> {
  const db = await getAppDb();
  const res = await db.run('DELETE FROM collections WHERE id = ?', [id]);
  return Number(res.changes || 0) > 0;
}

export async function addStoryToCollectionV2(collectionId: number, storyId: number): Promise<boolean> {
  const db = await getAppDb();
  const c = await db.get('SELECT 1 FROM collections WHERE id = ?', [collectionId]);
  const s = await db.get('SELECT 1 FROM stories WHERE id = ?', [storyId]);
  if (!c || !s) return false;
  const maxRow = await db.get<{ m: number | null }>(
    'SELECT MAX(sort_order) as m FROM collection_stories WHERE collection_id = ?',
    [collectionId]
  );
  const maxOrder = maxRow?.m ?? 0;
  await db.run(
    `INSERT INTO collection_stories (collection_id, story_id, sort_order, added_at)
     VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    [collectionId, storyId, maxOrder + 10, new Date().toISOString()]
  );
  return true;
}

export async function removeStoryFromCollectionV2(collectionId: number, storyId: number): Promise<boolean> {
  const db = await getAppDb();
  const res = await db.run('DELETE FROM collection_stories WHERE collection_id = ? AND story_id = ?', [
    collectionId,
    storyId,
  ]);
  return Number(res.changes || 0) > 0;
}

export async function reorderCollectionStoriesV2(
  collectionId: number,
  orderedStoryIds: number[]
): Promise<boolean> {
  const db = await getAppDb();
  return db.transaction(async (tx) => {
    for (let idx = 0; idx < orderedStoryIds.length; idx++) {
      await tx.run('UPDATE collection_stories SET sort_order = ? WHERE collection_id = ? AND story_id = ?', [
        (idx + 1) * 10,
        collectionId,
        orderedStoryIds[idx],
      ]);
    }
    return true;
  });
}

/* ==================== PUBLIC OVERVIEW & VIEW/EVENT TRACKING ==================== */

export async function getPublicStoriesOverview(viewerId?: string | null): Promise<PublicStoriesOverview> {
  const [active_feed, highlights, collections] = await Promise.all([
    getPublicActiveFeed(),
    listHighlightsV2({ forPublic: true, viewerId: viewerId ?? null }),
    listCollectionsV2({ forPublic: true }),
  ]);
  return { active_feed, highlights, collections };
}

export async function recordHighlightView(input: {
  highlightId: number;
  viewerId: string;
  seenStoryIds?: number[];
  lastSeenStoryId?: number | null;
}): Promise<{ ok: boolean; seen_story_ids: number[] }> {
  const db = await getAppDb();
  const exists = await db.get('SELECT 1 FROM highlights WHERE id = ?', [input.highlightId]);
  if (!exists) return { ok: false, seen_story_ids: [] };

  const current = await db.get<{ seen_story_ids_json: string }>(
    'SELECT seen_story_ids_json FROM highlight_views WHERE highlight_id = ? AND viewer_id = ?',
    [input.highlightId, input.viewerId]
  );

  const merged = new Set<number>(
    current ? safeParseJson<number[]>(current.seen_story_ids_json, []).map(Number) : []
  );
  if (input.lastSeenStoryId && Number.isInteger(input.lastSeenStoryId)) {
    merged.add(input.lastSeenStoryId);
  }
  for (const sid of input.seenStoryIds ?? []) {
    if (Number.isInteger(sid) && sid > 0) merged.add(sid);
  }

  const arr = Array.from(merged);
  const lastId = input.lastSeenStoryId ?? (arr.length > 0 ? arr[arr.length - 1] : null);
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO highlight_views (highlight_id, viewer_id, last_viewed_at, last_seen_story_id, seen_story_ids_json)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(highlight_id, viewer_id) DO UPDATE SET
       last_viewed_at = excluded.last_viewed_at,
       last_seen_story_id = COALESCE(excluded.last_seen_story_id, highlight_views.last_seen_story_id),
       seen_story_ids_json = excluded.seen_story_ids_json`,
    [input.highlightId, input.viewerId, now, lastId, JSON.stringify(arr)]
  );

  return { ok: true, seen_story_ids: arr };
}

export async function recordStoryView(input: {
  storyId: number;
  viewerId: string;
  completed?: boolean;
  completionPercentage?: number;
  sessionId?: string | null;
  highlightId?: number | null;
}): Promise<{ ok: boolean }> {
  const db = await getAppDb();
  const exists = await db.get('SELECT 1 FROM stories WHERE id = ?', [input.storyId]);
  if (!exists) return { ok: false };

  const now = new Date().toISOString();
  const session = input.sessionId ? cleanText(input.sessionId).slice(0, 80) : null;
  const pct = Math.min(100, Math.max(0, Number(input.completionPercentage ?? (input.completed ? 100 : 0))));
  const completedFlag = input.completed ? 1 : 0;

  if (session) {
    const existing = await db.get<{ id: number; completed: number; completion_percentage: number }>(
      'SELECT id, completed, completion_percentage FROM story_views WHERE story_id = ? AND viewer_id = ? AND session_id = ? LIMIT 1',
      [input.storyId, input.viewerId, session]
    );
    if (existing) {
      await db.run('UPDATE story_views SET completed = ?, completion_percentage = ?, viewed_at = ? WHERE id = ?', [
        Math.max(existing.completed, completedFlag),
        Math.max(existing.completion_percentage, pct),
        now,
        existing.id,
      ]);
    } else {
      await db.run(
        'INSERT INTO story_views (story_id, viewer_id, viewed_at, completed, completion_percentage, session_id) VALUES (?, ?, ?, ?, ?, ?)',
        [input.storyId, input.viewerId, now, completedFlag, pct, session]
      );
    }
  } else {
    await db.run(
      'INSERT INTO story_views (story_id, viewer_id, viewed_at, completed, completion_percentage, session_id) VALUES (?, ?, ?, ?, ?, NULL)',
      [input.storyId, input.viewerId, now, completedFlag, pct]
    );
  }

  if (input.highlightId && Number.isInteger(input.highlightId)) {
    await recordHighlightView({
      highlightId: input.highlightId,
      viewerId: input.viewerId,
      lastSeenStoryId: input.storyId,
    });
  }

  return { ok: true };
}

export async function recordStoryEvent(input: {
  eventType: StoryEventType;
  viewerId: string;
  storyId?: number | null;
  highlightId?: number | null;
  collectionId?: number | null;
  sessionId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<{ ok: boolean }> {
  if (!ALLOWED_STORY_EVENT_TYPES.has(input.eventType)) return { ok: false };
  const db = await getAppDb();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO story_events (
      story_id, highlight_id, collection_id, event_type, viewer_id, session_id, event_metadata_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.storyId || null,
      input.highlightId || null,
      input.collectionId || null,
      input.eventType,
      input.viewerId,
      input.sessionId ? cleanText(input.sessionId).slice(0, 80) : null,
      JSON.stringify(input.metadata || {}),
      now,
    ]
  );
  return { ok: true };
}

/* ==================== DASHBOARD & ANALYTICS ==================== */

export interface StoriesAnalyticsReport {
  summary: {
    total_stories: number;
    active_feed_stories: number;
    published_stories: number;
    scheduled_stories: number;
    expired_stories: number;
    draft_stories: number;
    total_highlights: number;
    published_highlights: number;
    total_collections: number;
    published_collections: number;
    total_media: number;
    video_media: number;
    image_media: number;
  };
  totals: {
    impressions: number;
    opens: number;
    unique_viewers: number;
    completions: number;
    completion_rate: number;
    cta_clicks: number;
    ctr_percent: number;
    hotel_opens: number;
    collection_opens: number;
  };
  top_stories: Array<{
    id: number;
    slug: string;
    title: LocalizedTextMap;
    media_type: StoryMediaType;
    views: number;
    unique_viewers: number;
    completions: number;
    completion_rate: number;
    skips: number;
    cta_clicks: number;
    ctr_percent: number;
  }>;
  top_highlights: Array<{
    id: number;
    slug: string;
    title: LocalizedTextMap;
    opens: number;
    unique_viewers: number;
    completions: number;
  }>;
  daily_series: Array<{
    date: string;
    views: number;
    completions: number;
    cta_clicks: number;
  }>;
}

export async function getStoriesAnalyticsReport(days = 30): Promise<StoriesAnalyticsReport> {
  await ensureStoriesSeeded();
  const db = await getAppDb();
  const safeDays = Math.min(365, Math.max(1, Math.round(days)));
  const cutoffIso = new Date(Date.now() - safeDays * 86400_000).toISOString();

  const [allStories, allHighlights, allCollections] = await Promise.all([
    listStoriesV2(),
    listHighlightsV2(),
    listCollectionsV2(),
  ]);
  const nowMs = Date.now();

  const activeFeedCount = allStories.filter((s) =>
    isStoryActiveInFeed(
      {
        status: s.status,
        show_in_active_feed: s.show_in_active_feed,
        active_from: s.active_from,
        active_until: s.active_until,
      },
      nowMs
    )
  ).length;

  const mediaStats = await db.get<{ total: number; videos: number | null; images: number | null }>(
    `SELECT
       COUNT(*) as total,
       SUM(CASE WHEN media_type = 'video' THEN 1 ELSE 0 END) as videos,
       SUM(CASE WHEN media_type = 'image' THEN 1 ELSE 0 END) as images
     FROM story_media`
  );

  const viewAgg = await db.get<{ opens: number; unique_viewers: number; completions: number | null }>(
    `SELECT
       COUNT(*) as opens,
       COUNT(DISTINCT viewer_id) as unique_viewers,
       SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END) as completions
     FROM story_views WHERE viewed_at >= ?`,
    [cutoffIso]
  );

  const eventAggRows = await db.query<{ event_type: string; cnt: number }>(
    `SELECT event_type, COUNT(*) as cnt
     FROM story_events WHERE created_at >= ?
     GROUP BY event_type`,
    [cutoffIso]
  );

  const evCounts = new Map<string, number>();
  for (const er of eventAggRows) evCounts.set(er.event_type, Number(er.cnt));

  const impressions = evCounts.get('highlights_impression') ?? 0;
  const opens = Number(viewAgg?.opens ?? 0);
  const completions = Number(viewAgg?.completions ?? 0);
  const ctaClicks = evCounts.get('story_cta_click') ?? 0;

  const storyViewRows = await db.query<{ story_id: number; views: number; uniq: number; comp: number | null }>(
    `SELECT story_id,
            COUNT(*) as views,
            COUNT(DISTINCT viewer_id) as uniq,
            SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END) as comp
     FROM story_views WHERE viewed_at >= ?
     GROUP BY story_id`,
    [cutoffIso]
  );

  const storyEventRows = await db.query<{ story_id: number; event_type: string; cnt: number }>(
    `SELECT story_id, event_type, COUNT(*) as cnt
     FROM story_events WHERE created_at >= ? AND story_id IS NOT NULL
     GROUP BY story_id, event_type`,
    [cutoffIso]
  );

  const stViewMap = new Map(storyViewRows.map((r) => [Number(r.story_id), r]));
  const stEvMap = new Map<number, { skips: number; cta: number }>();
  for (const r of storyEventRows) {
    const cur = stEvMap.get(Number(r.story_id)) ?? { skips: 0, cta: 0 };
    if (r.event_type === 'story_skip') cur.skips += Number(r.cnt);
    if (r.event_type === 'story_cta_click') cur.cta += Number(r.cnt);
    stEvMap.set(Number(r.story_id), cur);
  }

  const topStories = allStories
    .map((s) => {
      const vr = stViewMap.get(s.id);
      const ev = stEvMap.get(s.id) ?? { skips: 0, cta: 0 };
      const views = Number(vr?.views ?? 0);
      const comp = Number(vr?.comp ?? 0);
      return {
        id: s.id,
        slug: s.slug,
        title: s.title,
        media_type: s.media_type,
        views,
        unique_viewers: Number(vr?.uniq ?? 0),
        completions: comp,
        completion_rate: views > 0 ? Math.round((comp / views) * 100) : 0,
        skips: ev.skips,
        cta_clicks: ev.cta,
        ctr_percent: views > 0 ? Math.round((ev.cta / views) * 100) : 0,
      };
    })
    .sort((a, b) => b.views - a.views || b.cta_clicks - a.cta_clicks)
    .slice(0, 12);

  const hlEventRows = await db.query<{
    highlight_id: number;
    event_type: string;
    cnt: number;
    uniq: number;
  }>(
    `SELECT highlight_id, event_type, COUNT(*) as cnt, COUNT(DISTINCT viewer_id) as uniq
     FROM story_events WHERE created_at >= ? AND highlight_id IS NOT NULL
     GROUP BY highlight_id, event_type`,
    [cutoffIso]
  );

  const hlAgg = new Map<number, { opens: number; uniq: number; completions: number }>();
  for (const r of hlEventRows) {
    const cur = hlAgg.get(Number(r.highlight_id)) ?? { opens: 0, uniq: 0, completions: 0 };
    if (r.event_type === 'highlight_open') {
      cur.opens += Number(r.cnt);
      cur.uniq = Number(r.uniq);
    }
    if (r.event_type === 'highlight_complete') {
      cur.completions += Number(r.cnt);
    }
    hlAgg.set(Number(r.highlight_id), cur);
  }

  const topHighlights = allHighlights
    .map((h) => {
      const m = hlAgg.get(h.id) ?? { opens: 0, uniq: 0, completions: 0 };
      return {
        id: h.id,
        slug: h.slug,
        title: h.title,
        opens: m.opens,
        unique_viewers: m.uniq,
        completions: m.completions,
      };
    })
    .sort((a, b) => b.opens - a.opens)
    .slice(0, 10);

  const dailyViews = await db.query<{ d: string; views: number; comp: number | null }>(
    `SELECT SUBSTR(viewed_at, 1, 10) as d, COUNT(*) as views, SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END) as comp
     FROM story_views WHERE viewed_at >= ?
     GROUP BY SUBSTR(viewed_at, 1, 10)
     ORDER BY d ASC`,
    [cutoffIso]
  );

  const dailyCta = await db.query<{ d: string; cta: number }>(
    `SELECT SUBSTR(created_at, 1, 10) as d, COUNT(*) as cta
     FROM story_events WHERE created_at >= ? AND event_type = 'story_cta_click'
     GROUP BY SUBSTR(created_at, 1, 10)`,
    [cutoffIso]
  );

  const dailyMap = new Map<string, { views: number; completions: number; cta_clicks: number }>();
  for (const dv of dailyViews) {
    dailyMap.set(dv.d, { views: Number(dv.views), completions: Number(dv.comp ?? 0), cta_clicks: 0 });
  }
  for (const dc of dailyCta) {
    const cur = dailyMap.get(dc.d) ?? { views: 0, completions: 0, cta_clicks: 0 };
    cur.cta_clicks = Number(dc.cta);
    dailyMap.set(dc.d, cur);
  }
  const dailySeries = Array.from(dailyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, stats]) => ({ date, ...stats }));

  return {
    summary: {
      total_stories: allStories.length,
      active_feed_stories: activeFeedCount,
      published_stories: allStories.filter((s) => s.status === 'published').length,
      scheduled_stories: allStories.filter((s) => s.status === 'scheduled').length,
      expired_stories: allStories.filter((s) => {
        if (s.status === 'expired') return true;
        const end = parseEndMs(s.active_until);
        return s.status === 'published' && Boolean(end && end < nowMs);
      }).length,
      draft_stories: allStories.filter((s) => s.status === 'draft').length,
      total_highlights: allHighlights.length,
      published_highlights: allHighlights.filter((h) => h.status === 'published').length,
      total_collections: allCollections.length,
      published_collections: allCollections.filter((c) => c.status === 'published').length,
      total_media: Number(mediaStats?.total ?? 0),
      video_media: Number(mediaStats?.videos ?? 0),
      image_media: Number(mediaStats?.images ?? 0),
    },
    totals: {
      impressions,
      opens,
      unique_viewers: Number(viewAgg?.unique_viewers ?? 0),
      completions,
      completion_rate: opens > 0 ? Math.round((completions / opens) * 100) : 0,
      cta_clicks: ctaClicks,
      ctr_percent: opens > 0 ? Math.round((ctaClicks / opens) * 100) : 0,
      hotel_opens: evCounts.get('hotel_open') ?? 0,
      collection_opens: evCounts.get('collection_open') ?? 0,
    },
    top_stories: topStories,
    top_highlights: topHighlights,
    daily_series: dailySeries,
  };
}
