import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  fetchGoogleRating,
  fetchTripAdvisorRating,
  computeWeightedScore10,
} from './adapters/ratings.mjs';

function loadEnv() {
  const env = { ...process.env };
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
      const idx = trimmed.indexOf('=');
      const k = trimmed.slice(0, idx).trim();
      const v = trimmed.slice(idx + 1).trim();
      if (!env[k]) env[k] = v;
    }
  }
  return env;
}

const COUNTRY_NAME_TO_CODE = {
  'Египет': 'EG',
  'Тунис': 'TN',
  'Турция': 'TR',
  'Кипр': 'CY',
  'Греция': 'GR',
  'Танзания': 'TZ',
  'Таиланд': 'TH',
  'Грузия': 'GE',
  'Италия': 'IT',
  'Болгария': 'BG',
  'Мальдивы': 'MV',
  'Мексика': 'MX',
  'Испания': 'ES',
  'Марокко': 'MA',
  'ОАЭ': 'AE',
  'Франция': 'FR',
  'Япония': 'JP',
  'Черногория': 'ME',
  'Словения': 'SI',
  'Хорватия': 'HR',
  'Вьетнам': 'VN',
  'Индонезия': 'ID',
  'Иордания': 'JO',
  'Индия': 'IN',
  'Доминикана': 'DO',
  'Сингапур': 'SG',
};

const STOP_WORDS = new Set([
  'hotel', 'resort', 'spa', 'beach', 'club', 'suites', 'suite', 'palace',
  'grand', 'royal', 'aqua', 'park', 'adults', 'only', 'by', 'the', 'and',
  'at', 'in', 'of', 'sharm', 'el', 'sheikh', 'hurghada', 'makadi', 'bay',
  'alanya', 'antalya', 'kemer', 'belek', 'side', 'bodrum', 'marmaris',
]);

