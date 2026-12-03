import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { requireAdminApi } from '@/lib/admin/auth';
import { getAppDb } from '@/lib/db';
import { GOOGLE_MAPS_HOSTS, safeHttpsUrl, TRIPADVISOR_HOSTS } from '@/lib/safe-url';

const execFileAsync = promisify(execFile);
let googleParserBusy = false;

interface ExternalParseResult {
  score5: number | null;
  reviewsCount: number;
  parseFailed?: boolean;
  busy?: boolean;
  error?: string;
}

async function parseGoogleMapsUrl(url: string): Promise<ExternalParseResult> {
  if (googleParserBusy) {
    return {
      score5: null,
      reviewsCount: 0,
      busy: true,
      error: 'Парсер Google Maps занят другим запросом, попробуйте через минуту',
    };
  }
  googleParserBusy = true;
  const pythonBin = process.env.PYTHON_BIN?.trim() || 'python3';
  try {
    const scriptPath = path.join(process.cwd(), 'scripts', 'parse_google_maps_url.py');
    const { stdout } = await execFileAsync(pythonBin, [scriptPath, url], { timeout: 28_000 });
    const parsed = JSON.parse(stdout.trim()) as {
      score5?: number | null;
      reviewsCount?: number;
      error?: string;
    };
    if (parsed.error) {
      console.error('[admin/ratings] Google Maps parser error:', parsed.error);
      return { score5: null, reviewsCount: 0, parseFailed: true, error: parsed.error };
    }
    return {
      score5: typeof parsed.score5 === 'number' && parsed.score5 > 0 && parsed.score5 <= 5 ? parsed.score5 : null,
      reviewsCount: Number(parsed.reviewsCount || 0),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[admin/ratings] Google Maps execFile failed:', msg);
    return { score5: null, reviewsCount: 0, parseFailed: true, error: msg };
  } finally {
    googleParserBusy = false;
  }
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function computeWeighted10(items: Array<{ score10: number; reviews: number }>) {
  const valid = items.filter((i) => Number.isFinite(i.score10) && i.score10 > 0);
  if (valid.length === 0) return { overall: null, totalReviews: 0 };

  let totalReviews = 0;
  let weightedSum = 0;
  let weightSum = 0;

  for (const item of valid) {
    const n = Math.max(0, Number(item.reviews || 0));
    totalReviews += n;
    if (n > 0) {
      const w = Math.log10(n + 1);
      weightedSum += item.score10 * w;
      weightSum += w;
    }
  }

  if (weightSum > 0) {
    return {
      overall: Math.round((weightedSum / weightSum) * 100) / 100,
      totalReviews,
    };
  }
  const avg = valid.reduce((acc, i) => acc + i.score10, 0) / valid.length;
  return { overall: Math.round(avg * 100) / 100, totalReviews };
}

function extractTopHotelsId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/tophotels\.ru\/hotel\/([a-z0-9_-]+)/i);
  if (urlMatch) return urlMatch[1];
  if (/^al\d+$/i.test(trimmed)) return trimmed;
  return null;
}

