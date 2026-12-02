import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'aeroroute.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  initSchema(db);
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync) {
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
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN image_url TEXT;');
  } catch {
    // Колонка уже существует
  }
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN full_description TEXT;');
  } catch {
    // Колонка уже существует
  }
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN full_description_ru TEXT;');
  } catch {}
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN pitch_ru TEXT;');
  } catch {}
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN full_description_ro TEXT;');
  } catch {}
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN full_description_en TEXT;');
  } catch {}
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN pitch_ro TEXT;');
  } catch {}
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN pitch_en TEXT;');
  } catch {}
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN tophotels_score REAL;');
  } catch {}
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN tripadvisor_score REAL;');
  } catch {}
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN google_score REAL;');
  } catch {}
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN total_reviews INTEGER DEFAULT 0;');
  } catch {}
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN is_closed INTEGER NOT NULL DEFAULT 0;');
  } catch {}
  try {
    db.exec('ALTER TABLE hotels ADD COLUMN closed_reason TEXT;');
  } catch {}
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
  `);
  db.exec(`

    CREATE INDEX IF NOT EXISTS idx_hotels_country ON hotels(country);
    CREATE INDEX IF NOT EXISTS idx_hotels_region ON hotels(region);
    CREATE INDEX IF NOT EXISTS idx_hotels_food ON hotels(food_score DESC);
    CREATE INDEX IF NOT EXISTS idx_hotels_sea ON hotels(sea_distance_m ASC);
    CREATE INDEX IF NOT EXISTS idx_hotels_history ON hotels(history_distance_km ASC);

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
  `);
  try {
    db.exec('ALTER TABLE hotel_source_sync ADD COLUMN source_url TEXT;');
  } catch {}
  try {
    db.exec("ALTER TABLE hotel_source_sync ADD COLUMN sync_status TEXT DEFAULT 'ok';");
  } catch {}

  for (const alterSql of [
    'ALTER TABLE hotels ADD COLUMN nuitee_hotel_id TEXT;',
    'ALTER TABLE hotels ADD COLUMN final_score_10 REAL;',
    'ALTER TABLE hotels ADD COLUMN google_reviews_count INTEGER DEFAULT 0;',
    'ALTER TABLE hotels ADD COLUMN tripadvisor_reviews_count INTEGER DEFAULT 0;',
    'ALTER TABLE hotels ADD COLUMN tophotels_reviews_count INTEGER DEFAULT 0;',
  ]) {
    try {
      db.exec(alterSql);
    } catch {}
  }

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_hotels_nuitee_id
      ON hotels(nuitee_hotel_id)
      WHERE nuitee_hotel_id IS NOT NULL;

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

    CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin
      ON admin_sessions(admin_id);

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

    CREATE INDEX IF NOT EXISTS idx_stories_active_order
      ON stories(is_active, sort_order, id);

    CREATE TABLE IF NOT EXISTS ai_chat_sessions (
      session_id TEXT PRIMARY KEY,
      state_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_chat_sessions_expires
      ON ai_chat_sessions(expires_at);
  `);

  db.exec(`
    UPDATE hotels
    SET final_score_10 = ROUND(overall_score, 2)
    WHERE final_score_10 IS NULL;
  `);
}

