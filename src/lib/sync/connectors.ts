import { ReviewSource } from '@/types/travel';
import { fetchGooglePlacesReviews } from './parsers/google-places';
import { fetchTopHotelsReviews } from './parsers/tophotels';
import { fetchTripAdvisorReviews } from './parsers/tripadvisor';

export interface RawExternalReview {
  external_review_id: string | null;
  author: string;
  rating: number;
  food_rating: number | null;
  beach_rating: number | null;
  quiet_rating: number | null;
  kids_rating: number | null;
  review_date: string; // YYYY-MM-DD
  text: string;
}

export interface SourceConnector {
  source: ReviewSource;
  fetchRecentReviews(hotelExternalId: string): Promise<RawExternalReview[]>;
}

const USE_LIVE = process.env.USE_LIVE_PARSERS === 'true';

/**
 * Коннекторы для TopHotels, Google Places и TripAdvisor.
 * В live-режиме (USE_LIVE_PARSERS=true) вызывают реальные парсеры/API;
 * в демо-режиме используют детерминированные фикстуры для проверки дедупликации.
 */
export const MOCK_CONNECTORS: Record<ReviewSource, SourceConnector> = {
  tophotels: {
    source: 'tophotels',
    async fetchRecentReviews(hotelExternalId: string): Promise<RawExternalReview[]> {
      if (USE_LIVE) {
        return fetchTopHotelsReviews(hotelExternalId);
      }
      return [
        {
          external_review_id: `${hotelExternalId}_th_2026_11`,
          author: 'Анна С.',
          rating: 9.5,
          food_rating: 9.7,
          beach_rating: 9.4,
          quiet_rating: 9.0,
          kids_rating: 8.8,
          review_date: '2026-11-20',
          text: 'Завтраки и морепродукты на уровне, заход в воду комфортный.',
        },
        {
          external_review_id: `${hotelExternalId}_rev_1`,
          author: 'Елена К.',
          rating: 9.2,
          food_rating: 9.3,
          beach_rating: 9.1,
          quiet_rating: 8.9,
          kids_rating: 8.5,
          review_date: '2026-10-15',
          text: 'Отличный опыт проживания. Прекрасный сервис.',
        },
      ];
    },
  },
  google: {
    source: 'google',
    async fetchRecentReviews(hotelExternalId: string): Promise<RawExternalReview[]> {
      if (USE_LIVE) {
        return fetchGooglePlacesReviews(hotelExternalId);
      }
      return [
        {
          external_review_id: `${hotelExternalId}_gg_2026_11`,
          author: 'Daniel R.',
          rating: 9.4,
          food_rating: null,
          beach_rating: null,
          quiet_rating: 9.3,
          kids_rating: null,
          review_date: '2026-11-22',
          text: 'Спокойная атмосфера, отель находится прямо у побережья.',
        },
      ];
    },
  },
  tripadvisor: {
    source: 'tripadvisor',
    async fetchRecentReviews(hotelExternalId: string): Promise<RawExternalReview[]> {
      if (USE_LIVE) {
        return fetchTripAdvisorReviews(hotelExternalId);
      }
      return [
        {
          external_review_id: `${hotelExternalId}_ta_2026_11`,
          author: 'Sophie M.',
          rating: 9.3,
          food_rating: 9.4,
          beach_rating: 9.2,
          quiet_rating: 9.1,
          kids_rating: null,
          review_date: '2026-11-18',
          text: 'Отличная локация и внимательный персонал, полностью оправдывает цену.',
        },
      ];
    },
  },
};
