import type { HotelSearchParams } from './travel';

export type AdminRole = 'superadmin' | 'editor';

export interface AdminUser {
  id: number;
  email: string;
  name: string;
  role: AdminRole;
  is_active: number;
  last_login_at: string | null;
  created_at: string;
}

export interface LocalizedTextMap {
  ru: string;
  ro: string;
  en: string;
}

export interface LocalizedBulletsMap {
  ru: string[];
  ro: string[];
  en: string[];
}

export interface StorySlide {
  id: string;
  image_url: string;
  badge: LocalizedTextMap;
  title: LocalizedTextMap;
  subtitle: LocalizedTextMap;
  bullets?: LocalizedBulletsMap;
  cta_text: LocalizedTextMap;
  filter?: Partial<HotelSearchParams>;
}

export type StoryRingAccent = 'teal' | 'amber' | 'dark';

export interface StoryRecord {
  id: number;
  slug: string;
  ring_title: LocalizedTextMap;
  ring_image_url: string;
  ring_accent: StoryRingAccent;
  slides: StorySlide[];
  filter: Partial<HotelSearchParams>;
  sort_order: number;
  is_active: number;
  starts_at: string | null;
  ends_at: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: string;
  updated_at: string;
}
