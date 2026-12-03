import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const GOOGLE_HOSTS = new Set([
  'www.google.com',
  'google.com',
  'maps.google.com',
  'maps.app.goo.gl',
  'www.google.md',
  'www.google.ro',
  'www.google.ru',
]);

const TRIPADVISOR_HOSTS = new Set([
  'www.tripadvisor.com',
  'tripadvisor.com',
  'www.tripadvisor.ru',
  'tripadvisor.ru',
  'www.tripadvisor.ro',
  'www.tripadvisor.co.uk',
  'www.tripadvisor.com.gr',
  'www.tripadvisor.com.tr',
  'www.tripadvisor.de',
  'www.tripadvisor.fr',
  'www.tripadvisor.es',
  'www.tripadvisor.it',
]);

function isValidHttps(raw, allowed) {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    return allowed.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

const configuredDbPath = (process.env.DB_PATH || '').trim();
const dbPath = configuredDbPath
  ? path.isAbsolute(configuredDbPath)
    ? configuredDbPath
    : path.resolve(process.cwd(), configuredDbPath)
  : path.join(process.cwd(), 'data', 'aeroroute.db');

if (!fs.existsSync(dbPath)) {
  console.error(`[audit-source-urls] DB not found: ${dbPath}`);
  process.exit(1);
}

const db = new DatabaseSync(dbPath, { readOnly: true });
const rows = db
  .prepare(
    `SELECT s.id, s.hotel_id, h.name, s.source, s.hotel_external_id, s.source_url
     FROM hotel_source_sync s
     JOIN hotels h ON h.id = s.hotel_id
     WHERE s.source IN ('google', 'tripadvisor')
     ORDER BY s.id ASC`
  )
  .all();

const invalid = [];
for (const row of rows) {
  const allowed = row.source === 'google' ? GOOGLE_HOSTS : TRIPADVISOR_HOSTS;
  const candidate = row.source_url || (String(row.hotel_external_id || '').startsWith('http') ? row.hotel_external_id : '');
  if (!candidate || !isValidHttps(candidate, allowed)) {
    invalid.push({
      sync_id: row.id,
      hotel_id: row.hotel_id,
      hotel_name: row.name,
      source: row.source,
      source_url: row.source_url,
      hotel_external_id: row.hotel_external_id,
    });
  }
}

console.log(
  JSON.stringify(
    {
      checked_rows: rows.length,
      invalid_count: invalid.length,
      invalid,
    },
    null,
    2
  )
);
