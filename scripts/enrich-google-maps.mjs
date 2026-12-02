import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { computeWeightedScore10 } from './adapters/ratings.mjs';

const execFileAsync = promisify(execFile);
const PYTHON_SCRIPT = path.join(process.cwd(), 'scripts', 'parse_google_maps_url.py');

async function fetchGoogleRatingViaSearch(hotelName, city, country) {
  const query = `${hotelName} ${city || ''} ${country || ''}`.replace(/\s+/g, ' ').trim();
  const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(query)}`;

  try {
    const { stdout } = await execFileAsync(
      'python',
      [PYTHON_SCRIPT, searchUrl],
      { timeout: 25_000 }
    );
    const data = JSON.parse(stdout.trim());
    if (data.score5 && Number.isFinite(data.score5) && data.score5 >= 1 && data.score5 <= 5) {
      return {
        score5: data.score5,
        reviewsCount: Number(data.reviewsCount) || 0,
        title: data.title || null,
        url: searchUrl,
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function main() {
  const db = new DatabaseSync(path.join(process.cwd(), 'data', 'aeroroute.db'));

  const limit = parseInt(process.argv[2] || '20', 10);
  console.log(`[Google Maps Enricher] Target hotels to enrich: ${limit}`);

  const hotels = db
    .prepare(
      `SELECT id, name, city, country, stars,
              tophotels_score, tripadvisor_score, google_score, overall_score, total_reviews
       FROM hotels
       WHERE google_score IS NULL
       ORDER BY CASE WHEN tophotels_score IS NOT NULL OR tripadvisor_score IS NOT NULL THEN 0 ELSE 1 END,
                stars DESC, id ASC
       LIMIT ?`,
    )
    .all(limit);

  console.log(`[Google Maps Enricher] Found ${hotels.length} hotels needing Google rating`);

  const now = new Date().toISOString();
  let enriched = 0;
  let missed = 0;

  const insertHist = db.prepare(`
    INSERT INTO hotel_ratings_history (hotel_id, source, score, reviews_count, source_url, status, error_message, checked_at)
    VALUES (?, 'google', ?, ?, ?, ?, ?, ?)
  `);
  const upsertSync = db.prepare(`
    INSERT INTO hotel_source_sync (hotel_id, source, source_url, hotel_external_id, last_synced_at)
    VALUES (?, 'google', ?, ?, ?)
    ON CONFLICT(hotel_id, source) DO UPDATE SET
      source_url = excluded.source_url,
      hotel_external_id = excluded.hotel_external_id,
      last_synced_at = excluded.last_synced_at
  `);
  const updateHotel = db.prepare(`
    UPDATE hotels SET google_score = ?, overall_score = ?, total_reviews = ?, updated_at = ? WHERE id = ?
  `);

  for (let i = 0; i < hotels.length; i++) {
    const h = hotels[i];
    console.log(`[${i + 1}/${hotels.length}] Checking: ${h.name} (${h.city}, ${h.country})...`);

    const result = await fetchGoogleRatingViaSearch(h.name, h.city, h.country);
    if (result) {
      const gScore10 = Math.round(result.score5 * 2 * 10) / 10;
      insertHist.run(h.id, result.score5, result.reviewsCount, result.url, 'ok', null, now);
      upsertSync.run(h.id, result.url, result.url, now);

      const inputs = [{ score: gScore10, reviews_count: result.reviewsCount || 50 }];
      if (h.tophotels_score != null) inputs.push({ score: h.tophotels_score, reviews_count: 50 });
      if (h.tripadvisor_score != null) inputs.push({ score: h.tripadvisor_score, reviews_count: 50 });

      const { final_score_10, total_reviews } = computeWeightedScore10(inputs);
      updateHotel.run(
        gScore10,
        final_score_10 ?? gScore10,
        Math.max(Number(h.total_reviews || 0), total_reviews),
        now,
        h.id,
      );

      enriched++;
      console.log(
        `  -> [OK] Google: ${result.score5}/5 (${gScore10}/10, ${result.reviewsCount} rev) | New Overall: ${final_score_10}`,
      );
    } else {
      missed++;
      console.log('  -> [SKIP] No score found');
    }

    await new Promise((r) => setTimeout(r, 300));
  }

  const finalGoogleCount = db.prepare('SELECT count(id) as c FROM hotels WHERE google_score IS NOT NULL').get().c;
  console.log(`\n[Google Maps Enricher Done] Enriched: ${enriched}, Missed: ${missed}`);
  console.log(`[Database State] Total hotels with Google ratings now: ${finalGoogleCount}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
