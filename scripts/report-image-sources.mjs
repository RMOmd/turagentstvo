import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const configuredDbPath = (process.env.DB_PATH || '').trim();
const dbPath = configuredDbPath
  ? path.isAbsolute(configuredDbPath)
    ? configuredDbPath
    : path.resolve(process.cwd(), configuredDbPath)
  : path.join(process.cwd(), 'data', 'aeroroute.db');

if (!fs.existsSync(dbPath)) {
  console.error(`[report-image-sources] DB not found: ${dbPath}`);
  process.exit(1);
}

const db = new DatabaseSync(dbPath, { readOnly: true });
const hotelRows = db
  .prepare("SELECT id, name, image_url FROM hotels WHERE image_url IS NOT NULL AND TRIM(image_url) != ''")
  .all();

const domainCounts = new Map();
const domainSamples = new Map();

for (const row of hotelRows) {
  const raw = String(row.image_url).trim();
  let key = 'invalid-or-relative';
  if (raw.startsWith('/')) {
    key = `local:${raw.split('/').slice(0, 3).join('/')}`;
  } else {
    try {
      key = new URL(raw).hostname.toLowerCase();
    } catch {
      key = 'invalid-url';
    }
  }
  domainCounts.set(key, (domainCounts.get(key) || 0) + 1);
  if (!domainSamples.has(key)) {
    domainSamples.set(key, raw);
  }
}

const totalHotels = db.prepare('SELECT COUNT(*) as c FROM hotels').get().c;
const breakdown = Array.from(domainCounts.entries())
  .sort((a, b) => b[1] - a[1])
  .map(([domain, count]) => ({ domain, count, sample_url: domainSamples.get(domain) }));

console.log(
  JSON.stringify(
    {
      total_hotels: totalHotels,
      hotels_with_image_url: hotelRows.length,
      hotels_without_image_url: totalHotels - hotelRows.length,
      domains: breakdown,
    },
    null,
    2
  )
);
