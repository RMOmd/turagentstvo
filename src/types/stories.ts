import type { Hotel, HotelSearchParams } from './travel';
import type { LocalizedBulletsMap, LocalizedTextMap, StoryRingAccent } from './admin';

export type StoryContentType =
  | 'general'
  | 'hotel'
  | 'destination'
  | 'resort'
  | 'promotion'
  | 'hot_deal'
  | 'recommendation'
  | 'review'
  | 'guide'
  | 'seasonal';

export type StoryMediaType = 'image' | 'video';
export type StoryStatus = 'draft' | 'scheduled' | 'published' | 'expired' | 'archived';
export type HighlightStatus = 'draft' | 'published' | 'hidden' | 'archived';
export type CollectionStatus = 'draft' | 'published' | 'hidden' | 'archived';
export type StoryTextPosition = 'bottom' | 'center' | 'top';

export type StoryCtaType =
  | 'none'
  | 'hotel'
  | 'details'
  | 'tours'
  | 'promotion'
  | 'get_offer'
  | 'booking'
  | 'contact_manager'
  | 'destination'
  | 'external_url';

export type StoryEventType =
  | 'highlights_impression'
  | 'highlight_open'
  | 'highlight_complete'
  | 'story_open'
  | 'story_view_complete'
  | 'story_skip'
  | 'story_previous'
  | 'story_next'
  | 'story_pause'
  | 'story_resume'
  | 'story_cta_click'
  | 'hotel_open'
  | 'destination_open'
  | 'promotion_open'
  | 'collection_open'
  | 'collection_complete';

export interface StoryMediaRecord {
  id: number;
  storage_key: string;
  media_url: string;
  media_type: StoryMediaType;
  mime_type: string;
  file_size: number;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  poster_storage_key: string | null;
  poster_url: string | null;
  alt_text: LocalizedTextMap;
  focal_point_x: number;
  focal_point_y: number;
  created_by: number | null;
  created_at: string;
  usage_count?: number;
}

export interface LinkedHotelPreview {
  id: number;
  name: string;
  country: string;
  country_code: string;
  city: string;
  stars: number;
  overall_score: number;
  image_url: string | null;
  status: 'draft' | 'published';
  is_closed: number;
  base_price_night_rub: number;
}

export interface StoryItemRecord {
  id: number;
  slug: string;
  internal_name: string;
  title: LocalizedTextMap;
  subtitle: LocalizedTextMap;
  description: LocalizedTextMap;
  caption: LocalizedTextMap;
  badge: LocalizedTextMap;
  bullets: LocalizedBulletsMap;
  content_type: StoryContentType;
  media_type: StoryMediaType;
  media_id: number | null;
  media_url: string;
  poster_url: string | null;
  alt_text: LocalizedTextMap;
  focal_point_x: number;
  focal_point_y: number;
  duration_seconds: number | null;
  text_position: StoryTextPosition;
  status: StoryStatus;
  show_in_active_feed: number;
  active_from: string | null;
  active_until: string | null;
  timezone: string;
  priority: number;
  photo_duration_seconds: number;
  hotel_id: number | null;
  linked_hotel?: LinkedHotelPreview | null;
  country_code: string | null;
  resort_city: string | null;
  region: string | null;
  offer_title: LocalizedTextMap | null;
  offer_price: number | null;
  offer_currency: 'MDL' | 'USD' | 'EUR' | null;
  offer_date_from: string | null;
  offer_date_to: string | null;
  offer_nights: number | null;
  offer_guests: number | null;
  offer_board: string | null;
  offer_valid_from: string | null;
  offer_valid_until: string | null;
  offer_url: string | null;
  offer_expired?: boolean;
  cta_type: StoryCtaType;
  cta_label: LocalizedTextMap;
  cta_url: string | null;
  cta_available?: boolean;
  filter: Partial<HotelSearchParams>;
  highlight_ids: number[];
  collection_ids: number[];
  created_by: number | null;
  updated_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface HighlightRecord {
  id: number;
  slug: string;
  title: LocalizedTextMap;
  description: LocalizedTextMap;
  cover_media_id: number | null;
  cover_url: string;
  accent: StoryRingAccent;
  status: HighlightStatus;
  sort_order: number;
  filter: Partial<HotelSearchParams>;
  stories_count: number;
  story_ids: number[];
  latest_story_id?: number | null;
  seen?: boolean;
  has_new?: boolean;
  created_by: number | null;
  updated_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface CollectionRecord {
  id: number;
  slug: string;
  title: LocalizedTextMap;
  description: LocalizedTextMap;
  cover_media_id: number | null;
  cover_url: string;
  status: CollectionStatus;
  sort_order: number;
  published_at: string | null;
  expires_at: string | null;
  stories_count: number;
  story_ids: number[];
  created_by: number | null;
  updated_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface StoriesModuleSettings {
  editor_can_publish: boolean;
  editor_can_delete: boolean;
  editor_can_manage_collections: boolean;
  default_photo_duration: number;
  video_completion_threshold: number;
  max_video_mb: number;
}

export interface PublicStoriesOverview {
  active_feed: StoryItemRecord[];
  highlights: HighlightRecord[];
  collections: CollectionRecord[];
}

export type PublicHotelBrief = Pick<
  Hotel,
  'id' | 'name' | 'country' | 'country_code' | 'city' | 'stars' | 'overall_score' | 'base_price_night_rub'
>;