async function fetchTopHotelsRatingById(extId: string) {
  const url = `https://tophotels.ru/hotel/${extId}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'ru-RU,ru;q=0.9' },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    throw new Error(`TopHotels returned HTTP ${res.status}`);
  }
  const html = await res.text();
  const ratingMatch = html.match(
    /<b[^>]*>\s*<span>\s*([0-9]+(?:[.,][0-9]+)?)\s*<\/span>[\s\S]{0,120}?<div>\s*Общий рейтинг\s*<\/div>/i,
  );
  const score5 = ratingMatch ? parseFloat(ratingMatch[1].replace(',', '.')) : null;
  const countMatch = html.match(
    /<b[^>]*class="bold"[^>]*>\s*([\d\s]+)\s*<\/b>\s*<span>\s*всего оценок и отзывов/i,
  );
  const reviewsCount = countMatch ? parseInt(countMatch[1].replace(/\s+/g, ''), 10) : 0;

  if (!score5 || !Number.isFinite(score5) || score5 <= 0 || score5 > 5) {
    return {
      url,
      score5: null,
      score10: null,
      reviewsCount: Number.isFinite(reviewsCount) ? reviewsCount : 0,
    };
  }
  return {
    url,
    score5,
    score10: Math.round(score5 * 2 * 10) / 10,
    reviewsCount: Number.isFinite(reviewsCount) ? reviewsCount : 0,
  };
}

async function parseTripAdvisorUrl(url: string): Promise<ExternalParseResult> {
  try {
    let currentUrl = url;
    let res: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      res = await fetch(currentUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(12_000),
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          return { score5: null, reviewsCount: 0, parseFailed: true, error: `Redirect ${res.status} without location` };
        }
        const resolved = safeHttpsUrl(new URL(location, currentUrl).toString(), TRIPADVISOR_HOSTS);
        if (!resolved) {
          console.error('[admin/ratings] Blocked TripAdvisor redirect target:', location);
          return { score5: null, reviewsCount: 0, parseFailed: true, error: 'Redirect target host is not allowed' };
        }
        currentUrl = resolved;
        continue;
      }
      break;
    }

    if (!res || !res.ok) {
      const errMsg = `TripAdvisor HTTP ${res?.status ?? 'unknown'}`;
      console.error('[admin/ratings]', errMsg);
      return { score5: null, reviewsCount: 0, parseFailed: true, error: errMsg };
    }

    const text = await res.text();
    const mRating = text.match(/"ratingValue":\s*"?([0-9.]+)"?/) || text.match(/([1-5]\.[0-9])\s*of\s*5/);
    const mReviews = text.match(/"reviewCount":\s*"?([0-9]+)"?/) || text.match(/([\d,]+)\s*reviews/i);
    const score5 = mRating && Number.isFinite(parseFloat(mRating[1])) ? parseFloat(mRating[1]) : null;
    const reviewsCount = mReviews ? parseInt(mReviews[1].replace(/,/g, ''), 10) || 0 : 0;
    return { score5, reviewsCount };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[admin/ratings] TripAdvisor fetch failed:', msg);
    return { score5: null, reviewsCount: 0, parseFailed: true, error: msg };
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const db = await getAppDb();
  const { searchParams } = new URL(req.url);
  const country = searchParams.get('country')?.trim() || '';
  const q = searchParams.get('q')?.trim() || '';
  const filterStatus = searchParams.get('status')?.trim() || '';
  const onlyMissing = searchParams.get('onlyMissing') !== 'false';
  const limit = Math.min(Math.max(Number(searchParams.get('limit') || 30), 1), 100);
  const offset = Math.max(Number(searchParams.get('offset') || 0), 0);

  const where: string[] = [];
  const params: (string | number)[] = [];

  if (country) {
    where.push('h.country = ?');
    params.push(country);
  }
  if (q) {
    where.push('(LOWER(h.name) LIKE LOWER(?) OR LOWER(h.city) LIKE LOWER(?))');
    params.push(`%${q.toLowerCase()}%`, `%${q.toLowerCase()}%`);
  }
  if (filterStatus === 'unrated') {
    where.push('(h.is_closed IS NULL OR h.is_closed = 0) AND (h.needs_rescore = 1 OR (h.google_score IS NULL AND h.tripadvisor_score IS NULL AND h.tophotels_score IS NULL))');
  } else if (filterStatus === 'verified') {
    where.push('(h.is_closed IS NULL OR h.is_closed = 0) AND ((h.google_score IS NOT NULL OR h.tripadvisor_score IS NOT NULL OR h.tophotels_score IS NOT NULL) AND h.needs_rescore = 0)');
  } else if (filterStatus === 'missing_any') {
    where.push('(h.is_closed IS NULL OR h.is_closed = 0) AND (h.google_score IS NULL OR h.tripadvisor_score IS NULL OR h.tophotels_score IS NULL)');
  } else if (filterStatus === 'draft') {
    where.push("h.status = 'draft'");
  } else if (filterStatus === 'all') {
    // no additional filter — allows viewing and restoring closed hotels too
  } else if (onlyMissing) {
    where.push('(h.is_closed IS NULL OR h.is_closed = 0) AND (h.google_score IS NULL OR h.tripadvisor_score IS NULL OR h.tophotels_score IS NULL)');
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = await db.get<{ c: number }>(`SELECT COUNT(*) as c FROM hotels h ${whereSql}`, params);

  const rows = await db.query(
    `SELECT h.id, h.name, h.country, h.city, h.stars, h.needs_rescore, h.is_closed, h.closed_reason,
            h.status, h.data_quality,
            h.overall_score, h.tophotels_score, h.tripadvisor_score, h.google_score, h.total_reviews,
            (SELECT hotel_external_id FROM hotel_source_sync s WHERE s.hotel_id = h.id AND s.source = 'tophotels' LIMIT 1) as tophotels_id,
            (SELECT COALESCE(source_url, CASE WHEN hotel_external_id LIKE 'al%' THEN 'https://tophotels.ru/hotel/' || hotel_external_id ELSE NULL END) FROM hotel_source_sync s WHERE s.hotel_id = h.id AND s.source = 'tophotels' LIMIT 1) as tophotels_url,
            (SELECT COALESCE(source_url, CASE WHEN hotel_external_id LIKE 'http%' THEN hotel_external_id ELSE NULL END) FROM hotel_source_sync s WHERE s.hotel_id = h.id AND s.source = 'tripadvisor' LIMIT 1) as tripadvisor_url,
            (SELECT COALESCE(source_url, CASE WHEN hotel_external_id LIKE 'http%' THEN hotel_external_id ELSE NULL END) FROM hotel_source_sync s WHERE s.hotel_id = h.id AND s.source = 'google' LIMIT 1) as google_url,
            (SELECT reviews_count FROM hotel_ratings_history hr WHERE hr.hotel_id = h.id AND hr.source = 'tophotels' AND hr.status = 'ok' ORDER BY hr.id DESC LIMIT 1) as tophotels_reviews,
            (SELECT reviews_count FROM hotel_ratings_history hr WHERE hr.hotel_id = h.id AND hr.source = 'tripadvisor' AND hr.status = 'ok' ORDER BY hr.id DESC LIMIT 1) as tripadvisor_reviews,
            (SELECT reviews_count FROM hotel_ratings_history hr WHERE hr.hotel_id = h.id AND hr.source = 'google' AND hr.status = 'ok' ORDER BY hr.id DESC LIMIT 1) as google_reviews
     FROM hotels h
     ${whereSql}
     ORDER BY h.stars DESC, h.overall_score DESC, h.id ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  const countries = await db.query<{ country: string }>('SELECT DISTINCT country FROM hotels ORDER BY country ASC');

  const stats = await db.get<{ total: number; unrated: number; verified: number; drafts: number }>(
    `SELECT 
       COUNT(*) as total,
       SUM(CASE WHEN needs_rescore = 1 OR (google_score IS NULL AND tripadvisor_score IS NULL AND tophotels_score IS NULL) THEN 1 ELSE 0 END) as unrated,
       SUM(CASE WHEN (google_score IS NOT NULL OR tripadvisor_score IS NOT NULL OR tophotels_score IS NOT NULL) AND needs_rescore = 0 THEN 1 ELSE 0 END) as verified,
       SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) as drafts
     FROM hotels
     WHERE (is_closed IS NULL OR is_closed = 0)`,
  );

  return NextResponse.json({
    total: totalRow?.c ?? 0,
    hotels: rows,
    countries: countries.map((c) => c.country),
    stats: stats ?? { total: 0, unrated: 0, verified: 0, drafts: 0 },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      hotelId?: number;
      action?: string;
      needs_rescore?: boolean | number;
      tophotelsUrlOrId?: string;
      tripadvisorScore?: number | string | null;
      tripadvisorReviews?: number | string | null;
      tripadvisorUrl?: string;
      googleScore?: number | string | null;
      googleReviews?: number | string | null;
      googleUrl?: string;
    };

    const hotelId = Number(body.hotelId);
    if (!Number.isInteger(hotelId) || hotelId <= 0) {
      return NextResponse.json({ error: 'Invalid hotelId' }, { status: 400 });
    }

    const db = await getAppDb();
    const now = new Date().toISOString();

    if (body.action === 'toggle_rescore') {
      const current = await db.get<{ needs_rescore: number }>('SELECT needs_rescore FROM hotels WHERE id = ?', [hotelId]);
      if (!current) return NextResponse.json({ error: 'Hotel not found' }, { status: 404 });
      const nextVal = current.needs_rescore === 1 ? 0 : 1;
      await db.run('UPDATE hotels SET needs_rescore = ?, updated_at = ? WHERE id = ?', [nextVal, now, hotelId]);
      return NextResponse.json({ ok: true, hotelId, needs_rescore: nextVal });
    }

    if (body.action === 'set_rescore') {
      const nextVal = body.needs_rescore ? 1 : 0;
      await db.run('UPDATE hotels SET needs_rescore = ?, updated_at = ? WHERE id = ?', [nextVal, now, hotelId]);
      return NextResponse.json({ ok: true, hotelId, needs_rescore: nextVal });
    }

    if (body.action === 'toggle_closed') {
      const current = await db.get<{ is_closed: number }>('SELECT is_closed FROM hotels WHERE id = ?', [hotelId]);
      if (!current) return NextResponse.json({ error: 'Hotel not found' }, { status: 404 });
      const nextVal = current.is_closed === 1 ? 0 : 1;
      const nextReason = nextVal === 1 ? 'permanently_closed' : null;
      await db.run('UPDATE hotels SET is_closed = ?, closed_reason = ?, updated_at = ? WHERE id = ?', [
        nextVal,
        nextReason,
        now,
        hotelId,
      ]);
      return NextResponse.json({ ok: true, hotelId, is_closed: nextVal, closed_reason: nextReason });
    }

    if (body.action === 'toggle_status') {
      const current = await db.get<{ status?: string | null }>('SELECT status FROM hotels WHERE id = ?', [hotelId]);
      if (!current) return NextResponse.json({ error: 'Hotel not found' }, { status: 404 });
      const nextStatus = current.status === 'draft' ? 'published' : 'draft';
      await db.run('UPDATE hotels SET status = ?, updated_at = ? WHERE id = ?', [nextStatus, now, hotelId]);
      return NextResponse.json({ ok: true, hotelId, status: nextStatus });
    }

    const hotel = await db.get<{
      id: number;
      tophotels_score: number | null;
      tripadvisor_score: number | null;
      google_score: number | null;
      overall_score: number;
      total_reviews: number;
      needs_rescore: number;
    }>('SELECT id, tophotels_score, tripadvisor_score, google_score, overall_score, total_reviews, needs_rescore FROM hotels WHERE id = ?', [
      hotelId,
    ]);

    if (!hotel) {
      return NextResponse.json({ error: 'Hotel not found' }, { status: 404 });
    }

    const rawTaUrl = body.tripadvisorUrl?.trim() || null;
    let taUrl: string | null = null;
    if (rawTaUrl) {
      taUrl = safeHttpsUrl(rawTaUrl, TRIPADVISOR_HOSTS);
      if (!taUrl) {
        return NextResponse.json(
          { error: 'Недопустимый URL TripAdvisor: требуется https:// и официальный домен tripadvisor.*' },
          { status: 400 },
        );
      }
    }

    const rawGUrl = body.googleUrl?.trim() || null;
    let gUrl: string | null = null;
    if (rawGUrl) {
      gUrl = safeHttpsUrl(rawGUrl, GOOGLE_MAPS_HOSTS);
      if (!gUrl) {
        return NextResponse.json(
          { error: 'Недопустимый URL Google Maps: требуется https://www.google.com/maps/... или https://maps.app.goo.gl/...' },
          { status: 400 },
        );
      }
    }

    const parseErrors: Array<{ source: string; status: string; error: string }> = [];

    let thScore10 = hotel.tophotels_score;
    let thReviews = 0;
    let parsedTopHotels: { score5: number | null; score10: number | null; reviewsCount: number; extId: string; url: string } | null = null;

    const upsertSync = async (
      targetHotelId: number,
      source: string,
      extId: string,
      sourceUrl: string | null,
      syncedAt: string,
    ) => {
      await db.run(
        `INSERT INTO hotel_source_sync (hotel_id, source, hotel_external_id, source_url, last_synced_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(hotel_id, source) DO UPDATE SET
           hotel_external_id = excluded.hotel_external_id,
           source_url = COALESCE(excluded.source_url, hotel_source_sync.source_url),
           last_synced_at = excluded.last_synced_at`,
        [targetHotelId, source, extId, sourceUrl, syncedAt],
      );
    };
    const insertHist = async (
      targetHotelId: number,
      source: string,
      score: number | null,
      reviewsCount: number,
      sourceUrl: string | null,
      status: string,
      errorMessage: string | null,
      checkedAt: string,
    ) => {
      await db.run(
        `INSERT INTO hotel_ratings_history (hotel_id, source, score, reviews_count, source_url, status, error_message, checked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [targetHotelId, source, score, reviewsCount, sourceUrl, status, errorMessage, checkedAt],
      );
    };

    if (body.tophotelsUrlOrId?.trim()) {
      const extId = extractTopHotelsId(body.tophotelsUrlOrId);
      if (!extId) {
        return NextResponse.json(
          { error: 'Неверный формат TopHotels: вставьте ссылку tophotels.ru/hotel/al... или ID вида al171357' },
          { status: 400 },
        );
      }
      const parsed = await fetchTopHotelsRatingById(extId);
      if (parsed.score10 != null) {
        thScore10 = parsed.score10;
      }
      thReviews = parsed.reviewsCount;
      parsedTopHotels = { ...parsed, extId };
      await upsertSync(hotelId, 'tophotels', extId, parsed.url, now);
      await insertHist(
        hotelId,
        'tophotels',
        parsed.score5,
        parsed.reviewsCount,
        parsed.url,
        parsed.score5 != null ? 'ok' : 'no_rating',
        parsed.score5 != null ? null : 'Hotel page has no rating yet',
        now,
      );
    }

    if (taUrl) {
      await upsertSync(hotelId, 'tripadvisor', taUrl, taUrl, now);
    }

    let taScore10 = hotel.tripadvisor_score;
    let taReviews = 0;
    if (body.tripadvisorScore !== undefined && body.tripadvisorScore !== null && String(body.tripadvisorScore).trim() !== '') {
      const raw = parseFloat(String(body.tripadvisorScore).replace(',', '.'));
      if (!Number.isFinite(raw) || raw <= 0 || raw > 10) {
        return NextResponse.json({ error: 'Оценка TripAdvisor должна быть от 0.1 до 5 (или до 10)' }, { status: 400 });
      }
      taScore10 = raw <= 5 ? Math.round(raw * 2 * 10) / 10 : Math.round(raw * 10) / 10;
      taReviews = Math.max(0, parseInt(String(body.tripadvisorReviews || 0), 10) || 0);
      await insertHist(hotelId, 'tripadvisor', raw <= 5 ? raw : raw / 2, taReviews, taUrl, 'ok', null, now);
    } else if (taUrl) {
      const parsedTa = await parseTripAdvisorUrl(taUrl);
      if (parsedTa.score5 != null) {
        taScore10 = Math.round(parsedTa.score5 * 2 * 10) / 10;
        taReviews = parsedTa.reviewsCount;
        await insertHist(hotelId, 'tripadvisor', parsedTa.score5, taReviews, taUrl, 'ok', null, now);
      } else if (parsedTa.parseFailed) {
        const errMsg = parsedTa.error || 'Не удалось распознать рейтинг TripAdvisor';
        await insertHist(hotelId, 'tripadvisor', null, 0, taUrl, 'parse_failed', errMsg, now);
        parseErrors.push({ source: 'tripadvisor', status: 'parse_failed', error: errMsg });
      }
    }

    if (gUrl) {
      await upsertSync(hotelId, 'google', gUrl, gUrl, now);
    }

    let gScore10 = hotel.google_score;
    let gReviews = 0;
    if (body.googleScore !== undefined && body.googleScore !== null && String(body.googleScore).trim() !== '') {
      const raw = parseFloat(String(body.googleScore).replace(',', '.'));
      if (!Number.isFinite(raw) || raw <= 0 || raw > 10) {
        return NextResponse.json({ error: 'Оценка Google должна быть от 0.1 до 5 (или до 10)' }, { status: 400 });
      }
      gScore10 = raw <= 5 ? Math.round(raw * 2 * 10) / 10 : Math.round(raw * 10) / 10;
      gReviews = Math.max(0, parseInt(String(body.googleReviews || 0), 10) || 0);
      await insertHist(hotelId, 'google', raw <= 5 ? raw : raw / 2, gReviews, gUrl, 'ok', null, now);
    } else if (gUrl) {
      const parsedG = await parseGoogleMapsUrl(gUrl);
      if (parsedG.busy) {
        return NextResponse.json(
          {
            error: parsedG.error || 'Парсер Google Maps занят, попробуйте через минуту',
            parse_status: 'busy',
          },
          { status: 429, headers: { 'Retry-After': '15' } },
        );
      }
      if (parsedG.score5 != null) {
        gScore10 = Math.round(parsedG.score5 * 2 * 10) / 10;
        gReviews = parsedG.reviewsCount;
        await insertHist(hotelId, 'google', parsedG.score5, gReviews, gUrl, 'ok', null, now);
      } else if (parsedG.parseFailed) {
        const errMsg = parsedG.error || 'Не удалось запустить или распарсить Google Maps';
        await insertHist(hotelId, 'google', null, 0, gUrl, 'parse_failed', errMsg, now);
        parseErrors.push({ source: 'google', status: 'parse_failed', error: errMsg });
      }
    }

    // Read latest stored counts for existing sources so weighted score stays accurate
    const latestHist = await db.query<{ source: string; score: number | null; reviews_count: number }>(
      `SELECT source, score, reviews_count FROM hotel_ratings_history
       WHERE hotel_id = ? AND status = 'ok'
       ORDER BY id DESC`,
      [hotelId],
    );

    const latestBySource = new Map<string, { score: number | null; reviews: number }>();
    for (const row of latestHist) {
      if (!latestBySource.has(row.source)) {
        latestBySource.set(row.source, { score: row.score, reviews: row.reviews_count });
      }
    }

    const weightedInputs: Array<{ score10: number; reviews: number }> = [];
    if (thScore10 != null) {
      weightedInputs.push({ score10: thScore10, reviews: thReviews || latestBySource.get('tophotels')?.reviews || 50 });
    }
    if (taScore10 != null) {
      weightedInputs.push({ score10: taScore10, reviews: taReviews || latestBySource.get('tripadvisor')?.reviews || 50 });
    }
    if (gScore10 != null) {
      weightedInputs.push({ score10: gScore10, reviews: gReviews || latestBySource.get('google')?.reviews || 50 });
    }
    const nuitee = latestBySource.get('nuitee');
    if (nuitee?.score) {
      weightedInputs.push({ score10: nuitee.score, reviews: nuitee.reviews });
    }

    const { overall, totalReviews } = computeWeighted10(weightedInputs);
    const nextOverall = overall ?? hotel.overall_score;
    const nextTotalReviews = Math.max(Number(hotel.total_reviews || 0), totalReviews);

    const hasAnyScore = thScore10 != null || taScore10 != null || gScore10 != null;
    const nextNeedsRescore =
      body.needs_rescore !== undefined
        ? (body.needs_rescore ? 1 : 0)
        : hasAnyScore
          ? 0
          : (hotel.needs_rescore ?? 1);

    await db.run(
      `UPDATE hotels SET
         tophotels_score = ?,
         tripadvisor_score = ?,
         google_score = ?,
         overall_score = ?,
         total_reviews = ?,
         needs_rescore = ?,
         updated_at = ?
       WHERE id = ?`,
      [thScore10, taScore10, gScore10, nextOverall, nextTotalReviews, nextNeedsRescore, now, hotelId],
    );

    return NextResponse.json({
      ok: true,
      hotel: {
        id: hotelId,
        tophotels_score: thScore10,
        tripadvisor_score: taScore10,
        google_score: gScore10,
        overall_score: nextOverall,
        total_reviews: nextTotalReviews,
        needs_rescore: nextNeedsRescore,
        tophotels_url: parsedTopHotels?.url ?? null,
        tripadvisor_url: taUrl,
        google_url: gUrl,
        tophotels_reviews: thReviews || latestBySource.get('tophotels')?.reviews || 0,
        tripadvisor_reviews: taReviews || latestBySource.get('tripadvisor')?.reviews || 0,
        google_reviews: gReviews || latestBySource.get('google')?.reviews || 0,
      },
      parsedTopHotels,
      ...(parseErrors.length > 0 ? { status: 'parse_failed', parse_failed: true, parse_errors: parseErrors } : {}),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to save ratings';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

