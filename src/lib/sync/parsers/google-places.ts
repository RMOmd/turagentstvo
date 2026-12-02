import type { RawExternalReview } from '../connectors';

interface GooglePlaceReview {
  author_name?: string;
  rating?: number;
  text?: string;
  time?: number; // unix seconds
}

interface GooglePlaceDetailsResponse {
  status: string;
  error_message?: string;
  result?: {
    reviews?: GooglePlaceReview[];
  };
}

/**
 * Парсер отзывов Google через официальный Google Places API (Place Details).
 * Требует GOOGLE_PLACES_API_KEY в .env.local и валидный place_id в hotel_external_id.
 */
export async function fetchGooglePlacesReviews(placeId: string): Promise<RawExternalReview[]> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    throw new Error('GOOGLE_PLACES_API_KEY is not configured');
  }

  const url = new URL('https://maps.googleapis.com/maps/api/place/details/json');
  url.searchParams.set('place_id', placeId);
  url.searchParams.set('fields', 'reviews,rating,geometry');
  url.searchParams.set('language', 'ru');
  url.searchParams.set('key', apiKey);

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) {
    throw new Error(`Google Places HTTP ${res.status}`);
  }

  const data = (await res.json()) as GooglePlaceDetailsResponse;
  if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
    throw new Error(`Google Places API error: ${data.status} ${data.error_message || ''}`);
  }

  const reviews = data.result?.reviews ?? [];
  return reviews
    .filter((r) => Boolean(r.text))
    .map((r) => {
      const dateIso = r.time
        ? new Date(r.time * 1000).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);
      const score10 = r.rating ? Math.round(r.rating * 2 * 10) / 10 : 8.0;

      return {
        external_review_id: r.time ? `${placeId}_${r.time}` : null,
        author: r.author_name || 'Google User',
        rating: score10,
        food_rating: null,
        beach_rating: null,
        quiet_rating: null,
        kids_rating: null,
        review_date: dateIso,
        text: (r.text || '').trim(),
      };
    });
}

