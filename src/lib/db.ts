import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';

let dbInstance: DatabaseSync | null = null;
let loadedDbPath: string | null = null;

export function resolveDbPath(): string {
  const configured = process.env.DB_PATH?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(/*turbopackIgnore: true*/ process.cwd(), configured);
  }
  return path.join(process.cwd(), 'data', 'aeroroute.db');
}

export function resetDbForTests(): void {
  if (dbInstance) {
    try {
      (dbInstance as unknown as { close?: () => void }).close?.();
    } catch {
      // ignore close errors during test teardown
    }
    dbInstance = null;
    loadedDbPath = null;
  }
}

export function getDb(): DatabaseSync {
  const dbPath = resolveDbPath();
  if (dbInstance && loadedDbPath === dbPath) return dbInstance;
  if (dbInstance && loadedDbPath !== dbPath) {
    resetDbForTests();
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
