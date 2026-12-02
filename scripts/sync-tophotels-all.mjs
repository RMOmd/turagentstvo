import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { computeWeightedScore10 } from './adapters/ratings.mjs';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const STOP_WORDS = new Set([
  'hotel', 'resort', 'spa', 'beach', 'club', 'suites', 'suite', 'palace',
  'grand', 'royal', 'aqua', 'park', 'adults', 'only', 'by', 'the', 'and',
  'at', 'in', 'of', 'boutique', 'select', 'deluxe', 'holidays',
]);

function cleanHotelName(name) {
  return String(name || '')
    .replace(/_[A-Z]{2,4}\b/g, '')
    .replace(/\(Adults Only[^)]*\)/gi, '')
    .replace(/-(?:Grand )?Select-/gi, '')
    .replace(/\b\d+\s*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[^a-zа-я0-9\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(str) {
  return normalizeText(str)
    .split(' ')
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function parseSearchSections(itemsHTML) {
  if (!itemsHTML) return [];
  const sections = itemsHTML.split(/<section class="search">/i).slice(1);
  const out = [];
  for (const sec of sections) {
    const idMatch = sec.match(/href="\/hotel\/(al\d+)"/i);
    if (!idMatch) continue;
    const extId = idMatch[1];

    const nameMatch = sec.match(/<span class="search__cut-hotel">([\s\S]*?)<\/span>\s*<span>/i) ||
      sec.match(/<span class="search__cut-hotel">([\s\S]*?)<\/div>/i);
    const title = nameMatch ? nameMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';

    const rateMatch = sec.match(/class="search__rate[^"]*">\s*([0-9]+(?:[.,][0-9]+)?)\s*<\/span>/i);
    const score5 = rateMatch ? parseFloat(rateMatch[1].replace(',', '.')) : null;

    const countryMatch = sec.match(/<span class="hint hint--top">\s*([^<]+?)\s*<\/span>/i);
    const country = countryMatch ? countryMatch[1].trim() : '';

    const cityMatch = sec.match(/class="search__city"[\s\S]*?>\s*([^<]+?)\s*<\/span>/i);
    const city = cityMatch ? cityMatch[1].trim() : '';

    out.push({ extId, title, score5, country, city });
  }
  return out;
}

function pickBestCandidate(hotel, candidates) {
  const cleanTarget = cleanHotelName(hotel.name);
  const targetTokens = tokenize(cleanTarget);
  const normTarget = normalizeText(cleanTarget);
  const normCountry = normalizeText(hotel.country);

  let best = null;
  let bestScore = 0;

  for (const c of candidates) {
    const candCountry = normalizeText(c.country);
    // Country must match when both are present
    if (normCountry && candCountry && normCountry !== candCountry) {
      continue;
    }

    const normCand = normalizeText(c.title);
    if (!normCand) continue;

    if (normCand === normTarget) {
      return { ...c, confidence: 1.0 };
    }

    const candTokens = tokenize(c.title);
    if (targetTokens.length === 0 || candTokens.length === 0) continue;

    const candSet = new Set(candTokens);
    let overlap = 0;
    for (const t of targetTokens) {
      if (candSet.has(t)) overlap++;
    }
    if (overlap === 0) continue;

    const ratio = overlap / targetTokens.length;
    const jaccard = overlap / (targetTokens.length + candTokens.length - overlap);
    let score = ratio * 0.65 + jaccard * 0.35;
    if (normCand.includes(normTarget) || normTarget.includes(normCand)) score += 0.15;

    if (score > bestScore && overlap >= Math.min(2, targetTokens.length)) {
      bestScore = score;
      best = { ...c, confidence: Math.round(Math.min(score, 1) * 100) / 100 };
    }
  }

  return best && best.confidence >= 0.72 ? best : null;
}

async function searchTopHotelsAjax(query) {
  const url = `https://tophotels.ru/al/search?ajx=1&page=1&text=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': UA,
      'X-Requested-With': 'XMLHttpRequest',
      Referer: 'https://tophotels.ru/catalog/hotels',
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return parseSearchSections(data.itemsHTML || '');
}

async function fetchTopHotelsReviewsCount(extId) {
  const url = `https://tophotels.ru/hotel/${extId}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'ru-RU,ru;q=0.9' },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) return { url, score5: null, reviewsCount: 0 };
  const html = await res.text();
  const ratingMatch = html.match(
    /<b[^>]*>\s*<span>\s*([0-9]+(?:[.,][0-9]+)?)\s*<\/span>[\s\S]{0,120}?<div>\s*Общий рейтинг\s*<\/div>/i,
  );
  const score5 = ratingMatch ? parseFloat(ratingMatch[1].replace(',', '.')) : null;
  const countMatch = html.match(
    /<b[^>]*class="bold"[^>]*>\s*([\d\s]+)\s*<\/b>\s*<span>\s*всего оценок и отзывов/i,
  );
  const reviewsCount = countMatch ? parseInt(countMatch[1].replace(/\s+/g, ''), 10) : 0;
  return {
    url,
    score5: Number.isFinite(score5) && score5 > 0 && score5 <= 5 ? score5 : null,
    reviewsCount: Number.isFinite(reviewsCount) ? reviewsCount : 0,
  };
}

async function main() {
  const db = new DatabaseSync(path.join(process.cwd(), 'data', 'aeroroute.db'));
  const hotels = db
    .prepare(
      `SELECT h.id, h.name, h.country, h.city, h.tophotels_score, h.tripadvisor_score, h.google_score, h.overall_score, h.total_reviews
       FROM hotels h
       WHERE h.tophotels_score IS NULL
          OR NOT EXISTS (
            SELECT 1 FROM hotel_source_sync s
            WHERE s.hotel_id = h.id AND s.source = 'tophotels' AND s.hotel_external_id LIKE 'al%'
          )
       ORDER BY h.id ASC`,
    )
    .all();

  console.log(`[TopHotels Auto] ${hotels.length} hotels without real al... TopHotels link/score`);

  const now = new Date().toISOString();
  let matched = 0;
  let rated = 0;
  let missed = 0;
  let errors = 0;

  const upsertSync = db.prepare(`
    INSERT INTO hotel_source_sync (hotel_id, source, hotel_external_id, last_synced_at)
    VALUES (?, 'tophotels', ?, ?)
    ON CONFLICT(hotel_id, source) DO UPDATE SET
      hotel_external_id = excluded.hotel_external_id,
      last_synced_at = excluded.last_synced_at
  `);
  const insertHist = db.prepare(`
    INSERT INTO hotel_ratings_history (hotel_id, source, score, reviews_count, source_url, status, error_message, checked_at)
    VALUES (?, 'tophotels', ?, ?, ?, ?, ?, ?)
  `);
  const latestNuiteeStmt = db.prepare(`
    SELECT score, reviews_count FROM hotel_ratings_history
    WHERE hotel_id = ? AND source = 'nuitee' AND status = 'ok'
    ORDER BY id DESC LIMIT 1
  `);
  const updateHotel = db.prepare(`
    UPDATE hotels SET tophotels_score = ?, overall_score = ?, total_reviews = ?, updated_at = ? WHERE id = ?
  `);

  const CONCURRENCY = 3;
  for (let i = 0; i < hotels.length; i += CONCURRENCY) {
    const batch = hotels.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (h) => {
        try {
          const clean = cleanHotelName(h.name);
          if (!clean) {
            missed++;
            return;
          }
          const candidates = await searchTopHotelsAjax(clean);
          const best = pickBestCandidate(h, candidates);
          if (!best) {
            missed++;
            return;
          }

          matched++;
          upsertSync.run(h.id, best.extId, now);

          const details = await fetchTopHotelsReviewsCount(best.extId);
          const score5 = details.score5 ?? best.score5;
          const reviewsCount = details.reviewsCount || 0;

          if (score5 && score5 > 0 && score5 <= 5) {
            const thScore10 = Math.round(score5 * 2 * 10) / 10;
            insertHist.run(h.id, score5, reviewsCount, details.url, 'ok', null, now);

            const nuitee = latestNuiteeStmt.get(h.id);
            const inputs = [{ score: thScore10, reviews_count: reviewsCount }];
            if (nuitee?.score) inputs.push({ score: nuitee.score, reviews_count: nuitee.reviews_count || 0 });
            if (h.tripadvisor_score != null) inputs.push({ score: h.tripadvisor_score, reviews_count: 50 });
            if (h.google_score != null) inputs.push({ score: h.google_score, reviews_count: 50 });

            const { final_score_10, total_reviews } = computeWeightedScore10(inputs);
            updateHotel.run(
              thScore10,
              final_score_10 ?? thScore10,
              Math.max(Number(h.total_reviews || 0), total_reviews),
              now,
              h.id,
            );
            rated++;
            if (rated <= 15 || rated % 25 === 0) {
              console.log(
                `  [+${rated}] ${h.name} (${h.country}) -> ${best.extId} (${best.title}) : ${score5}/5 (${thScore10}/10, ${reviewsCount} rev)`,
              );
            }
          }
        } catch (err) {
          errors++;
          if (errors <= 10) console.warn(`  [ERR] ${h.name}: ${err.message}`);
        }
      }),
    );
    await new Promise((r) => setTimeout(r, 120));
  }

  console.log(`\n[TopHotels Auto Done] total=${hotels.length}, matched=${matched}, rated=${rated}, missed=${missed}, errors=${errors}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

