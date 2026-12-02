import type { RawExternalReview } from '../connectors';

interface TripAdvisorReviewItem {
  id: number;
  published_date?: string;
  rating?: number;
  title?: string;
  text?: string;
  user?: { username?: string };
}

interface TripAdvisorResponse {
  data?: TripAdvisorReviewItem[];
  error?: { message?: string };
}

/**
 * Парсер отзывов TripAdvisor через официальный TripAdvisor Content API v1.
 * Требует TRIPADVISOR_API_KEY в .env.local и location_id в hotel_external_id.
 */
export async function fetchTripAdvisorReviews(locationId: string): Promise<RawExternalReview[]> {
  const apiKey = process.env.TRIPADVISOR_API_KEY;
  if (!apiKey) {
    throw new Error('TRIPADVISOR_API_KEY is not configured');
  }

  const url = new URL(`https://api.content.tripadvisor.com/api/v1/location/${locationId}/reviews`);
  url.searchParams.set('language', 'ru');
  url.searchParams.set('key', apiKey);

  const res = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    throw new Error(`TripAdvisor HTTP ${res.status}`);
  }

  const payload = (await res.json()) as TripAdvisorResponse;
  if (payload.error) {
    throw new Error(`TripAdvisor API error: ${payload.error.message}`);
  }

  const items = payload.data ?? [];
  return items
    .filter((item) => Boolean(item.text))
    .map((item) => {
      const score10 = item.rating ? Math.round(item.rating * 2 * 10) / 10 : 8.0;
      const dateIso = item.published_date
        ? item.published_date.slice(0, 10)
        : new Date().toISOString().slice(0, 10);

      return {
        external_review_id: `ta_${item.id}`,
        author: item.user?.username || 'TripAdvisor Traveler',
        rating: score10,
        food_rating: null,
        beach_rating: null,
        quiet_rating: null,
        kids_rating: null,
        review_date: dateIso,
        text: `${item.title ? item.title + '. ' : ''}${item.text || ''}`.trim(),
      };
    });
}

