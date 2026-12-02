import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { computeWeightedScore10 } from './adapters/ratings.mjs';

const execFileAsync = promisify(execFile);
const PYTHON_GM_SCRIPT = path.join(process.cwd(), 'scripts', 'parse_google_maps_url.py');
const DB_PATH = path.join(process.cwd(), 'data', 'aeroroute.db');
const PARSING_PLAN_PATH = path.join(process.cwd(), 'docs', 'PARSING_PLAN.md');

const UA_DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const UA_MOBILE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

const STOP_WORDS = new Set([
  'hotel', 'resort', 'spa', 'beach', 'club', 'suites', 'suite', 'palace',
  'grand', 'royal', 'aqua', 'park', 'adults', 'only', 'by', 'the', 'and',
  'at', 'in', 'of', 'boutique', 'select', 'deluxe', 'holidays', 'sharm',
  'el', 'sheikh', 'hurghada', 'makadi', 'bay', 'alanya', 'antalya', 'kemer',
]);

function decodeHtmlEntities(str) {
  if (!str) return '';
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(dec))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function cleanHotelName(rawName) {
  let name = decodeHtmlEntities(rawName);
  name = name
    .replace(/_[A-Z]{2,4}\b/g, '')
    .replace(/\(Adults Only[^)]*\)/gi, '')
    .replace(/\(Ex\.[^)]*\)/gi, '')
    .replace(/-(?:Grand )?Select-/gi, '')
    .replace(/\b\d+\s*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return name;
}