function normalizeName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/&amp;|&/g, ' ')
    .replace(/\b\d+\s*\*/g, ' ')
    .replace(/[^a-zа-яё0-9\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(name) {
  return normalizeName(name)
    .split(' ')
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function haversineKm(lat1, lng1, lat2, lng2) {
  if (!lat1 || !lng1 || !lat2 || !lng2) return 9999;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function findBestNuiteeMatch(hotel, catalog) {
  if (!catalog || catalog.length === 0) return null;
  const normTarget = normalizeName(hotel.name);
  const tokensTarget = tokenize(hotel.name);
  if (tokensTarget.length === 0) return null;

  let best = null;
  let bestScore = 0;

  for (const nh of catalog) {
    if (!nh.name) continue;
    const normCand = normalizeName(nh.name);
    if (normCand === normTarget) {
      return nh;
    }
    const tokensCand = tokenize(nh.name);
    if (tokensCand.length === 0) continue;

    const candSet = new Set(tokensCand);
    let overlap = 0;
    for (const t of tokensTarget) {
      if (candSet.has(t)) overlap++;
    }
    const minLen = Math.min(tokensTarget.length, tokensCand.length);
    const maxLen = Math.max(tokensTarget.length, tokensCand.length);
    if (overlap === 0) continue;

    // Require high token similarity
    const ratio = overlap / Math.max(1, minLen);
    const jaccard = overlap / (tokensTarget.length + tokensCand.length - overlap);
    let score = ratio * 0.6 + jaccard * 0.4;

    if (normCand.includes(normTarget) || normTarget.includes(normCand)) {
      score += 0.25;
    }
    const distKm = haversineKm(hotel.lat, hotel.lng, nh.latitude, nh.longitude);
    if (distKm < 5) score += 0.15;
    else if (distKm > 150) score -= 0.2;

    if (score > bestScore && overlap >= Math.min(2, tokensTarget.length)) {
      bestScore = score;
      best = nh;
    }
  }

  return bestScore >= 0.68 ? best : null;
}

async function fetchNuiteeCountryCatalog(countryCode, apiKey) {
  const url = `https://api.liteapi.travel/v3.0/data/hotels?countryCode=${encodeURIComponent(countryCode)}&limit=5000`;
  const res = await fetch(url, {
    headers: { 'X-API-Key': apiKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) {
    console.warn(`[Nuitée] HTTP ${res.status} for country ${countryCode}`);
    return [];
  }
  const data = await res.json();
  return data.data || [];
}

async function main() {
  const env = loadEnv();
  const apiKey = env.NUITEE_API_KEY || env['nuitee.com_api_key'];
  if (!apiKey) {
    console.error('Error: nuitee.com_api_key not found in .env.local');
    process.exit(1);
  }

  const db = new DatabaseSync(path.join(process.cwd(), 'data', 'aeroroute.db'));
  const hotels = db
    .prepare(
      `SELECT id, name, country, country_code, city, lat, lng, stars,
              tophotels_score, tripadvisor_score, google_score, overall_score, total_reviews
       FROM hotels ORDER BY id ASC`,
    )
    .all();

  console.log(`[Enrich] Loaded ${hotels.length} hotels from aeroroute.db`);

  // Preload Nuitée catalogs by ISO country code
  const countryCodes = new Set();
  for (const h of hotels) {
    const cc = COUNTRY_NAME_TO_CODE[h.country] || (h.country_code && h.country_code !== 'XX' ? h.country_code : null);
    if (cc) countryCodes.add(cc);
  }

  const nuiteeCatalogs = new Map();
  for (const cc of countryCodes) {
    const list = await fetchNuiteeCountryCatalog(cc, apiKey);
    nuiteeCatalogs.set(cc, list);
    console.log(`[Nuitée] ${cc}: ${list.length} hotels fetched`);
  }

  const now = new Date().toISOString();
  let nuiteeMatched = 0;
  let nuiteeRated = 0;
  let filledFromLocalReviews = 0;
  let googleOk = 0;
  let taOk = 0;
  let overallUpdated = 0;

  const hasGoogleKey = Boolean(env.GOOGLE_PLACES_API_KEY);
  const hasTaKey = Boolean(env.TRIPADVISOR_API_KEY);
  if (!hasGoogleKey) console.log('[Google] GOOGLE_PLACES_API_KEY not set — skipping live Google API calls');
  if (!hasTaKey) console.log('[TripAdvisor] TRIPADVISOR_API_KEY not set — skipping live TripAdvisor API calls');

  const upsertSync = db.prepare(`
    INSERT INTO hotel_source_sync (hotel_id, source, hotel_external_id, last_synced_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(hotel_id, source) DO UPDATE SET
      hotel_external_id = excluded.hotel_external_id,
      last_synced_at = excluded.last_synced_at
  `);

  const insertHist = db.prepare(`
    INSERT INTO hotel_ratings_history (hotel_id, source, score, reviews_count, source_url, status, error_message, checked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const revAggStmt = db.prepare(`
    SELECT source, AVG(rating) as avg_rating, COUNT(*) as cnt
    FROM hotel_reviews
    WHERE hotel_id = ?
    GROUP BY source
  `);

  const updateHotelStmt = db.prepare(`
    UPDATE hotels SET
      tophotels_score = ?,
      tripadvisor_score = ?,
      google_score = ?,
      overall_score = ?,
      total_reviews = ?,
      updated_at = ?
    WHERE id = ?
  `);

  for (const h of hotels) {
    let thScore = h.tophotels_score;
    let taScore = h.tripadvisor_score;
    let gScore = h.google_score;

    // 1. Backfill missing source scores from local hotel_reviews if present
    const revRows = revAggStmt.all(h.id);
    const revCountBySource = {};
    for (const rr of revRows) {
      revCountBySource[rr.source] = Number(rr.cnt || 0);
      const avg10 = Math.round(Number(rr.avg_rating) * 10) / 10;
      if (rr.source === 'tophotels' && thScore == null && avg10 > 0) {
        thScore = avg10;
        filledFromLocalReviews++;
      } else if (rr.source === 'tripadvisor' && taScore == null && avg10 > 0) {
        taScore = avg10;
        filledFromLocalReviews++;
      } else if (rr.source === 'google' && gScore == null && avg10 > 0) {
        gScore = avg10;
        filledFromLocalReviews++;
      }
    }

    // 2. Live Google / TripAdvisor if keys are configured
    let gReviews = revCountBySource.google || (gScore != null ? 50 : 0);
    let taReviews = revCountBySource.tripadvisor || (taScore != null ? 50 : 0);
    const thReviews = revCountBySource.tophotels || (thScore != null ? 30 : 0);

    if (hasGoogleKey) {
      const gRes = await fetchGoogleRating(h, env);
      if (gRes.status === 'ok' && gRes.score != null) {
        gScore = Math.round(gRes.score * 2 * 10) / 10;
        gReviews = gRes.reviews_count;
        googleOk++;
      }
      insertHist.run(h.id, 'google', gRes.score, gRes.reviews_count, gRes.source_url, gRes.status, gRes.error, now);
    }

    if (hasTaKey) {
      const tRes = await fetchTripAdvisorRating(h, env);
      if (tRes.status === 'ok' && tRes.score != null) {
        taScore = Math.round(tRes.score * 2 * 10) / 10;
        taReviews = tRes.reviews_count;
        taOk++;
      }
      insertHist.run(h.id, 'tripadvisor', tRes.score, tRes.reviews_count, tRes.source_url, tRes.status, tRes.error, now);
    }

    // 3. Match against Nuitée catalog
    const cc = COUNTRY_NAME_TO_CODE[h.country] || (h.country_code && h.country_code !== 'XX' ? h.country_code : null);
    const catalog = cc ? nuiteeCatalogs.get(cc) : null;
    const nh = findBestNuiteeMatch(h, catalog);
    let nuiteeScore = null;
    let nuiteeReviews = 0;

    if (nh) {
      nuiteeMatched++;
      upsertSync.run(h.id, 'nuitee', String(nh.id), now);
      if (typeof nh.rating === 'number' && nh.rating > 0) {
        nuiteeScore = nh.rating;
        nuiteeReviews = Number(nh.reviewCount || 0);
        nuiteeRated++;
        insertHist.run(
          h.id,
          'nuitee',
          nuiteeScore,
          nuiteeReviews,
          `https://api.liteapi.travel/v3.0/data/hotel?hotelId=${nh.id}`,
          'ok',
          null,
          now,
        );
      }
    }

    // 4. Compute weighted 10-point score across all available sources
    const ratingInputs = [];
    if (thScore != null) ratingInputs.push({ score: thScore, reviews_count: thReviews });
    if (taScore != null) ratingInputs.push({ score: taScore, reviews_count: taReviews });
    if (gScore != null) ratingInputs.push({ score: gScore, reviews_count: gReviews });
    if (nuiteeScore != null) ratingInputs.push({ score: nuiteeScore, reviews_count: nuiteeReviews });

    const { final_score_10, total_reviews } = computeWeightedScore10(ratingInputs);
    const nextOverall = final_score_10 ?? h.overall_score;
    const nextTotalReviews = Math.max(Number(h.total_reviews || 0), total_reviews);

    if (
      thScore !== h.tophotels_score ||
      taScore !== h.tripadvisor_score ||
      gScore !== h.google_score ||
      nextOverall !== h.overall_score ||
      nextTotalReviews !== h.total_reviews
    ) {
      updateHotelStmt.run(thScore, taScore, gScore, nextOverall, nextTotalReviews, now, h.id);
      overallUpdated++;
    }
  }

  console.log('\n[Enrich Summary]');
  console.log({
    totalHotels: hotels.length,
    nuiteeMatched,
    nuiteeRated,
    filledFromLocalReviews,
    googleOk,
    taOk,
    overallUpdated,
  });
}

main().catch((err) => {
  console.error('[Enrich Fatal]', err);
  process.exit(1);
});

