import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const ROOT = process.cwd();
const DEFAULT_DB = path.join(ROOT, 'data', 'aeroroute.db');
const DEFAULT_JSON = path.join(ROOT, 'exports', 'aeroroute-catalog.json');

const IMPORT_ORDER = [
  'countries',
  'hotels',
  'hotel_source_sync',
  'hotel_ratings_history',
  'hotel_reviews',
  'city_events',
  'stories',
];

function parseArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

const jsonPath = path.resolve(parseArg('--in', DEFAULT_JSON));
const dbPath = path.resolve(parseArg('--db', DEFAULT_DB));

if (!fs.existsSync(jsonPath)) {
  console.error('Catalog JSON not found:', jsonPath);
  console.error('Run `npm run catalog:export` first on the source machine.');
  process.exit(1);
}

if (!fs.existsSync(dbPath)) {
  console.error('Target SQLite DB not initialized yet:', dbPath);
  console.error('Start the app once (so schema initializes) or copy aeroroute-catalog.db directly.');
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const tables = raw?.tables || {};

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA foreign_keys = OFF;');
db.exec('BEGIN IMMEDIATE;');

try {
  for (const table of IMPORT_ORDER) {
    const rows = Array.isArray(tables[table]) ? tables[table] : [];
    if (rows.length === 0) continue;

    const existingCols = db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .map((c) => String(c.name));
    const colSet = new Set(existingCols);

    const rowCols = Object.keys(rows[0]).filter((c) => colSet.has(c));
    if (rowCols.length === 0) continue;

    const placeholders = rowCols.map(() => '?').join(', ');
    const stmt = db.prepare(
      `INSERT OR REPLACE INTO ${table} (${rowCols.join(', ')}) VALUES (${placeholders})`
    );

    for (const row of rows) {
      const vals = rowCols.map((c) => (row[c] === undefined ? null : row[c]));
      stmt.run(...vals);
    }
    console.log(`Imported ${rows.length} rows into ${table}`);
  }
  db.exec('COMMIT;');
} catch (err) {
  db.exec('ROLLBACK;');
  throw err;
} finally {
  db.exec('PRAGMA foreign_keys = ON;');
  db.close();
}

console.log('Catalog import complete:', dbPath);