function normalizeForFuzzy(str) {
  return decodeHtmlEntities(str)
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[^a-zа-я0-9\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(str) {
  return normalizeForFuzzy(str)
    .split(' ')
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

// -------------------------------------------------------------
// 1. TOPHOTELS PARSER
// -------------------------------------------------------------
function parseTopHotelsSearchSections(itemsHTML) {
  if (!itemsHTML) return [];
  const sections = itemsHTML.split(/<section class="search">/i).slice(1);
  const out = [];
  for (const sec of sections) {
    const idMatch = sec.match(/href="\/hotel\/(al\d+)"/i);
    if (!idMatch) continue;
    const extId = idMatch[1];

    const nameMatch =
      sec.match(/<span class="search__cut-hotel">([\s\S]*?)<\/span>\s*<span>/i) ||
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

function matchTopHotelsCandidate(hotel, candidates) {
  const cleanTarget = cleanHotelName(hotel.name);
  const targetTokens = tokenize(cleanTarget);
  const normTarget = normalizeForFuzzy(cleanTarget);
  const normCountry = normalizeForFuzzy(hotel.country);

  let best = null;
  let bestScore = 0;

  for (const c of candidates) {
    const candCountry = normalizeForFuzzy(c.country);
    if (normCountry && candCountry && normCountry !== candCountry) {
      continue;
    }

    const normCand = normalizeForFuzzy(c.title);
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

  return best && best.confidence >= 0.70 ? best : null;
}

async function fetchTopHotelsDetails(extId) {
  const url = `https://tophotels.ru/hotel/${extId}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA_DESKTOP, 'Accept-Language': 'ru-RU,ru;q=0.9' },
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

async function searchAndFetchTopHotels(hotel) {
  try {
    const cleanName = cleanHotelName(hotel.name);
    const searchUrl = `https://tophotels.ru/al/search?ajx=1&page=1&text=${encodeURIComponent(cleanName)}`;
    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent': UA_DESKTOP,
        'X-Requested-With': 'XMLHttpRequest',
        Referer: 'https://tophotels.ru/catalog/hotels',
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const candidates = parseTopHotelsSearchSections(data.itemsHTML || '');
    const matched = matchTopHotelsCandidate(hotel, candidates);
    if (!matched) return null;

    let score5 = matched.score5;
    let reviewsCount = 0;
    const details = await fetchTopHotelsDetails(matched.extId);
    if (details.score5 != null) score5 = details.score5;
    if (details.reviewsCount) reviewsCount = details.reviewsCount;

    if (score5 != null && score5 > 0) {
      return {
        source: 'tophotels',
        extId: matched.extId,
        url: details.url,
        score5,
        reviewsCount,
      };
    }
    return null;
  } catch {
    return null;
  }
}

// -------------------------------------------------------------
// 2. TRIPADVISOR PARSER
// -------------------------------------------------------------
async function parseTripAdvisorByUrl(url) {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': MOBILE_UA_SAFARI,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    const text = await res.text();
    const mRating = text.match(/"ratingValue":\s*"?([0-9.]+)"?/) || text.match(/([1-5]\.[0-9])\s*of\s*5/);
    const mReviews = text.match(/"reviewCount":\s*"?([0-9]+)"?/) || text.match(/([\d,]+)\s*reviews/i);
    const score5 = mRating && Number.isFinite(parseFloat(mRating[1])) ? parseFloat(mRating[1]) : null;
    const reviewsCount = mReviews ? parseInt(mReviews[1].replace(/,/g, ''), 10) || 0 : 0;

    if (score5 != null && score5 >= 1 && score5 <= 5) {
      return { source: 'tripadvisor', url, score5, reviewsCount };
    }
    return null;
  } catch {
    return null;
  }
}

// -------------------------------------------------------------
// 3. GOOGLE MAPS PARSER
// -------------------------------------------------------------
async function fetchGoogleRatingViaSearch(hotelName, city, country) {
  const cleanName = cleanHotelName(hotelName);
  const query = `${cleanName} ${city || ''} ${country || ''}`.replace(/\s+/g, ' ').trim();
  const searchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

  try {
    const { stdout } = await execFileAsync(
      'python',
      [PYTHON_GM_SCRIPT, searchUrl],
      { timeout: 26_000 }
    );
    const data = JSON.parse(stdout.trim());
    return {
      source: 'google',
      score5: data.score5 && Number.isFinite(data.score5) && data.score5 >= 1 && data.score5 <= 5 ? data.score5 : null,
      reviewsCount: Number(data.reviewsCount) || 0,
      url: searchUrl,
      isClosed: Boolean(data.isClosed),
      closureStatus: data.closureStatus || null,
      title: data.title || '',
    };
  } catch {
    return null;
  }
}

// -------------------------------------------------------------
// MAIN CONTROLLER
// -------------------------------------------------------------
async function main() {
  const args = process.argv.slice(2);
  let limit = 20;
  let targetSource = 'all'; // 'all' | 'google' | 'tophotels' | 'tripadvisor'
  let targetCountry = '';
  let unratedOnly = true;
  let forceAll = false;
  let delayMs = 350;

  for (const arg of args) {
    if (/^\d+$/.test(arg)) {
      limit = parseInt(arg, 10);
    } else if (arg.startsWith('--source=')) {
      targetSource = arg.split('=')[1].toLowerCase();
    } else if (arg.startsWith('--limit=')) {
      limit = parseInt(arg.split('=')[1], 10);
    } else if (arg.startsWith('--country=')) {
      targetCountry = arg.split('=')[1];
    } else if (arg.startsWith('--delay=')) {
      delayMs = parseInt(arg.split('=')[1], 10);
    } else if (arg === '--all' || arg === '--force') {
      unratedOnly = false;
      forceAll = true;
    }
  }

  console.log('='.repeat(70));
  console.log('🚀 AERO // ROUTE — КОМБИНИРОВАННЫЙ СБОР РЕЙТИНГОВ О get');
  console.log('='.repeat(70));
  console.log(`Параметры запуска:`);
  console.log(`  Лимит отелей:   ${limit}`);
  console.log(`  Площадки:       ${targetSource.toUpperCase()}`);
  console.log(`  Фильтр страны:  ${targetCountry || 'Все'}`);
  console.log(`  Только без оценок: ${unratedOnly ? 'ДА (needs_rescore = 1)' : 'НЕТ'}`);
  console.log(`  Пауза между отелями: ${delayMs}мс\n`);

  const db = new DatabaseSync(DB_PATH);

  // Build query
  const where = [];
  const params = [];

  if (targetCountry) {
    where.push('h.country = ?');
    params.push(targetCountry);
  }

  if (!forceAll) {
    where.push('(h.is_closed IS NULL OR h.is_closed = 0)');
  }

  if (unratedOnly) {
    where.push('(h.needs_rescore = 1 OR (h.google_score IS NULL AND h.tripadvisor_score IS NULL AND h.tophotels_score IS NULL))');
  } else if (targetSource === 'google') {
    where.push('h.google_score IS NULL');
  } else if (targetSource === 'tophotels') {
    where.push('h.tophotels_score IS NULL');
  } else if (targetSource === 'tripadvisor') {
    where.push('h.tripadvisor_score IS NULL');
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const sql = `
    SELECT h.id, h.name, h.country, h.city, h.stars, h.needs_rescore,
           h.overall_score, h.tophotels_score, h.tripadvisor_score, h.google_score, h.total_reviews,
           (SELECT source_url FROM hotel_source_sync s WHERE s.hotel_id = h.id AND s.source = 'tripadvisor' LIMIT 1) as ta_sync_url,
           (SELECT hotel_external_id FROM hotel_source_sync s WHERE s.hotel_id = h.id AND s.source = 'tripadvisor' LIMIT 1) as ta_sync_ext,
           (SELECT hotel_external_id FROM hotel_source_sync s WHERE s.hotel_id = h.id AND s.source = 'tophotels' LIMIT 1) as th_sync_ext
    FROM hotels h
    ${whereClause}
    ORDER BY h.stars DESC, h.overall_score DESC, h.id ASC
    LIMIT ?
  `;

  const hotels = db.prepare(sql).all(...params, limit);
  console.log(`📋 Отобрано для обработки: ${hotels.length} отелей\n`);

  if (hotels.length === 0) {
    console.log('✨ Нет отелей, требующих сбора рейтингов по заданным критериям.');
    return;
  }

  const now = new Date().toISOString();
  let totalProcessed = 0;
  let newlyRated = 0;
  let thSuccess = 0;
  let taSuccess = 0;
  let gmSuccess = 0;

  // DB Prepared statements
  const insertHist = db.prepare(`
    INSERT INTO hotel_ratings_history (hotel_id, source, score, reviews_count, source_url, status, error_message, checked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const upsertSync = db.prepare(`
    INSERT INTO hotel_source_sync (hotel_id, source, hotel_external_id, source_url, last_synced_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(hotel_id, source) DO UPDATE SET
      hotel_external_id = COALESCE(excluded.hotel_external_id, hotel_source_sync.hotel_external_id),
      source_url = COALESCE(excluded.source_url, hotel_source_sync.source_url),
      last_synced_at = excluded.last_synced_at
  `);

  const updateHotel = db.prepare(`
    UPDATE hotels SET
      tophotels_score = ?,
      tripadvisor_score = ?,
      google_score = ?,
      overall_score = ?,
      total_reviews = ?,
      needs_rescore = ?,
      is_closed = ?,
      closed_reason = ?,
      updated_at = ?
    WHERE id = ?
  `);

  let closedDetected = 0;

  for (let idx = 0; idx < hotels.length; idx++) {
    const h = hotels[idx];
    totalProcessed++;
    const cleanName = cleanHotelName(h.name);
    console.log(`[${idx + 1}/${hotels.length}] #${h.id} ${cleanName} (${h.country}, ${h.city}, ${h.stars}★)`);

    let currentTh = h.tophotels_score;
    let currentTa = h.tripadvisor_score;
    let currentGm = h.google_score;
    let totalRev = h.total_reviews || 0;
    let isClosedHotel = Boolean(h.is_closed);
    let closureReason = h.closed_reason || null;

    const sourcesFound = [];

    // --- STEP 1: TopHotels ---
    if ((targetSource === 'all' || targetSource === 'tophotels') && currentTh == null) {
      process.stdout.write('   ├── [TopHotels] Поиск... ');
      const thRes = await searchAndFetchTopHotels(h);
      if (thRes && thRes.score5 != null) {
        currentTh = Math.round(thRes.score5 * 2 * 10) / 10;
        totalRev += thRes.reviewsCount;
        insertHist.run(h.id, 'tophotels', thRes.score5, thRes.reviewsCount, thRes.url, 'ok', null, now);
        upsertSync.run(h.id, 'tophotels', thRes.extId, thRes.url, now);
        sourcesFound.push(`TopHotels: ${thRes.score5}/5 (${thRes.reviewsCount} отз.)`);
        thSuccess++;
        console.log(`✅ ${thRes.score5}/5 (${thRes.reviewsCount} отз.)`);
      } else {
        console.log('⚪ не найден');
      }
      await new Promise((r) => setTimeout(r, 150));
    }

    // --- STEP 2: TripAdvisor ---
    if ((targetSource === 'all' || targetSource === 'tripadvisor') && currentTa == null) {
      process.stdout.write('   ├── [TripAdvisor] Проверка... ');
      const taUrl = h.ta_sync_url || (h.ta_sync_ext?.startsWith('http') ? h.ta_sync_ext : null);
      let taRes = null;
      if (taUrl) {
        taRes = await parseTripAdvisorByUrl(taUrl);
      }
      if (taRes && taRes.score5 != null) {
        currentTa = Math.round(taRes.score5 * 2 * 10) / 10;
        totalRev += taRes.reviewsCount;
        insertHist.run(h.id, 'tripadvisor', taRes.score5, taRes.reviewsCount, taRes.url, 'ok', null, now);
        upsertSync.run(h.id, 'tripadvisor', taRes.url, taRes.url, now);
        sourcesFound.push(`TripAdvisor: ${taRes.score5}/5 (${taRes.reviewsCount} отз.)`);
        taSuccess++;
        console.log(`✅ ${taRes.score5}/5 (${taRes.reviewsCount} отз.)`);
      } else {
        console.log('⚪ ссылка отсутствует или 404');
      }
      await new Promise((r) => setTimeout(r, 150));
    }

    // --- STEP 3: Google Maps ---
    if ((targetSource === 'all' || targetSource === 'google') && currentGm == null) {
      process.stdout.write('   ├── [Google Maps] Playwright поиск... ');
      const gmRes = await fetchGoogleRatingViaSearch(h.name, h.city, h.country);
      if (gmRes && gmRes.isClosed) {
        db.exec(`DELETE FROM hotel_ratings_history WHERE hotel_id = ${h.id};`);
        db.exec(`DELETE FROM hotel_source_sync WHERE hotel_id = ${h.id};`);
        db.exec(`DELETE FROM hotel_reviews WHERE hotel_id = ${h.id};`);
        db.exec(`DELETE FROM hotels WHERE id = ${h.id};`);
        closedDetected++;
        console.log(`🚫 ЗАКРЫТ НАВСЕГДА (${gmRes.closureStatus || 'permanently_closed'})`);
        console.log(`   └── 🗑️ УДАЛЁН ИЗ БАЗЫ: отель физически закрыт, запись полностью удалена.`);
        continue;
      } else if (gmRes && gmRes.score5 != null) {
        currentGm = Math.round(gmRes.score5 * 2 * 10) / 10;
        totalRev += gmRes.reviewsCount;
        insertHist.run(h.id, 'google', gmRes.score5, gmRes.reviewsCount, gmRes.url, 'ok', null, now);
        upsertSync.run(h.id, 'google', gmRes.url, gmRes.url, now);
        sourcesFound.push(`Google: ${gmRes.score5}/5 (${gmRes.reviewsCount} отз.)`);
        gmSuccess++;
        console.log(`✅ ${gmRes.score5}/5 (${gmRes.reviewsCount} отз.)`);
      } else {
        console.log('⚪ не найден');
      }
      await new Promise((r) => setTimeout(r, 200));
    }

    // --- STEP 4: Weight consolidation ---
    const weightedInputs = [];
    if (currentTh != null) weightedInputs.push({ score: currentTh, reviews_count: 50 });
    if (currentTa != null) weightedInputs.push({ score: currentTa, reviews_count: 50 });
    if (currentGm != null) weightedInputs.push({ score: currentGm, reviews_count: 50 });

    const hasAnyExternalRating = currentTh != null || currentTa != null || currentGm != null;
    const nextNeedsRescore = isClosedHotel ? 1 : (hasAnyExternalRating ? 0 : 1);

    let finalOverall = h.overall_score;
    let finalTotalReviews = totalRev;

    if (weightedInputs.length > 0) {
      const weighted = computeWeightedScore10(weightedInputs);
      if (weighted.final_score_10 != null) {
        finalOverall = weighted.final_score_10;
        finalTotalReviews = Math.max(totalRev, weighted.total_reviews);
      }
    }

    // Update hotel row
    updateHotel.run(
      currentTh,
      currentTa,
      currentGm,
      finalOverall,
      finalTotalReviews,
      nextNeedsRescore,
      isClosedHotel ? 1 : 0,
      closureReason,
      now,
      h.id,
    );

    if (isClosedHotel) {
      console.log(`   └── 🚫 СНЯТ С ПРОДАЖ: Отель закрыт навсегда! (is_closed = 1)`);
    } else if (hasAnyExternalRating && (h.needs_rescore === 1 || (!h.tophotels_score && !h.tripadvisor_score && !h.google_score))) {
      newlyRated++;
      console.log(`   └── 🌟 ИТОГО: Overall = ${finalOverall}/10 · Отзывов = ${finalTotalReviews} · Статус: [✓ Проверен]`);
    } else {
      console.log(`   └── 📊 ИТОГО: Overall = ${finalOverall}/10 · Отзывов = ${finalTotalReviews} · NeedsRescore = ${nextNeedsRescore}`);
    }

    console.log('');
    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }

  // --- Summary Statistics ---
  const stats = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN needs_rescore = 1 OR (google_score IS NULL AND tripadvisor_score IS NULL AND tophotels_score IS NULL) THEN 1 ELSE 0 END) as unrated,
      SUM(CASE WHEN google_score IS NOT NULL OR tripadvisor_score IS NOT NULL OR tophotels_score IS NOT NULL THEN 1 ELSE 0 END) as rated,
      SUM(CASE WHEN google_score IS NOT NULL THEN 1 ELSE 0 END) as google_count,
      SUM(CASE WHEN tophotels_score IS NOT NULL THEN 1 ELSE 0 END) as tophotels_count,
      SUM(CASE WHEN tripadvisor_score IS NOT NULL THEN 1 ELSE 0 END) as tripadvisor_count
    FROM hotels
  `).get();

  const pct = Math.round((stats.rated / stats.total) * 100);

  console.log('='.repeat(70));
  console.log('🏁 РЕЗУЛЬТАТЫ СИНХРОНИЗАЦИИ');
  console.log('='.repeat(70));
  console.log(`Обработано отелей в текущей сессии: ${totalProcessed}`);
  console.log(`Успешно подтянуто Google Maps:     +${gmSuccess}`);
  console.log(`Успешно подтянуто TopHotels:       +${thSuccess}`);
  console.log(`Успешно подтянуто TripAdvisor:     +${taSuccess}`);
  console.log(`Полностью выведено из аудита:       +${newlyRated} отелей`);
  console.log('-'.repeat(70));
  console.log(`ИТОГОВАЯ СВОДКА БАЗЫ (${stats.total} отелей):`);
  console.log(`  ✓ Проверено (с рейтингами):  ${stats.rated} (${pct}%)`);
  console.log(`  ⚠️ На перепроверку:           ${stats.unrated} (${100 - pct}%)`);
  console.log(`  - С оценкой Google:          ${stats.google_count}`);
  console.log(`  - С оценкой TopHotels:       ${stats.tophotels_count}`);
  console.log(`  - С оценкой TripAdvisor:     ${stats.tripadvisor_count}`);
  console.log('='.repeat(70));

  // Update docs/PARSING_PLAN.md
  try {
    if (fs.existsSync(PARSING_PLAN_PATH)) {
      let planText = fs.readFileSync(PARSING_PLAN_PATH, 'utf8');
      const ratingsSection = `### Текущее покрытие внешними рейтингами:
- **Всего отелей в базе:** ${stats.total}
- **С подтверждёнными внешними оценками:** ${stats.rated} (${pct}%)
- **Google Maps:** ${stats.google_count}
- **TopHotels:** ${stats.tophotels_count}
- **TripAdvisor:** ${stats.tripadvisor_count}
- **На перепроверку (без оценок):** ${stats.unrated} (${100 - pct}%)
- **Дата последнего обновления:** ${new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Chisinau' })} (Кишинёв)
`;
      if (planText.includes('### Текущее покрытие внешними рейтингами:')) {
        planText = planText.replace(
          /### Текущее покрытие внешними рейтингами:[\s\S]*?(?=\n---|\n##|$)/,
          ratingsSection,
        );
      } else {
        planText = planText.replace(
          /(## 1\. Текущий статус базы[^\n]*\n)/,
          `$1\n${ratingsSection}\n`,
        );
      }
      fs.writeFileSync(PARSING_PLAN_PATH, planText, 'utf8');
      console.log('📝 docs/PARSING_PLAN.md успешно обновлён.');
    }
  } catch (err) {
    console.warn('Не удалось обновить PARSING_PLAN.md:', err.message);
  }
}

main().catch((err) => {
  console.error('Критическая ошибка запуска:', err);
  process.exit(1);
});
