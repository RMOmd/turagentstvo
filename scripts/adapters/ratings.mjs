/**
 * Модульные адаптеры для получения только оценок (score) и количества отзывов (reviews_count)
 * из Google, TripAdvisor и TopHotels без сохранения текстов отзывов.
 */

export async function fetchGoogleRating(hotel, env) {
  const apiKey = env.GOOGLE_PLACES_API_KEY;
  const searchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(hotel.name)}`;

  if (!apiKey) {
    return {
      source: 'google',
      score: null,
      reviews_count: 0,
      source_url: searchUrl,
      status: 'skipped',
      error: 'GOOGLE_PLACES_API_KEY not set',
    };
  }

  try {
    const query = encodeURIComponent(`${hotel.name} ${hotel.city || ''} ${hotel.country || ''}`.trim());
    const url = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${query}&key=${apiKey}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    const data = await res.json();
    const place = data?.results?.[0];
    if (!place || typeof place.rating !== 'number') {
      return { source: 'google', score: null, reviews_count: 0, source_url: searchUrl, status: 'not_found', error: null };
    }
    return {
      source: 'google',
      score: place.rating,
      reviews_count: Number(place.user_ratings_total || 0),
      source_url: place.place_id ? `https://www.google.com/maps/place/?q=place_id:${place.place_id}` : searchUrl,
      status: 'ok',
      error: null,
    };
  } catch (err) {
    return { source: 'google', score: null, reviews_count: 0, source_url: searchUrl, status: 'error', error: err.message };
  }
}

export async function fetchTripAdvisorRating(hotel, env) {
  const apiKey = env.TRIPADVISOR_API_KEY;
  const searchUrl = `https://www.tripadvisor.com/Search?q=${encodeURIComponent(hotel.name)}`;

  if (!apiKey) {
    return {
      source: 'tripadvisor',
      score: null,
      reviews_count: 0,
      source_url: searchUrl,
      status: 'skipped',
      error: 'TRIPADVISOR_API_KEY not set',
    };
  }

  try {
    const url = new URL('https://api.content.tripadvisor.com/api/v1/location/search');
    url.searchParams.set('searchQuery', `${hotel.name} ${hotel.city || ''}`.trim());
    url.searchParams.set('category', 'hotels');
    url.searchParams.set('key', apiKey);
    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(10_000) });
    const data = await res.json();
    const loc = data?.data?.[0];
    if (!loc?.location_id) {
      return { source: 'tripadvisor', score: null, reviews_count: 0, source_url: searchUrl, status: 'not_found', error: null };
    }
    const detRes = await fetch(`https://api.content.tripadvisor.com/api/v1/location/${loc.location_id}/details?key=${apiKey}`, {
      signal: AbortSignal.timeout(10_000),
    });
    const det = await detRes.json();
    const score = det.rating ? parseFloat(det.rating) : null;
    const count = det.num_reviews ? parseInt(det.num_reviews, 10) : 0;
    return {
      source: 'tripadvisor',
      score,
      reviews_count: Number.isFinite(count) ? count : 0,
      source_url: det.web_url || searchUrl,
      status: score ? 'ok' : 'not_found',
      error: null,
    };
  } catch (err) {
    return { source: 'tripadvisor', score: null, reviews_count: 0, source_url: searchUrl, status: 'error', error: err.message };
  }
}

export async function fetchTopHotelsRating(hotel, env, db) {
  const searchUrl = `https://tophotels.ru/hotels?search=${encodeURIComponent(hotel.name)}`;
  // Проверяем, есть ли уже привязка TopHotels в локальной БД
  const clean = hotel.name.toLowerCase().replace(/\s*(hotel|resort|spa|&|beach|club|\d\*)/g, '').trim().slice(0, 18);
  const existing = db
    .prepare('SELECT id, tophotels_score FROM hotels WHERE LOWER(name) LIKE ? AND tophotels_score IS NOT NULL LIMIT 1')
    .get(`%${clean}%`);

  if (existing) {
    const syncRow = db
      .prepare('SELECT hotel_external_id FROM hotel_source_sync WHERE hotel_id = ? AND source = ? LIMIT 1')
      .get(existing.id, 'tophotels');
    const revCntRow = db
      .prepare('SELECT COUNT(*) as c FROM hotel_reviews WHERE hotel_id = ? AND source = ?')
      .get(existing.id, 'tophotels');
    const url = syncRow?.hotel_external_id
      ? `https://tophotels.ru/hotel/${syncRow.hotel_external_id}/reviews/list`
      : searchUrl;
    return {
      source: 'tophotels',
      score: Math.round((existing.tophotels_score / 2) * 100) / 100, // переводим в 5-балльную шкалу источника
      reviews_count: Number(revCntRow?.c || 0),
      source_url: url,
      status: 'ok',
      error: null,
    };
  }

  return {
    source: 'tophotels',
    score: null,
    reviews_count: 0,
    source_url: searchUrl,
    status: 'not_found',
    error: null,
  };
}

/**
 * Рассчитывает нормализованный рейтинг по 10-балльной шкале с логарифмическим весом w_i = log10(N_i + 1).
 */
export function computeWeightedScore10(ratings) {
  const valid = ratings.filter((r) => r.score !== null && Number.isFinite(r.score));
  if (valid.length === 0) return { final_score_10: null, total_reviews: 0 };

  let totalReviews = 0;
  let weightedSum = 0;
  let weightSum = 0;

  for (const r of valid) {
    const score10 = r.score <= 5 ? r.score * 2 : r.score;
    const n = Math.max(0, Number(r.reviews_count || 0));
    totalReviews += n;
    if (n > 0) {
      const w = Math.log10(n + 1);
      weightedSum += score10 * w;
      weightSum += w;
    }
  }

  if (weightSum > 0) {
    return {
      final_score_10: Math.round((weightedSum / weightSum) * 100) / 100,
      total_reviews: totalReviews,
    };
  }

  // Если у оценок reviews_count === 0, берем простое среднее доступных score_10
  const simpleAvg = valid.reduce((acc, r) => acc + (r.score <= 5 ? r.score * 2 : r.score), 0) / valid.length;
  return {
    final_score_10: Math.round(simpleAvg * 100) / 100,
    total_reviews: totalReviews,
  };
}

