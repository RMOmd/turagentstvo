export type PriceTier = 'budget' | 'mid' | 'premium' | 'luxury';
export type BeachSurface = 'sand' | 'pebble' | 'sand_pebble' | 'pontoon' | 'coral' | 'none';
export type WorldRegion = 'Europe' | 'Asia' | 'Middle East' | 'Americas' | 'Africa' | 'Oceania';
export type ReviewSource = 'tophotels' | 'google' | 'tripadvisor';
export type EventCategory = 'concert' | 'festival' | 'sport' | 'exhibition' | 'city_event';

export interface AgentSummary {
  pitch: string;
  food_note: string;
  beach_note: string;
  surroundings_note: string;
  honest_cons: string;
}

export interface CountryInfo {
  code: string;
  name: string;
  region: WorldRegion;
  capital: string;
  best_season: string;
  visa_info: string;
  avg_flight_hours: number;
  avg_price_per_week_rub: number;
  vibe_tags: string[];
  description: string;
  monthly_prices: { month: string; price: number }[];
}

export interface CityEvent {
  id: number;
  event_id: string;
  country: string;
  city: string;
  title: string;
  category: EventCategory;
  start_date: string;
  end_date: string;
  venue_name: string;
  lat: number;
  lng: number;
  source_url: string | null;
  updated_at: string;
}

export interface Hotel {
  id: number;
  slug: string;
  nuitee_hotel_id?: string | null;
  name: string;
  country: string;
  country_code: string;
  region: WorldRegion;
  city: string;
  stars: number;
  price_tier: PriceTier;
  // Внутренняя базовая цена за ночь в RUB, используемая для расчётов туров с конвертацией через src/lib/fx.ts (переименование отложено отдельной задачей)
  base_price_night_rub: number;
  lat: number;
  lng: number;
  beach_surface: BeachSurface;
  vibe_tags: string[];
  food_score: number;
  beach_score: number;
  sea_distance_m: number;
  history_distance_km: number;
  kids_score: number;
  quiet_score: number;
  overall_score: number;
  final_score_10?: number;
  total_reviews?: number;
  google_reviews_count?: number;
  tripadvisor_reviews_count?: number;
  tophotels_reviews_count?: number;
  tophotels_score?: number | null;
  tripadvisor_score?: number | null;
  google_score?: number | null;
  tophotels_id?: string | null;
  tripadvisor_url?: string | null;
  google_url?: string | null;
  agent_summary: AgentSummary;
  image_url?: string | null;
  full_description?: string | null;
  full_description_ru?: string | null;
  full_description_ro?: string | null;
  full_description_en?: string | null;
  pitch_ru?: string | null;
  pitch_ro?: string | null;
  pitch_en?: string | null;
  nearest_event?: CityEvent | null;
  nearest_event_distance_km?: number | null;
  needs_rescore: number;
  status?: 'draft' | 'published';
  data_quality?: 'complete' | 'needs_verification' | string;
  is_closed?: number;
  closed_reason?: string | null;
  updated_at: string;
}

export interface HotelReview {
  id: number;
  hotel_id: number;
  source: ReviewSource;
  hotel_external_id: string;
  external_review_id: string | null;
  content_hash: string;
  author: string;
  rating: number;
  food_rating: number | null;
  beach_rating: number | null;
  quiet_rating: number | null;
  kids_rating: number | null;
  review_date: string;
  text: string;
  created_at: string;
}

export interface HotelSourceSync {
  id: number;
  hotel_id: number;
  source: ReviewSource;
  hotel_external_id: string;
  last_synced_at: string | null;
  last_review_date: string | null;
  priority_tier: number;
  sync_status?: string | null;
  error_count: number;
  next_retry_at: string | null;
  locked_until: string | null;
}

export interface HotelSearchParams {
  q?: string;
  country?: string;
  countries?: string[];
  city?: string;
  cities?: string[];
  region?: string;
  vibe?: string;
  vibes?: string[];
  beach_surface?: BeachSurface;
  price_tier?: PriceTier;
  max_sea_distance_m?: number;
  max_history_distance_km?: number;
  max_price_night_rub?: number;
  min_food_score?: number;
  min_quiet_score?: number;
  min_kids_score?: number;
  min_score?: number;
  min_stars?: number;
  no_visa?: boolean;
  near_events?: boolean;
  has_heated_pool?: boolean;
  date_from?: string;
  date_to?: string;
  only_verified?: boolean;
  only_unrated?: boolean;
  include_drafts?: boolean;
  exclude_ids?: number[];
  offset?: number;
  sort_by?:
    | 'overall_score'
    | 'final_score_10'
    | 'total_reviews'
    | 'food_score'
    | 'beach_score'
    | 'sea_distance_m'
    | 'history_distance_km'
    | 'event_distance_km'
    | 'kids_score'
    | 'quiet_score'
    | 'stars'
    | 'base_price_night_rub';
  sort_dir?: 'asc' | 'desc';
  limit?: number;
}
