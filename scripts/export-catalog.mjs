import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const ROOT = process.cwd();
const DB_PATH = path.join(ROOT, 'data', 'aeroroute.db');
const OUT_DIR = path.join(ROOT, 'exports');

const PUBLIC_TABLES = [
  'countries',
  'hotels',
  'hotel_source_sync',
  'hotel_ratings_history',
  'hotel_reviews',
  'city_events',
  'story_media',
  'stories',
  'highlights',
  'highlight_stories',
  'collections',
  'collection_stories',
  'story_destinations',
  'stories_module_settings',
];

function parseArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

if (!fs.existsSync(DB_PATH)) {
  console.error('Database not found:', DB_PATH);
  process.exit(1);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

const sqliteOut = path.resolve(parseArg('--sqlite', path.join(OUT_DIR, 'aeroroute-catalog.db')));
const jsonOut = path.resolve(parseArg('--json', path.join(OUT_DIR, 'aeroroute-catalog.json')));

if (fs.existsSync(sqliteOut)) {
  fs.unlinkSync(sqliteOut);
}

const sourceDb = new DatabaseSync(DB_PATH, { readOnly: false });
sourceDb.exec('PRAGMA busy_timeout = 5000;');

// Create consistent WAL-safe snapshot first
const escapedPath = sqliteOut.replace(/'/g, "''");
sourceDb.exec(`VACUUM INTO '${escapedPath}';`);
sourceDb.close();

// Sanitize private/session tables inside exported SQLite snapshot
const exportDb = new DatabaseSync(sqliteOut);
exportDb.exec('PRAGMA foreign_keys = OFF;');
for (const privateTable of ['admin_sessions', 'ai_chat_sessions', 'bookings', 'admin_users']) {
  try {
    exportDb.exec(`DELETE FROM ${privateTable};`);
  } catch {
    // Table may not exist yet on older snapshots
  }
}
for (const table of ['stories', 'highlights', 'collections', 'story_media']) {
  try {
    if (table === 'story_media') {
      exportDb.exec('UPDATE story_media SET created_by = NULL;');
    } else {
      exportDb.exec(`UPDATE ${table} SET created_by = NULL, updated_by = NULL;`);
    }
  } catch {
    // Ignore if table/column does not exist yet
  }
}
exportDb.exec('PRAGMA foreign_keys = ON;');
exportDb.exec('VACUUM;');

// Export clean JSON bundle for PostgreSQL / Supabase / Turso / remote seeders
const payload = {
  exported_at: new Date().toISOString(),
  source: 'AERO // ROUTE SQLite catalog (sanitized, zero sessions/users/bookings)',
  tables: {},
};

const counts = {};
for (const table of PUBLIC_TABLES) {
  try {
    const rows = exportDb.prepare(`SELECT * FROM ${table}`).all();
    payload.tables[table] = rows;
    counts[table] = rows.length;
  } catch {
    payload.tables[table] = [];
    counts[table] = 0;
  }
}
exportDb.close();

fs.writeFileSync(jsonOut, JSON.stringify(payload, null, 2), 'utf8');

console.log('Sanitized catalog export complete:');
console.log('  SQLite:', sqliteOut, `(${(fs.statSync(sqliteOut).size / 1024 / 1024).toFixed(2)} MB)`);
console.log('  JSON:  ', jsonOut, `(${(fs.statSync(jsonOut).size / 1024 / 1024).toFixed(2)} MB)`);
console.log('  Counts:', counts);
