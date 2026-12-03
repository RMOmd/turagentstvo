import type React from 'react';
import type { StoryRingAccent } from '@/types/admin';
import type { CityEvent, Hotel, HotelSearchParams } from '@/types/travel';
import type { Lang } from '@/lib/i18n';
import type { PublicCurrency } from '@/lib/fx-constants';
import { GOOGLE_MAPS_HOSTS, safeHttpsUrl, TRIPADVISOR_HOSTS } from '@/lib/safe-url';

export type Currency = PublicCurrency;

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  hotels?: Hotel[];
  events?: CityEvent[];
  toolsUsed?: string[];
  followUps?: string[];
  appliedFilters?: HotelSearchParams;
  displayCurrency?: Currency;
}

export const VIBE_LABELS: Record<Lang, Record<string, string>> = {
  ru: {
    quiet: 'Тишина',
    adults_only: 'Без детей (18+)',
    gastronomy: 'Гастрономия',
    family: 'Для детей',
    nature: 'Природа',
    sightseeing: 'История',
    beach: 'Пляж',
  },
  ro: {
    quiet: 'Liniște',
    adults_only: 'Doar adulți (18+)',
    gastronomy: 'Gastronomie',
    family: 'Pentru copii',
    nature: 'Natură',
    sightseeing: 'Istorie',
    beach: 'Plajă',
  },
  en: {
    quiet: 'Quiet',
    adults_only: 'Adults Only (18+)',
    gastronomy: 'Gastronomy',
    family: 'Family',
    nature: 'Nature',
    sightseeing: 'History',
    beach: 'Beach',
  },
};

export const REGION_LABELS: Record<Lang, Record<string, string>> = {
  ru: { Все: 'Все', Europe: 'Европа', Asia: 'Азия', 'Middle East': 'Ближний Восток', Africa: 'Африка', Americas: 'Америка' },
  ro: { Все: 'Toate', Europe: 'Europa', Asia: 'Asia', 'Middle East': 'Orientul Mijlociu', Africa: 'Africa', Americas: 'America' },
  en: { Все: 'All', Europe: 'Europe', Asia: 'Asia', 'Middle East': 'Middle East', Africa: 'Africa', Americas: 'Americas' },
};

export const COUNTRY_IMAGES: Record<string, string> = {
  Египет: 'https://images.unsplash.com/photo-1539768942893-daf53e448371?auto=format&fit=crop&w=900&q=80',
  Турция: 'https://images.unsplash.com/photo-1524231757912-21f4fe3a7200?auto=format&fit=crop&w=900&q=80',
  Греция: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=900&q=80',
  Кипр: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80',
  Тунис: 'https://images.unsplash.com/photo-1548013146-72479768bada?auto=format&fit=crop&w=900&q=80',
  Болгария: 'https://images.unsplash.com/photo-1569154941061-e231b4725ef1?auto=format&fit=crop&w=900&q=80',
  Танзания: 'https://images.unsplash.com/photo-1516426122078-c23e76319801?auto=format&fit=crop&w=900&q=80',
  Таиланд: 'https://images.unsplash.com/photo-1552465011-b4e21bf6e79a?auto=format&fit=crop&w=900&q=80',
  Словения: 'https://images.unsplash.com/photo-1513622470522-26c3c8a854bc?auto=format&fit=crop&w=900&q=80',
  Вьетнам: 'https://images.unsplash.com/photo-1528127269322-539801943592?auto=format&fit=crop&w=900&q=80',
  Италия: 'https://images.unsplash.com/photo-1516483638261-f4dbaf036963?auto=format&fit=crop&w=900&q=80',
  Черногория: 'https://images.unsplash.com/photo-1563273941-7c9b83b63a94?auto=format&fit=crop&w=900&q=80',
  Иордания: 'https://images.unsplash.com/photo-1579606032834-deaff48b5327?auto=format&fit=crop&w=900&q=80',
  Мальдивы: 'https://images.unsplash.com/photo-1514282401047-d79a71a590e8?auto=format&fit=crop&w=900&q=80',
  ОАЭ: 'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?auto=format&fit=crop&w=900&q=80',
  Испания: 'https://images.unsplash.com/photo-1543783207-ec64e4d95325?auto=format&fit=crop&w=900&q=80',
  Грузия: 'https://images.unsplash.com/photo-1565008447742-97f6f38c985c?auto=format&fit=crop&w=900&q=80',
  'Шри-Ланка': 'https://images.unsplash.com/photo-1586861635167-e5223aadc9fe?auto=format&fit=crop&w=900&q=80',
  Хорватия: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=900&q=80',
  Мексика: 'https://images.unsplash.com/photo-1518638150340-f706e86654de?auto=format&fit=crop&w=900&q=80',
  Доминикана: 'https://images.unsplash.com/photo-1544644181-1484b3fdfc62?auto=format&fit=crop&w=900&q=80',
  Индонезия: 'https://images.unsplash.com/photo-1537996194471-e657df975ab4?auto=format&fit=crop&w=900&q=80',
  Индия: 'https://images.unsplash.com/photo-1524492412937-b28074a5d7da?auto=format&fit=crop&w=900&q=80',
  Франция: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=900&q=80',
  Сингапур: 'https://images.unsplash.com/photo-1525625293386-3f8f99389edd?auto=format&fit=crop&w=900&q=80',
};

export const DEFAULT_TRAVEL_IMG =
  'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80';

export function getStoryRingGradient(accent: StoryRingAccent, seen: boolean): string {
  if (seen) return 'rgba(255,255,255,0.25)';
  if (accent === 'amber') return 'linear-gradient(135deg, #D96B27 0%, #F59E0B 100%)';
  if (accent === 'dark') return 'linear-gradient(135deg, #334155 0%, #0F1419 100%)';
  return 'linear-gradient(135deg, #007A87 0%, #D96B27 100%)';
}

export function getHotelImageSrc(hotel: Hotel): string {
  const raw = hotel.image_url?.trim();
  if (raw && !raw.endsWith('/share.png')) {
    return raw;
  }
  return COUNTRY_IMAGES[hotel.country] || DEFAULT_TRAVEL_IMG;
}

export function handleHotelImageError(e: React.SyntheticEvent<HTMLImageElement>, country: string): void {
  const el = e.currentTarget;
  if (el.dataset.fallbackApplied) return;
  el.dataset.fallbackApplied = '1';
  el.src = COUNTRY_IMAGES[country] || DEFAULT_TRAVEL_IMG;
}

export function formatSourceUrl(hotel: Hotel, source: 'tophotels' | 'tripadvisor' | 'google'): string {
  if (source === 'tophotels') {
    return hotel.tophotels_id && /^al\d+$/i.test(hotel.tophotels_id)
      ? `https://tophotels.ru/hotel/${hotel.tophotels_id}/reviews/list`
      : `https://tophotels.ru/hotels?search=${encodeURIComponent(hotel.name)}`;
  }
  if (source === 'tripadvisor') {
    return (
      safeHttpsUrl(hotel.tripadvisor_url, TRIPADVISOR_HOSTS) ||
      `https://www.tripadvisor.com/Search?q=${encodeURIComponent(hotel.name)}`
    );
  }
  return (
    safeHttpsUrl(hotel.google_url, GOOGLE_MAPS_HOSTS) ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(hotel.name)}`
  );
}

export function getPageItems(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, 'ellipsis', total];
  if (current >= total - 3) return [1, 'ellipsis', total - 4, total - 3, total - 2, total - 1, total];
  return [1, 'ellipsis', current - 1, current, current + 1, 'ellipsis', total];
}
