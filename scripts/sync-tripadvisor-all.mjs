import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { computeWeightedScore10 } from './adapters/ratings.mjs';

const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

async function parseTripAdvisorUrl(url) {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': MOBILE_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return { score5: null, reviewsCount: 0, status: `HTTP ${res.status}` };
    const text = await res.text();
    const mRating = text.match(/"ratingValue":\s*"?([0-9.]+)"?/) || text.match(/([1-5]\.[0-9])\s*of\s*5/);
    const mReviews = text.match(/"reviewCount":\s*"?([0-9]+)"?/) || text.match(/([\d,]+)\s*reviews/i);
    const score5 = mRating && Number.isFinite(parseFloat(mRating[1])) ? parseFloat(mRating[1]) : null;
    const reviewsCount = mReviews ? parseInt(mReviews[1].replace(/,/g, ''), 10) || 0 : 0;
    return { score5, reviewsCount, status: 'ok' };
  } catch (err) {
    return { score5: null, reviewsCount: 0, status: err.message };
  }
}

async function main() {
  const db = new DatabaseSync(path.join(process.cwd(), 'data', 'aeroroute.db'));

  // Hotels with existing TripAdvisor link
  const hotelsWithUrl = db
    .prepare(
      `SELECT h.id, h.name, h.country, h.city, h.tophotels_score, h.tripadvisor_score, h.google_score, h.overall_score, h.total_reviews,
              s.source_url, s.hotel_external_id
       FROM hotels h
       JOIN hotel_source_sync s ON s.hotel_id = h.id AND s.source = 'tripadvisor'
       WHERE (s.source_url LIKE 'http%' OR s.hotel_external_id LIKE 'http%')
       ORDER BY h.id ASC`,
    )
    .all();

  console.log(`[TripAdvisor Sync] Found ${hotelsWithUrl.length} hotels with TripAdvisor URL`);

  const now = new Date().toISOString();
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  const insertHist = db.prepare(`
    INSERT INTO hotel_ratings_history (hotel_id, source, score, reviews_count, source_url, status, error_message, checked_at)
    VALUES (?, 'tripadvisor', ?, ?, ?, ?, ?, ?)
  `);
  const updateHotel = db.prepare(`
    UPDATE hotels SET tripadvisor_score = ?, overall_score = ?, total_reviews = ?, updated_at = ? WHERE id = ?
  `);

  for (const h of hotelsWithUrl) {
    const rawUrl = h.source_url || h.hotel_external_id;
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
      skipped++;
      continue;
    }

    try {
      const { score5, reviewsCount, status } = await parseTripAdvisorUrl(rawUrl);
      if (score5 != null && score5 > 0) {
        const taScore10 = Math.round(score5 * 2 * 10) / 10;
        insertHist.run(h.id, score5, reviewsCount, rawUrl, 'ok', null, now);

        const inputs = [{ score: taScore10, reviews_count: reviewsCount || 50 }];
        if (h.tophotels_score != null) inputs.push({ score: h.tophotels_score, reviews_count: 50 });
        if (h.google_score != null) inputs.push({ score: h.google_score, reviews_count: 50 });

        const { final_score_10, total_reviews } = computeWeightedScore10(inputs);
        updateHotel.run(
          taScore10,
          final_score_10 ?? taScore10,
          Math.max(Number(h.total_reviews || 0), total_reviews),
          now,
          h.id,
        );
        updated++;
        console.log(`  [OK] ${h.name} (${h.country}) -> ${score5}/5 (${taScore10}/10, ${reviewsCount} reviews) -> overall: ${final_score_10}`);
      } else {
        failed++;
        console.warn(`  [SKIP] ${h.name}: ${status}`);
      }
    } catch (err) {
      failed++;
      console.error(`  [ERR] ${h.name}:`, err.message);
    }

    await new Promise((r) => setTimeout(r, 400));
  }

  console.log(`\n[TripAdvisor Sync Done] total=${hotelsWithUrl.length}, updated=${updated}, failed=${failed}, skipped=${skipped}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
