import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import type { AppDb, DbRunResult } from './db-types';
import {
  getPostgresAppDb,
  resetPostgresPoolForTests,
  resolvePostgresUrl,
} from './db-postgres';

export type { AppDb, DbRunResult } from './db-types';

let dbInstance: DatabaseSync | null = null;
let loadedDbPath: string | null = null;

export function resolveDbPath(): string {
  const configured = process.env.DB_PATH?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(/*turbopackIgnore: true*/ process.cwd(), configured);
  }
  return path.join(process.cwd(), 'data', 'aeroroute.db');
}

export function isPostgresDriver(): boolean {
  if (process.env.DB_PATH?.trim()) return false;
  return Boolean(resolvePostgresUrl(false));
}

export async function resetDbForTests(): Promise<void> {
  if (dbInstance) {
    try {
      (dbInstance as unknown as { close?: () => void }).close?.();
    } catch {
      // ignore close errors during test teardown
    }
    dbInstance = null;
    loadedDbPath = null;
  }
  await resetPostgresPoolForTests();
}

export function getSqliteDb(): DatabaseSync {
  const dbPath = resolveDbPath();
  if (dbInstance && loadedDbPath === dbPath) return dbInstance;
  if (dbInstance && loadedDbPath !== dbPath) {
    try {
      (dbInstance as unknown as { close?: () => void }).close?.();
    } catch {
      // ignore close error
    }
    dbInstance = null;
    loadedDbPath = null;
  }

  const dbDir = path.dirname(dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  runMigrations(db);
  dbInstance = db;
  loadedDbPath = dbPath;
  return db;
}

function wrapSqliteAsAppDb(db: DatabaseSync, inTx = false): AppDb {
  return {
    dialect: 'sqlite',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      return db.prepare(sql).all(...params) as T[];
    },
    async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const row = db.prepare(sql).get(...params) as T | undefined;
      return row ?? null;
    },
    async run(sql: string, params: unknown[] = []): Promise<DbRunResult> {
      const res = db.prepare(sql).run(...params);
      return {
        changes: Number(res.changes ?? 0),
        lastInsertRowid: Number(res.lastInsertRowid ?? 0),
      };
    },
    async exec(sql: string): Promise<void> {
      db.exec(sql);
    },
    async transaction<T>(fn: (tx: AppDb) => Promise<T>): Promise<T> {
      if (inTx) {
        return fn(wrapSqliteAsAppDb(db, true));
      }
      db.exec('BEGIN IMMEDIATE;');
      try {
        const result = await fn(wrapSqliteAsAppDb(db, true));
        db.exec('COMMIT;');
        return result;
      } catch (err) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // ignore
        }
        throw err;
      }
    },
  };
}

export async function getAppDb(): Promise<AppDb> {
  if (isPostgresDriver()) {
    return getPostgresAppDb();
  }
  return wrapSqliteAsAppDb(getSqliteDb());
}

function hasColumn(db: DatabaseSync, tableName: string, columnName: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return rows.some((row) => row.name === columnName);
}

