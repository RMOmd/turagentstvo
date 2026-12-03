import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const apply = args.includes('--apply');

const configuredDbPath = (process.env.DB_PATH || '').trim();
const dbPath = configuredDbPath
  ? path.isAbsolute(configuredDbPath)
    ? configuredDbPath
    : path.resolve(process.cwd(), configuredDbPath)
  : path.join(process.cwd(), 'data', 'aeroroute.db');

if (!fs.existsSync(dbPath)) {
  console.error(`[mark-osm-drafts] DB not found: ${dbPath}`);
  process.exit(1);
}

const db = new DatabaseSync(dbPath, apply ? {} : { readOnly: true });

// Выявляем отели, импортированные из OpenStreetMap или имеющие шаблонные/выдуманные метрики
const candidates = db
  .prepare(
    `SELECT id, slug, name, country, city, stars, status, data_quality,
            food_score, beach_score, sea_distance_m, quiet_score, overall_score,
            google_score, tripadvisor_score, tophotels_score, total_reviews,
            agent_summary
     FROM hotels
     WHERE agent_summary LIKE '%OpenStreetMap%'
        OR agent_summary LIKE '%Ожидает синхронизации отзывов%'
        OR (
          food_score = 8.0
          AND beach_score = 8.0
          AND sea_distance_m = 250
          AND kids_score = 7.5
          AND quiet_score = 8.0
          AND overall_score = 8.0
          AND google_score IS NULL
          AND tripadvisor_score IS NULL
          AND tophotels_score IS NULL
        )
     ORDER BY id ASC`
  )
  .all();

if (apply && candidates.length > 0) {
  const ids = candidates.map((c) => c.id);
  const placeholders = ids.map(() => '?').join(', ');
  db.prepare(
    `UPDATE hotels
     SET status = 'draft',
         data_quality = 'needs_verification',
         updated_at = ?
     WHERE id IN (${placeholders})`
  ).run(new Date().toISOString(), ...ids);
}

console.log(
  JSON.stringify(
    {
      mode: apply ? 'apply' : 'dry-run',
      matched_count: candidates.length,
      updated_count: apply ? candidates.length : 0,
      sample: candidates.slice(0, 30).map((h) => ({
        id: h.id,
        name: h.name,
        country: h.country,
        city: h.city,
        stars: h.stars,
        status: h.status,
      })),
    },
    null,
    2
  )
);