function addColumnIfMissing(
  db: DatabaseSync,
  tableName: string,
  columnName: string,
  columnDefSql: string
): void {
  if (!hasColumn(db, tableName, columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDefSql};`);
  }
}

interface Migration {
  version: number;
  name: string;
  up: (db: DatabaseSync) => void;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'baseline_schema',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS countries (
          code TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          region TEXT NOT NULL,
          capital TEXT NOT NULL,
          best_season TEXT NOT NULL,
          visa_info TEXT NOT NULL,
          avg_flight_hours REAL NOT NULL,
          avg_price_per_week_rub INTEGER NOT NULL,
          vibe_tags TEXT NOT NULL,
          description TEXT NOT NULL,
          monthly_prices TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS hotels (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          country TEXT NOT NULL,
          country_code TEXT NOT NULL,
          region TEXT NOT NULL,
          city TEXT NOT NULL,
          stars INTEGER NOT NULL,
          price_tier TEXT NOT NULL,
          -- Внутренняя базовая цена за ночь в RUB, используемая для расчётов туров с конвертацией через src/lib/fx.ts (переименование отложено отдельной задачей)
          base_price_night_rub INTEGER NOT NULL,
          lat REAL NOT NULL,
          lng REAL NOT NULL,
          beach_surface TEXT NOT NULL,
          vibe_tags TEXT NOT NULL,
          food_score REAL NOT NULL,
          beach_score REAL NOT NULL,
          sea_distance_m INTEGER NOT NULL,
          history_distance_km REAL NOT NULL,
          kids_score REAL NOT NULL,
          quiet_score REAL NOT NULL,
          overall_score REAL NOT NULL,
          agent_summary TEXT NOT NULL,
          needs_rescore INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        );
      `);

      // Поддержка существующих БД без потери данных
      addColumnIfMissing(db, 'hotels', 'image_url', 'TEXT');
      addColumnIfMissing(db, 'hotels', 'full_description', 'TEXT');
      addColumnIfMissing(db, 'hotels', 'full_description_ru', 'TEXT');
      addColumnIfMissing(db, 'hotels', 'pitch_ru', 'TEXT');
      addColumnIfMissing(db, 'hotels', 'full_description_ro', 'TEXT');
      addColumnIfMissing(db, 'hotels', 'full_description_en', 'TEXT');
      addColumnIfMissing(db, 'hotels', 'pitch_ro', 'TEXT');
      addColumnIfMissing(db, 'hotels', 'pitch_en', 'TEXT');
      addColumnIfMissing(db, 'hotels', 'tophotels_score', 'REAL');
      addColumnIfMissing(db, 'hotels', 'tripadvisor_score', 'REAL');
      addColumnIfMissing(db, 'hotels', 'google_score', 'REAL');
      addColumnIfMissing(db, 'hotels', 'total_reviews', 'INTEGER DEFAULT 0');
      addColumnIfMissing(db, 'hotels', 'is_closed', 'INTEGER NOT NULL DEFAULT 0');
      addColumnIfMissing(db, 'hotels', 'closed_reason', 'TEXT');
      addColumnIfMissing(db, 'hotels', 'nuitee_hotel_id', 'TEXT');
      addColumnIfMissing(db, 'hotels', 'final_score_10', 'REAL');
      addColumnIfMissing(db, 'hotels', 'google_reviews_count', 'INTEGER DEFAULT 0');
      addColumnIfMissing(db, 'hotels', 'tripadvisor_reviews_count', 'INTEGER DEFAULT 0');
      addColumnIfMissing(db, 'hotels', 'tophotels_reviews_count', 'INTEGER DEFAULT 0');

      db.exec(`
        CREATE TABLE IF NOT EXISTS hotel_ratings_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
          source TEXT NOT NULL,
          score REAL,
          reviews_count INTEGER NOT NULL DEFAULT 0,
          source_url TEXT,
          status TEXT NOT NULL,
          error_message TEXT,
          checked_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_hotels_country ON hotels(country);
        CREATE INDEX IF NOT EXISTS idx_hotels_region ON hotels(region);
        CREATE INDEX IF NOT EXISTS idx_hotels_food ON hotels(food_score DESC);
        CREATE INDEX IF NOT EXISTS idx_hotels_sea ON hotels(sea_distance_m ASC);
        CREATE INDEX IF NOT EXISTS idx_hotels_history ON hotels(history_distance_km ASC);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_hotels_nuitee_id
          ON hotels(nuitee_hotel_id)
          WHERE nuitee_hotel_id IS NOT NULL;

        CREATE TABLE IF NOT EXISTS hotel_reviews (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
          source TEXT NOT NULL,
          hotel_external_id TEXT NOT NULL,
          external_review_id TEXT,
          content_hash TEXT NOT NULL,
          author TEXT NOT NULL,
          rating REAL NOT NULL,
          food_rating REAL,
          beach_rating REAL,
          quiet_rating REAL,
          kids_rating REAL,
          review_date TEXT NOT NULL,
          text TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_ext_id
          ON hotel_reviews(source, hotel_external_id, external_review_id)
          WHERE external_review_id IS NOT NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_content_hash
          ON hotel_reviews(hotel_id, source, content_hash);

        CREATE TABLE IF NOT EXISTS hotel_source_sync (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
          source TEXT NOT NULL,
          hotel_external_id TEXT NOT NULL,
          last_synced_at TEXT,
          last_review_date TEXT,
          priority_tier INTEGER NOT NULL DEFAULT 1,
          error_count INTEGER NOT NULL DEFAULT 0,
          next_retry_at TEXT,
          locked_until TEXT,
          UNIQUE(hotel_id, source)
        );
      `);

      addColumnIfMissing(db, 'hotel_source_sync', 'source_url', 'TEXT');
      addColumnIfMissing(db, 'hotel_source_sync', 'sync_status', "TEXT DEFAULT 'ok'");

      db.exec(`
        CREATE TABLE IF NOT EXISTS bookings (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          hotel_id INTEGER NOT NULL,
          hotel_name TEXT NOT NULL,
          departure_city TEXT NOT NULL,
          date_from TEXT NOT NULL,
          date_to TEXT NOT NULL,
          guests INTEGER NOT NULL,
          nights INTEGER NOT NULL,
          total_display TEXT NOT NULL,
          client_name TEXT NOT NULL,
          client_contact TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS city_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          event_id TEXT UNIQUE NOT NULL,
          country TEXT NOT NULL,
          city TEXT NOT NULL,
          title TEXT NOT NULL,
          category TEXT NOT NULL,
          start_date TEXT NOT NULL,
          end_date TEXT NOT NULL,
          venue_name TEXT NOT NULL,
          lat REAL NOT NULL,
          lng REAL NOT NULL,
          source_url TEXT,
          updated_at TEXT NOT NULL
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_city_events_natural
          ON city_events(city, title, start_date);
        CREATE INDEX IF NOT EXISTS idx_city_events_country_dates
          ON city_events(country, start_date, end_date);

        CREATE TABLE IF NOT EXISTS admin_users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'editor',
          is_active INTEGER NOT NULL DEFAULT 1,
          last_login_at TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS admin_sessions (
          id TEXT PRIMARY KEY,
          admin_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin ON admin_sessions(admin_id);

        CREATE TABLE IF NOT EXISTS stories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT UNIQUE NOT NULL,
          ring_title_json TEXT NOT NULL,
          ring_image_url TEXT NOT NULL,
          ring_accent TEXT NOT NULL DEFAULT 'teal',
          slides_json TEXT NOT NULL,
          filter_json TEXT NOT NULL DEFAULT '{}',
          sort_order INTEGER NOT NULL DEFAULT 100,
          is_active INTEGER NOT NULL DEFAULT 1,
          starts_at TEXT,
          ends_at TEXT,
          created_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
          updated_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_stories_active_order ON stories(is_active, sort_order, id);

        CREATE TABLE IF NOT EXISTS ai_chat_sessions (
          session_id TEXT PRIMARY KEY,
          state_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          expires_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_ai_chat_sessions_expires ON ai_chat_sessions(expires_at);

        UPDATE hotels
        SET final_score_10 = ROUND(overall_score, 2)
        WHERE final_score_10 IS NULL;
      `);
    },
  },
  {
    version: 2,
    name: 'security_hardening_and_fx_bookings',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS admin_login_attempts (
          key TEXT NOT NULL,
          attempted_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_login_attempts_key
          ON admin_login_attempts(key, attempted_at);

        CREATE TABLE IF NOT EXISTS rate_limits (
          key TEXT NOT NULL,
          ts INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_rate_limits_key_ts
          ON rate_limits(key, ts);

        CREATE TABLE IF NOT EXISTS ai_usage (
          day TEXT PRIMARY KEY,
          requests INTEGER NOT NULL DEFAULT 0,
          model_calls INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS fx_rates (
          currency TEXT PRIMARY KEY,
          rate_from_base REAL NOT NULL,
          updated_at TEXT NOT NULL
        );

        INSERT OR IGNORE INTO fx_rates (currency, rate_from_base, updated_at) VALUES
          ('MDL', 0.2, '2026-12-02'),
          ('USD', 0.011, '2026-12-02'),
          ('EUR', 0.01, '2026-12-02');
      `);

      addColumnIfMissing(db, 'hotels', 'status', "TEXT NOT NULL DEFAULT 'published'");
      addColumnIfMissing(db, 'hotels', 'needs_translation', 'INTEGER NOT NULL DEFAULT 0');
      addColumnIfMissing(db, 'hotels', 'data_quality', "TEXT NOT NULL DEFAULT 'complete'");
      db.exec('CREATE INDEX IF NOT EXISTS idx_hotels_status ON hotels(status, is_closed);');

      addColumnIfMissing(db, 'bookings', 'status', "TEXT NOT NULL DEFAULT 'new'");
      addColumnIfMissing(db, 'bookings', 'manager_note', 'TEXT');
      addColumnIfMissing(db, 'bookings', 'consent_at', 'TEXT');
      addColumnIfMissing(db, 'bookings', 'children', 'INTEGER NOT NULL DEFAULT 0');
      addColumnIfMissing(db, 'bookings', 'client_total_display', 'TEXT');
      db.exec('CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status, created_at DESC);');
    },
  },
  {
    version: 3,
    name: 'travel_stories_v2_module',
    up: (db) => {
      const legacyExists = Boolean(
        db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='stories'").get()
      );
      const isLegacyStories = legacyExists && hasColumn(db, 'stories', 'ring_title_json');

      if (isLegacyStories) {
        const legacyBackupExists = Boolean(
          db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='legacy_stories_v1'").get()
        );
        if (!legacyBackupExists) {
          db.exec('ALTER TABLE stories RENAME TO legacy_stories_v1;');
        }
      }

      db.exec(`
        CREATE TABLE IF NOT EXISTS story_media (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          storage_key TEXT UNIQUE NOT NULL,
          media_url TEXT NOT NULL,
          media_type TEXT NOT NULL DEFAULT 'image',
          mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
          file_size INTEGER NOT NULL DEFAULT 0,
          width INTEGER,
          height INTEGER,
          duration_seconds REAL,
          poster_storage_key TEXT,
          poster_url TEXT,
          alt_text_json TEXT NOT NULL DEFAULT '{"ru":"","ro":"","en":""}',
          focal_point_x REAL NOT NULL DEFAULT 50,
          focal_point_y REAL NOT NULL DEFAULT 50,
          created_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS stories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT UNIQUE NOT NULL,
          internal_name TEXT NOT NULL DEFAULT '',
          title_json TEXT NOT NULL,
          subtitle_json TEXT NOT NULL DEFAULT '{"ru":"","ro":"","en":""}',
          description_json TEXT NOT NULL DEFAULT '{"ru":"","ro":"","en":""}',
          caption_json TEXT NOT NULL DEFAULT '{"ru":"","ro":"","en":""}',
          badge_json TEXT NOT NULL DEFAULT '{"ru":"","ro":"","en":""}',
          bullets_json TEXT NOT NULL DEFAULT '{"ru":[],"ro":[],"en":[]}',
          content_type TEXT NOT NULL DEFAULT 'general',
          media_type TEXT NOT NULL DEFAULT 'image',
          media_id INTEGER REFERENCES story_media(id) ON DELETE SET NULL,
          media_url TEXT NOT NULL DEFAULT '',
          poster_url TEXT,
          text_position TEXT NOT NULL DEFAULT 'bottom',
          status TEXT NOT NULL DEFAULT 'draft',
          show_in_active_feed INTEGER NOT NULL DEFAULT 1,
          active_from TEXT,
          active_until TEXT,
          timezone TEXT NOT NULL DEFAULT 'Europe/Chisinau',
          priority INTEGER NOT NULL DEFAULT 100,
          photo_duration_seconds INTEGER NOT NULL DEFAULT 6,
          hotel_id INTEGER REFERENCES hotels(id) ON DELETE SET NULL,
          country_code TEXT,
          resort_city TEXT,
          region TEXT,
          offer_title_json TEXT,
          offer_price REAL,
          offer_currency TEXT,
          offer_date_from TEXT,
          offer_date_to TEXT,
          offer_nights INTEGER,
          offer_guests INTEGER,
          offer_board TEXT,
          offer_valid_from TEXT,
          offer_valid_until TEXT,
          offer_url TEXT,
          cta_type TEXT NOT NULL DEFAULT 'none',
          cta_label_json TEXT NOT NULL DEFAULT '{"ru":"","ro":"","en":""}',
          cta_url TEXT,
          filter_json TEXT NOT NULL DEFAULT '{}',
          created_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
          updated_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_stories_status ON stories(status);
        CREATE INDEX IF NOT EXISTS idx_stories_feed_dates ON stories(show_in_active_feed, status, active_from, active_until, priority);
        CREATE INDEX IF NOT EXISTS idx_stories_hotel ON stories(hotel_id);
        CREATE INDEX IF NOT EXISTS idx_stories_media ON stories(media_id);

        CREATE TABLE IF NOT EXISTS highlights (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT UNIQUE NOT NULL,
          title_json TEXT NOT NULL,
          description_json TEXT NOT NULL DEFAULT '{"ru":"","ro":"","en":""}',
          cover_media_id INTEGER REFERENCES story_media(id) ON DELETE SET NULL,
          cover_url TEXT NOT NULL DEFAULT '',
          accent TEXT NOT NULL DEFAULT 'teal',
          status TEXT NOT NULL DEFAULT 'draft',
          sort_order INTEGER NOT NULL DEFAULT 100,
          filter_json TEXT NOT NULL DEFAULT '{}',
          created_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
          updated_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_highlights_status_order ON highlights(status, sort_order, id);

        CREATE TABLE IF NOT EXISTS highlight_stories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          highlight_id INTEGER NOT NULL REFERENCES highlights(id) ON DELETE CASCADE,
          story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
          sort_order INTEGER NOT NULL DEFAULT 100,
          added_at TEXT NOT NULL,
          UNIQUE(highlight_id, story_id)
        );
        CREATE INDEX IF NOT EXISTS idx_highlight_stories_order ON highlight_stories(highlight_id, sort_order, id);
        CREATE INDEX IF NOT EXISTS idx_highlight_stories_story ON highlight_stories(story_id);

        CREATE TABLE IF NOT EXISTS collections (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT UNIQUE NOT NULL,
          title_json TEXT NOT NULL,
          description_json TEXT NOT NULL DEFAULT '{"ru":"","ro":"","en":""}',
          cover_media_id INTEGER REFERENCES story_media(id) ON DELETE SET NULL,
          cover_url TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'draft',
          sort_order INTEGER NOT NULL DEFAULT 100,
          published_at TEXT,
          expires_at TEXT,
          created_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
          updated_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_collections_status_order ON collections(status, sort_order, id);

        CREATE TABLE IF NOT EXISTS collection_stories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
          story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
          sort_order INTEGER NOT NULL DEFAULT 100,
          added_at TEXT NOT NULL,
          UNIQUE(collection_id, story_id)
        );
        CREATE INDEX IF NOT EXISTS idx_collection_stories_order ON collection_stories(collection_id, sort_order, id);

        CREATE TABLE IF NOT EXISTS story_destinations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
          country_code TEXT,
          region TEXT,
          city TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_story_destinations_story ON story_destinations(story_id);
        CREATE INDEX IF NOT EXISTS idx_story_destinations_country ON story_destinations(country_code);

        CREATE TABLE IF NOT EXISTS story_views (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
          viewer_id TEXT NOT NULL,
          viewed_at TEXT NOT NULL,
          completed INTEGER NOT NULL DEFAULT 0,
          completion_percentage REAL NOT NULL DEFAULT 0,
          session_id TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_story_views_viewer_story ON story_views(viewer_id, story_id);
        CREATE INDEX IF NOT EXISTS idx_story_views_story_time ON story_views(story_id, viewed_at);

        CREATE TABLE IF NOT EXISTS highlight_views (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          highlight_id INTEGER NOT NULL REFERENCES highlights(id) ON DELETE CASCADE,
          viewer_id TEXT NOT NULL,
          last_viewed_at TEXT NOT NULL,
          last_seen_story_id INTEGER,
          seen_story_ids_json TEXT NOT NULL DEFAULT '[]',
          UNIQUE(highlight_id, viewer_id)
        );
        CREATE INDEX IF NOT EXISTS idx_highlight_views_viewer ON highlight_views(viewer_id, highlight_id);

        CREATE TABLE IF NOT EXISTS story_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          story_id INTEGER REFERENCES stories(id) ON DELETE CASCADE,
          highlight_id INTEGER REFERENCES highlights(id) ON DELETE CASCADE,
          collection_id INTEGER REFERENCES collections(id) ON DELETE CASCADE,
          event_type TEXT NOT NULL,
          viewer_id TEXT NOT NULL,
          session_id TEXT,
          event_metadata_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_story_events_time ON story_events(created_at, event_type);
        CREATE INDEX IF NOT EXISTS idx_story_events_story ON story_events(story_id, event_type);
        CREATE INDEX IF NOT EXISTS idx_story_events_highlight ON story_events(highlight_id, event_type);

        CREATE TABLE IF NOT EXISTS stories_module_settings (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      const nowIso = new Date().toISOString();
      db.prepare(
        `INSERT OR IGNORE INTO stories_module_settings (key, value_json, updated_at) VALUES (?, ?, ?)`
      ).run(
        'config',
        JSON.stringify({
          editor_can_publish: true,
          editor_can_delete: false,
          editor_can_manage_collections: true,
          default_photo_duration: 6,
          video_completion_threshold: 90,
          max_video_mb: 40,
        }),
        nowIso
      );

      // Перенос существующих записей из legacy_stories_v1 в highlights + stories + highlight_stories
      if (isLegacyStories) {
        const legacyRows = db
          .prepare('SELECT * FROM legacy_stories_v1 ORDER BY sort_order ASC, id ASC')
          .all() as Array<Record<string, unknown>>;

        const findMediaStmt = db.prepare('SELECT id FROM story_media WHERE storage_key = ? LIMIT 1');
        const insertMediaStmt = db.prepare(`
          INSERT INTO story_media (
            storage_key, media_url, media_type, mime_type, file_size, created_by, created_at
          ) VALUES (?, ?, 'image', 'image/jpeg', 0, ?, ?)
        `);

        const ensureImageMedia = (rawUrl: string, createdBy: number | null, createdAt: string): number => {
          const url = rawUrl.trim();
          const key = `url:${crypto.createHash('sha1').update(url).digest('hex')}`;
          const found = findMediaStmt.get(key) as { id: number } | undefined;
          if (found) return found.id;
          const ins = insertMediaStmt.run(key, url, createdBy, createdAt);
          return Number(ins.lastInsertRowid);
        };

        const insertHighlight = db.prepare(`
          INSERT INTO highlights (
            slug, title_json, description_json, cover_media_id, cover_url, accent,
            status, sort_order, filter_json, created_by, updated_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        const insertStory = db.prepare(`
          INSERT INTO stories (
            slug, internal_name, title_json, subtitle_json, description_json, badge_json, bullets_json,
            content_type, media_type, media_id, media_url, status, show_in_active_feed,
            active_from, active_until, priority, photo_duration_seconds,
            cta_type, cta_label_json, filter_json, created_by, updated_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'image', ?, ?, ?, ?, ?, ?, ?, 6, 'tours', ?, ?, ?, ?, ?, ?)
        `);

        const linkHighlightStory = db.prepare(`
          INSERT OR IGNORE INTO highlight_stories (highlight_id, story_id, sort_order, added_at)
          VALUES (?, ?, ?, ?)
        `);

        for (const legacy of legacyRows) {
          const slug = String(legacy.slug || `highlight-${legacy.id}`);
          const createdBy = legacy.created_by ? Number(legacy.created_by) : null;
          const updatedBy = legacy.updated_by ? Number(legacy.updated_by) : null;
          const createdAt = String(legacy.created_at || nowIso);
          const updatedAt = String(legacy.updated_at || nowIso);
          const coverUrl = String(legacy.ring_image_url || '');
          const coverMediaId = coverUrl ? ensureImageMedia(coverUrl, createdBy, createdAt) : null;
          const isActive = Number(legacy.is_active ?? 1) === 1;
          const hlStatus = isActive ? 'published' : 'hidden';

          const hlRes = insertHighlight.run(
            slug,
            String(legacy.ring_title_json || '{"ru":"Подборка","ro":"Selecție","en":"Highlight"}'),
            JSON.stringify({ ru: '', ro: '', en: '' }),
            coverMediaId,
            coverUrl,
            String(legacy.ring_accent || 'teal'),
            hlStatus,
            Number(legacy.sort_order ?? 100),
            String(legacy.filter_json || '{}'),
            createdBy,
            updatedBy,
            createdAt,
            updatedAt
          );
          const highlightId = Number(hlRes.lastInsertRowid);

          let slides: Array<Record<string, unknown>> = [];
          try {
            const parsed = JSON.parse(String(legacy.slides_json || '[]'));
            if (Array.isArray(parsed)) slides = parsed;
          } catch {
            slides = [];
          }

          slides.forEach((sl, idx) => {
            const slideImg = String(sl.image_url || coverUrl || '');
            const slideMediaId = slideImg ? ensureImageMedia(slideImg, createdBy, createdAt) : coverMediaId;
            const slideSlug = `${slug}-s${idx + 1}`;
            const titleObj = (sl.title as Record<string, string>) || { ru: slug, ro: slug, en: slug };
            const subtitleObj = (sl.subtitle as Record<string, string>) || { ru: '', ro: '', en: '' };
            const badgeObj = (sl.badge as Record<string, string>) || { ru: '', ro: '', en: '' };
            const bulletsObj = (sl.bullets as Record<string, string[]>) || { ru: [], ro: [], en: [] };
            const ctaObj = (sl.cta_text as Record<string, string>) || {
              ru: 'Смотреть эти отели',
              ro: 'Vezi aceste hoteluri',
              en: 'View these hotels',
            };
            const descObj = {
              ru: (bulletsObj.ru ?? []).join('\n'),
              ro: (bulletsObj.ro ?? []).join('\n'),
              en: (bulletsObj.en ?? []).join('\n'),
            };
            const slideFilter = JSON.stringify(sl.filter || JSON.parse(String(legacy.filter_json || '{}')));

            const stRes = insertStory.run(
              slideSlug,
              String(titleObj.ru || slideSlug),
              JSON.stringify(titleObj),
              JSON.stringify(subtitleObj),
              JSON.stringify(descObj),
              JSON.stringify(badgeObj),
              JSON.stringify(bulletsObj),
              'recommendation',
              slideMediaId,
              slideImg,
              isActive ? 'published' : 'draft',
              isActive ? 1 : 0,
              legacy.starts_at ? String(legacy.starts_at) : null,
              legacy.ends_at ? String(legacy.ends_at) : null,
              Number(legacy.sort_order ?? 100) + idx,
              JSON.stringify(ctaObj),
              slideFilter,
              createdBy,
              updatedBy,
              createdAt,
              updatedAt
            );
            const storyId = Number(stRes.lastInsertRowid);
            linkHighlightStory.run(highlightId, storyId, (idx + 1) * 10, createdAt);
          });
        }
      }
    },
  },
];

function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((row) => row.version));

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;

    db.exec('BEGIN IMMEDIATE;');
    try {
      migration.up(db);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        migration.version,
        migration.name,
        new Date().toISOString()
      );
      db.exec('COMMIT;');
    } catch (error) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore rollback failure
      }
      throw error;
    }
  }
}
