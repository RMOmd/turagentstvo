'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  MapPin,
  Search,
  Sparkles,
  MessageSquare,
  Send,
  Check,
  Scale,
  Utensils,
  Waves,
  Volume2,
  Baby,
  Landmark,
  X,
  Calendar,
  SlidersHorizontal,
} from 'lucide-react';
import type { CityEvent, CountryInfo, Hotel, HotelReview, HotelSearchParams } from '@/types/travel';
import type { StoryRecord, StoryRingAccent } from '@/types/admin';
import type { AgentResponse } from '@/lib/agent/travel-agent';
import {
  DEFAULT_FX_RATES,
  DEFAULT_FX_UPDATED_AT,
  CURRENCY_META,
  type FxRatesSnapshot,
  type PublicCurrency,
} from '@/lib/fx';
import { I18N, localizeText, translateCountry, type Lang } from '@/lib/i18n';
import { GOOGLE_MAPS_HOSTS, safeHttpsUrl, TRIPADVISOR_HOSTS } from '@/lib/safe-url';

interface Props {
  initialCountries: CountryInfo[];
  initialHotels: Hotel[];
  initialEvents?: CityEvent[];
  initialStories?: StoryRecord[];
  initialFxRates?: FxRatesSnapshot;
}

function getStoryRingGradient(accent: StoryRingAccent, seen: boolean): string {
  if (seen) return 'rgba(255,255,255,0.25)';
  if (accent === 'amber') return 'linear-gradient(135deg, #D96B27 0%, #F59E0B 100%)';
  if (accent === 'dark') return 'linear-gradient(135deg, #334155 0%, #0F1419 100%)';
  return 'linear-gradient(135deg, #007A87 0%, #D96B27 100%)';
}

interface ChatMessage {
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

const VIBE_LABELS: Record<Lang, Record<string, string>> = {
  ru: { quiet: 'Тишина', adults_only: 'Без детей (18+)', gastronomy: 'Гастрономия', family: 'Для детей', nature: 'Природа', sightseeing: 'История', beach: 'Пляж' },
  ro: { quiet: 'Liniște', adults_only: 'Doar adulți (18+)', gastronomy: 'Gastronomie', family: 'Pentru copii', nature: 'Natură', sightseeing: 'Istorie', beach: 'Plajă' },
  en: { quiet: 'Quiet', adults_only: 'Adults Only (18+)', gastronomy: 'Gastronomy', family: 'Family', nature: 'Nature', sightseeing: 'History', beach: 'Beach' },
};

const REGION_LABELS: Record<Lang, Record<string, string>> = {
  ru: { Все: 'Все', Europe: 'Европа', Asia: 'Азия', 'Middle East': 'Ближний Восток', Africa: 'Африка', Americas: 'Америка' },
  ro: { Все: 'Toate', Europe: 'Europa', Asia: 'Asia', 'Middle East': 'Orientul Mijlociu', Africa: 'Africa', Americas: 'America' },
  en: { Все: 'All', Europe: 'Europe', Asia: 'Asia', 'Middle East': 'Middle East', Africa: 'Africa', Americas: 'Americas' },
};

const EXCURSION_BY_COUNTRY: Record<string, Record<Lang, string>> = {
  Турция: { ru: 'Яхта и каньон / Памуккале', ro: 'Iaht și canion / Pamukkale', en: 'Yacht & canyon / Pamukkale' },
  Египет: { ru: 'Риф Рас-Мохаммед / Пирамиды', ro: 'Reciful Ras Mohammed / Piramide', en: 'Ras Mohammed reef / Pyramids' },
  Греция: { ru: 'Кносский дворец / бухты', ro: 'Palatul Knossos / golfuri', en: 'Knossos Palace / coves' },
  Кипр: { ru: 'Голубая лагуна и Пафос', ro: 'Laguna Albastră și Paphos', en: 'Blue Lagoon & Paphos' },
  Тунис: { ru: 'Карфаген и Сиди-Бу-Саид', ro: 'Cartagina și Sidi Bou Said', en: 'Carthage & Sidi Bou Said' },
  Болгария: { ru: 'Несебр и мыс Калиакра', ro: 'Nessebar și Capul Kaliakra', en: 'Nessebar & Cape Kaliakra' },
  Танзания: { ru: 'Остров Призон и Стоун-Таун', ro: 'Insula Prison și Stone Town', en: 'Prison Island & Stone Town' },
  Таиланд: { ru: 'Острова Пхи-Пхи и залив Пхангнга', ro: 'Insulele Phi Phi și Phang Nga', en: 'Phi Phi Islands & Phang Nga Bay' },
  Словения: { ru: 'Озеро Блед и Постойнская пещера', ro: 'Lacul Bled și Peștera Postojna', en: 'Lake Bled & Postojna Cave' },
  Вьетнам: { ru: 'Канатная дорога и острова Фукуока', ro: 'Telecabina și insulele Phu Quoc', en: 'Cable Car & Phu Quoc Islands' },
  Италия: { ru: 'Колизей и Ватикан', ro: 'Colosseum și Vatican', en: 'Colosseum & Vatican' },
  Черногория: { ru: 'Боко-Которский залив и каньоны', ro: 'Golful Kotor și canioane', en: 'Bay of Kotor & Canyons' },
  Иордания: { ru: 'Скала Петра и пустыня Вади-Рам', ro: 'Petra și deșertul Wadi Rum', en: 'Petra & Wadi Rum desert' },
  Мальдивы: { ru: 'Снорклинг с мантами', ro: 'Snorkeling cu mante', en: 'Manta ray snorkeling' },
  ОАЭ: { ru: 'Бурдж-Халифа и сафари', ro: 'Burj Khalifa și safari', en: 'Burj Khalifa & desert safari' },
  Испания: { ru: 'Саграда Фамилия и Монсеррат', ro: 'Sagrada Familia și Montserrat', en: 'Sagrada Familia & Montserrat' },
  Грузия: { ru: 'Старый Батуми и Мартвильский каньон', ro: 'Batumi vechi și Canionul Martvili', en: 'Old Batumi & Martvili Canyon' },
  'Шри-Ланка': { ru: 'Сигирия и чайные плантации', ro: 'Sigiriya și plantațiile de ceai', en: 'Sigiriya & tea plantations' },
  Хорватия: { ru: 'Плитвицкие озера и Дубровник', ro: 'Lacurile Plitvice și Dubrovnik', en: 'Plitvice Lakes & Dubrovnik' },
  Мексика: { ru: 'Пирамиды Чичен-Ица и сеноты', ro: 'Piramidele Chichen Itza și cenote', en: 'Chichen Itza pyramids & cenotes' },
  Доминикана: { ru: 'Остров Саона и катамаран', ro: 'Insula Saona și catamaran', en: 'Saona Island & catamaran' },
  Индонезия: { ru: 'Храм Улувату и вулкан Батур', ro: 'Templul Uluwatu și vulcanul Batur', en: 'Uluwatu Temple & Mount Batur' },
  Индия: { ru: 'Старый Гоа и водопад Дудхсагар', ro: 'Old Goa și cascada Dudhsagar', en: 'Old Goa & Dudhsagar Falls' },
  Франция: { ru: 'Ницца, Монако и Канны', ro: 'Nisa, Monaco și Cannes', en: 'Nice, Monaco & Cannes' },
  Сингапур: { ru: 'Сады Gardens by the Bay и Сентоза', ro: 'Grădinile Gardens by the Bay și Sentosa', en: 'Gardens by the Bay & Sentosa' },
};

const COUNTRY_IMAGES: Record<string, string> = {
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
const DEFAULT_TRAVEL_IMG =
  'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80';

function renderFormattedChatText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function getHotelImageSrc(hotel: Pick<Hotel, 'image_url' | 'country'>): string {
  const raw = hotel.image_url?.trim();
  if (raw && !raw.endsWith('/share.png')) {
    return raw;
  }
  return COUNTRY_IMAGES[hotel.country] || DEFAULT_TRAVEL_IMG;
}

function handleHotelImageError(
  e: React.SyntheticEvent<HTMLImageElement>,
  country: string
) {
  const el = e.currentTarget;
  if (el.dataset.fallbackApplied) return;
  el.dataset.fallbackApplied = '1';
  el.src = COUNTRY_IMAGES[country] || DEFAULT_TRAVEL_IMG;
}

type Currency = PublicCurrency;

const DEFAULT_CLIENT_FX: FxRatesSnapshot = {
  rates: DEFAULT_FX_RATES,
  updatedAt: DEFAULT_FX_UPDATED_AT,
};

const formatSourceUrl = (hotel: Hotel, source: 'tophotels' | 'tripadvisor' | 'google') => {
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
};

function getPageItems(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, 'ellipsis', total];
  }
  if (current >= total - 3) {
    return [1, 'ellipsis', total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, 'ellipsis', current - 1, current, current + 1, 'ellipsis', total];
}

export default function TravelWorkspace({
  initialCountries,
  initialHotels,
  initialEvents = [],
  initialStories = [],
  initialFxRates,
}: Props) {
  const [countries] = useState<CountryInfo[]>(initialCountries);
  const [hotels, setHotels] = useState<Hotel[]>(initialHotels);
  const [events, setEvents] = useState<CityEvent[]>(initialEvents);
  const [stories] = useState<StoryRecord[]>(initialStories);
  const fxRates = initialFxRates ?? DEFAULT_CLIENT_FX;
  const [loadingHotels, setLoadingHotels] = useState(false);
  const [currency, setCurrency] = useState<Currency>('MDL');
  const [lang, setLang] = useState<Lang>('ru');
  const t = I18N[lang];

  const formatPriceInCurrency = (rubValue: number, targetCurrency: Currency) => {
    const rate = fxRates.rates[targetCurrency] ?? DEFAULT_FX_RATES[targetCurrency];
    const meta = CURRENCY_META[targetCurrency];
    const val = Math.round(rubValue * rate).toLocaleString('ru-RU');
    return meta.prefix ? `${meta.symbol}${val}` : `${val}${meta.symbol}`;
  };

  const formatPrice = (rubValue: number) => formatPriceInCurrency(rubValue, currency);
  const fmtMetric = (hotel: Hotel, val: number) =>
    hotel.data_quality === 'needs_verification' || val <= 0 ? t.noData : val.toFixed(1);
  const fmtSeaDist = (hotel: Hotel) =>
    hotel.data_quality === 'needs_verification' || hotel.sea_distance_m <= 0
      ? t.noData
      : hotel.sea_distance_m < 1000
        ? `${hotel.sea_distance_m}м`
        : `${(hotel.sea_distance_m / 1000).toFixed(0)}км`;

  const [todayIso, setTodayIso] = useState('');

  // Поиск и параметры бронирования
  const [selectedRegion, setSelectedRegion] = useState('Все');
  const [selectedCountry, setSelectedCountry] = useState<string>('');
  const [countrySearch, setCountrySearch] = useState<string>('');
  const [countryDropdownOpen, setCountryDropdownOpen] = useState(false);
  const countryPickerRef = useRef<HTMLDivElement | null>(null);
  const [selectedVibe, setSelectedVibe] = useState<string>('');
  const [departureCity, setDepartureCity] = useState('Кишинёв (RMO)');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Умные пресеты и Stories
  const [activeStory, setActiveStory] = useState<StoryRecord | null>(null);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [viewedStoryIds, setViewedStoryIds] = useState<number[]>([]);
  const [presetTop9, setPresetTop9] = useState(false);
  const [presetSea100, setPresetSea100] = useState(false);
  const [presetNearEvents, setPresetNearEvents] = useState(false);
  const [presetNoVisa, setPresetNoVisa] = useState(false);
  const [minFoodFilter, setMinFoodFilter] = useState<number | undefined>(undefined);
  const [heatedPoolFilter, setHeatedPoolFilter] = useState(false);

  useEffect(() => {
    const now = new Date();
    const fromStr = now.toISOString().slice(0, 10);
    const toDate = new Date(now);
    toDate.setDate(toDate.getDate() + 7);
    const toStr = toDate.toISOString().slice(0, 10);
    setTodayIso(fromStr);
    setDateFrom(fromStr);
    setDateTo(toStr);
  }, []);

  useEffect(() => {
    if (!countryDropdownOpen) return;
    const onDown = (e: MouseEvent) => {
      if (countryPickerRef.current && !countryPickerRef.current.contains(e.target as Node)) {
        setCountryDropdownOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCountryDropdownOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [countryDropdownOpen]);
  const [guests, setGuests] = useState(2);
  const [childrenCount, setChildrenCount] = useState(0);
  const [nights, setNights] = useState(7);
  const [sortBy, setSortBy] = useState<NonNullable<HotelSearchParams['sort_by']>>('overall_score');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [hotelQuery, setHotelQuery] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 12;

// Детальная карточка, сравнение и бронирование
  const [detailHotel, setDetailHotel] = useState<Hotel | null>(null);
  const [detailReviews, setDetailReviews] = useState<HotelReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [showFullInfo, setShowFullInfo] = useState(false);
  const [infoTab, setInfoTab] = useState<'overview' | 'infra' | 'policies'>('overview');
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [bookingHotel, setBookingHotel] = useState<Hotel | null>(null);

  // Оформление заявки на тур
  const [bookingOpen, setBookingOpen] = useState(false);
  const [clientName, setClientName] = useState('');
  const [clientContact, setClientContact] = useState('');
  const [bookingConsent, setBookingConsent] = useState(false);
  const [bookingHoneypot, setBookingHoneypot] = useState('');
  const [bookingError, setBookingError] = useState('');
  const [bookingServerTotal, setBookingServerTotal] = useState('');
  const [bookingId, setBookingId] = useState<number | null>(null);
  const [bookingSubmitting, setBookingSubmitting] = useState(false);

  async function submitBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!bookingHotel || !clientName.trim() || !clientContact.trim() || !bookingConsent) return;
    setBookingSubmitting(true);
    setBookingError('');
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: bookingHotel.id,
          hotel_name: bookingHotel.name,
          departure_city: departureCity,
          date_from: dateFrom,
          date_to: dateTo,
          guests,
          children: childrenCount,
          nights,
          currency,
          lang,
          consent_accepted: bookingConsent,
          website: bookingHoneypot,
          total_display: formatPrice(bookingHotel.base_price_night_rub * nights),
          client_name: clientName,
          client_contact: clientContact,
        }),
      });
      const data = (await res.json()) as { booking_id?: number; total_display?: string; error?: string };
      if (!res.ok) {
        setBookingError(data.error || t.bookingErrorGeneric);
        return;
      }
      if (data.booking_id) {
        setBookingId(data.booking_id);
        setBookingServerTotal(data.total_display || formatPrice(bookingHotel.base_price_night_rub * nights));
      }
    } catch {
      setBookingError(t.bookingErrorGeneric);
    } finally {
      setBookingSubmitting(false);
    }
  }

  // Чат-агент
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Привет! Я AI-консультант AERO // ROUTE. Учитываю вылеты из Кишинёва (RMO) и подбираю отели строго по базе. Напишите запрос или нажмите на быстрый вариант:',
      followUps: [
        '🏖️ Турция до 150м · песок · топ еда',
        '⭐ Лучшие отели в Египте',
        '🤫 Где тише всего на Мальдивах?',
        '🛂 Куда без визы до €1500?',
      ],
    },
  ]);

  const filteredCountries = useMemo(() => {
    if (selectedRegion === 'Все') return countries;
    return countries.filter((c) => c.region === selectedRegion);
  }, [countries, selectedRegion]);

  const activeCountryInfo = useMemo(
    () => countries.find((c) => c.name === selectedCountry) ?? null,
    [countries, selectedCountry]
  );

  const comparedHotels = useMemo(
    () => hotels.filter((h) => compareIds.includes(h.id)),
    [hotels, compareIds]
  );

  const [translatingHotel, setTranslatingHotel] = useState(false);

  async function openHotelDetails(hotel: Hotel) {
    setDetailHotel(hotel);
    setShowFullInfo(false);
  }

  useEffect(() => {
    if (!detailHotel) return;
    const hasCyrillic = (s: string) => /[а-яА-ЯёЁ]/.test(s);
    const needsTx = (txt: string | null | undefined) => {
      if (!txt?.trim()) return false;
      if (lang === 'ru') return !hasCyrillic(txt);
      if (lang === 'en') return hasCyrillic(txt);
      return true;
    };

    const hasDesc =
      lang === 'ru'
        ? Boolean(detailHotel.full_description_ru) || !needsTx(detailHotel.full_description)
        : lang === 'ro'
          ? Boolean(detailHotel.full_description_ro)
          : Boolean(detailHotel.full_description_en) || !needsTx(detailHotel.full_description);
    const hasPitch =
      lang === 'ru'
        ? Boolean(detailHotel.pitch_ru) || !needsTx(detailHotel.agent_summary.pitch)
        : lang === 'ro'
          ? Boolean(detailHotel.pitch_ro)
          : Boolean(detailHotel.pitch_en) || !needsTx(detailHotel.agent_summary.pitch);

    const needsDesc = Boolean(detailHotel.full_description) && !hasDesc;
    const needsPitch = Boolean(detailHotel.agent_summary.pitch) && !hasPitch;
    if (!needsDesc && !needsPitch) return;

    let cancelled = false;
    setTranslatingHotel(true);
    fetch(`/api/hotels/${detailHotel.id}/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { pitch?: string; full_description?: string } | null) => {
        if (cancelled || !data) return;
        const patch: Partial<Hotel> =
          lang === 'ru'
            ? { pitch_ru: data.pitch ?? detailHotel.pitch_ru, full_description_ru: data.full_description ?? detailHotel.full_description_ru }
            : lang === 'ro'
              ? { pitch_ro: data.pitch ?? detailHotel.pitch_ro, full_description_ro: data.full_description ?? detailHotel.full_description_ro }
              : { pitch_en: data.pitch ?? detailHotel.pitch_en, full_description_en: data.full_description ?? detailHotel.full_description_en };
        setDetailHotel((prev) => (prev && prev.id === detailHotel.id ? { ...prev, ...patch } : prev));
        setHotels((prev) => prev.map((h) => (h.id === detailHotel.id ? { ...h, ...patch } : h)));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setTranslatingHotel(false);
      });

    return () => {
      cancelled = true;
    };
  }, [detailHotel?.id, lang]);

  const requestedTranslationsRef = useRef<Set<string>>(new Set());

  // Автоперевод кратких описаний (pitch) для видимых карточек отелей (включая EN -> RU)
  const pagedHotelIds = useMemo(() => {
    const filtered = hotels.filter((h) =>
      !hotelQuery.trim()
        ? true
        : h.name.toLowerCase().includes(hotelQuery.trim().toLowerCase()) ||
          h.city.toLowerCase().includes(hotelQuery.trim().toLowerCase())
    );
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    return filtered
      .slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
      .map((h) => h.id)
      .join(',');
  }, [hotels.length, hotelQuery, page]);

  useEffect(() => {
    if (!pagedHotelIds) return;
    const ids = pagedHotelIds.split(',').map(Number);
    const hasCyrillic = (s: string) => /[а-яА-ЯёЁ]/.test(s);

    const missingIds = hotels
      .filter((h) => ids.includes(h.id))
      .filter((h) => {
        const reqKey = `${h.id}_${lang}`;
        if (requestedTranslationsRef.current.has(reqKey)) return false;
        const pitch = h.agent_summary?.pitch?.trim();
        if (!pitch) return false;
        if (lang === 'ru') return !h.pitch_ru && !hasCyrillic(pitch);
        if (lang === 'en') return !h.pitch_en && hasCyrillic(pitch);
        return !h.pitch_ro;
      })
      .map((h) => h.id);

    if (missingIds.length === 0) return;

    // Сразу маркируем как запрошенные во избежание повторных и циклических вызовов
    missingIds.forEach((id) => requestedTranslationsRef.current.add(`${id}_${lang}`));

    let cancelled = false;
    fetch('/api/hotels/translate-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: missingIds, lang }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { translations?: Record<number, string> } | null) => {
        if (cancelled || !data?.translations) return;
        const map = data.translations;
        setHotels((prev) =>
          prev.map((h) => {
            const tr = map[h.id];
            if (!tr) return h;
            if (lang === 'ru') return { ...h, pitch_ru: tr };
            return lang === 'ro' ? { ...h, pitch_ro: tr } : { ...h, pitch_en: tr };
          })
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [pagedHotelIds, lang]);

  async function fetchHotels(overrides?: Partial<HotelSearchParams>) {
    setLoadingHotels(true);
    try {
      const sp = new URLSearchParams();
      const country = overrides?.country !== undefined ? overrides.country : selectedCountry;
      const vibe = overrides?.vibe !== undefined ? overrides.vibe : selectedVibe;
      const q = overrides?.q !== undefined ? overrides.q : hotelQuery;
      const sort = overrides?.sort_by ?? sortBy;
      const dir = overrides?.sort_dir ?? sortDir;
      const minScore = overrides?.min_score !== undefined ? overrides.min_score : presetTop9 ? 9.0 : undefined;
      const maxSea =
        overrides?.max_sea_distance_m !== undefined
          ? overrides.max_sea_distance_m
          : presetSea100
            ? 100
            : undefined;
      const nearEvents = overrides?.near_events !== undefined ? overrides.near_events : presetNearEvents;
      const noVisa = overrides?.no_visa !== undefined ? overrides.no_visa : presetNoVisa;
      const minFood = 'min_food_score' in (overrides ?? {}) ? overrides?.min_food_score : minFoodFilter;
      const heatedPool = overrides?.has_heated_pool !== undefined ? overrides.has_heated_pool : heatedPoolFilter;
      const df = overrides?.date_from !== undefined ? overrides.date_from : dateFrom;
      const dt = overrides?.date_to !== undefined ? overrides.date_to : dateTo;

      if (q) sp.set('q', q);
      if (country) sp.set('country', country);
      if (vibe) sp.set('vibe', vibe);
      if (sort) sp.set('sort_by', sort);
      if (dir) sp.set('sort_dir', dir);
      if (minScore !== undefined) sp.set('min_score', String(minScore));
      if (maxSea !== undefined) sp.set('max_sea_distance_m', String(maxSea));
      if (nearEvents) sp.set('near_events', 'true');
      if (noVisa) sp.set('no_visa', 'true');
      if (minFood !== undefined) sp.set('min_food_score', String(minFood));
      if (heatedPool) sp.set('has_heated_pool', 'true');
      if (df) sp.set('date_from', df);
      if (dt) sp.set('date_to', dt);
      sp.set('limit', '5000');

      const [res, evRes] = await Promise.all([
        fetch(`/api/hotels?${sp.toString()}`),
        fetch(
          `/api/events?${new URLSearchParams({
            ...(df ? { date_from: df } : {}),
            ...(dt ? { date_to: dt } : {}),
          }).toString()}`
        ),
      ]);
      const data = (await res.json()) as { hotels: Hotel[] };
      setHotels(data.hotels);
      if (evRes.ok) {
        const evData = (await evRes.json()) as { events: CityEvent[] };
        setEvents(evData.events);
      }
      setPage(1);
    } finally {
      setLoadingHotels(false);
    }
  }

  function applyStoryFilter(story: StoryRecord) {
    const activeSlide = story.slides[activeSlideIdx] ?? story.slides[0];
    const f = activeSlide?.filter || story.filter || {};
    const nextCountry = f.country ?? '';
    const nextTop9 = Boolean(f.min_score && f.min_score >= 9);
    const nextSea = Boolean(f.max_sea_distance_m && f.max_sea_distance_m <= 100);
    const nextEvents = Boolean(f.near_events);
    const nextNoVisa = Boolean(f.no_visa);
    const nextMinFood = f.min_food_score;
    const nextHeated = Boolean(f.has_heated_pool);
    const nextSort = f.sort_by ?? 'overall_score';
    const nextDir = f.sort_dir ?? 'desc';

    setSelectedCountry(nextCountry);
    setPresetTop9(nextTop9);
    setPresetSea100(nextSea);
    setPresetNearEvents(nextEvents);
    setPresetNoVisa(nextNoVisa);
    setMinFoodFilter(nextMinFood);
    setHeatedPoolFilter(nextHeated);
    setSortBy(nextSort);
    setSortDir(nextDir);
    setViewedStoryIds((prev) => (prev.includes(story.id) ? prev : [...prev, story.id]));
    setActiveStory(null);

    fetchHotels({
      country: nextCountry,
      min_score: nextTop9 ? 9.0 : undefined,
      max_sea_distance_m: nextSea ? 100 : undefined,
      near_events: nextEvents,
      no_visa: nextNoVisa,
      min_food_score: nextMinFood,
      has_heated_pool: nextHeated,
      sort_by: nextSort,
      sort_dir: nextDir,
    });
    document.getElementById('hotels')?.scrollIntoView({ behavior: 'smooth' });
  }

  async function sendChat(text: string) {
    const trimmed = text.trim();
    if (!trimmed || chatLoading) return;

    const lastWithHotels = [...messages]
      .reverse()
      .find((m) => m.role === 'assistant' && m.appliedFilters);

    const excludeHotelIds = Array.from(
      new Set(messages.flatMap((m) => m.hotels?.map((h) => h.id) ?? []))
    );

    const slimPrevHotels = !chatSessionId
      ? lastWithHotels?.hotels?.slice(0, 20).map((h) => ({ id: h.id }))
      : undefined;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setChatInput('');
    setChatLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          session_id: chatSessionId || undefined,
          context: {
            session_id: chatSessionId || undefined,
            previous_filters: !chatSessionId ? lastWithHotels?.appliedFilters : undefined,
            previous_hotels: slimPrevHotels,
            exclude_hotel_ids: !chatSessionId ? excludeHotelIds.slice(-100) : undefined,
            selected_country: selectedCountry || undefined,
            departure_city: departureCity,
            date_from: dateFrom || undefined,
            date_to: dateTo || undefined,
            adults: guests,
            children: childrenCount,
            nights,
            default_currency: currency,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<AgentResponse>;
      if (data.session_id) {
        setChatSessionId(data.session_id);
      }
      const botMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: data.reply || t.chatErrorFallback,
        hotels: Array.isArray(data.hotels) ? data.hotels : [],
        events: Array.isArray(data.events) ? data.events : undefined,
        toolsUsed: Array.isArray(data.tools_used) ? data.tools_used : undefined,
        followUps: Array.isArray(data.follow_up_questions) ? data.follow_up_questions : undefined,
        appliedFilters: data.applied_filters,
        displayCurrency: data.display_currency,
      };
      setMessages((prev) => [...prev, botMsg]);

      if (res.ok && data.booking_hotel_id && Array.isArray(data.hotels) && data.hotels.length > 0) {
        const target = data.hotels.find((h) => h.id === data.booking_hotel_id) || data.hotels[0];
        setBookingHotel(target);
        setBookingId(null);
        setBookingOpen(true);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: `a-err-${Date.now()}`, role: 'assistant', text: t.chatErrorFallback },
      ]);
    } finally {
      setChatLoading(false);
    }
  }

  function toggleCompare(id: number) {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  }

  return (
    <div style={{ overflowX: 'clip' }} className="min-h-screen bg-[#F4F6F9] text-[#0F1419] pb-20 md:pb-8">
      {/* Темная контрастная шапка */}
      <header className="sticky top-0 z-30 bg-[#0F1419] text-white border-b border-white/10">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <div className="flex items-center gap-2 min-w-0">
            <Compass className="h-5 w-5 shrink-0 text-[#007A87]" />
            <span className="font-mono text-xs sm:text-sm font-bold tracking-[0.16em] sm:tracking-[0.2em] truncate">
              AERO // ROUTE
            </span>
          </div>

          <nav className="hidden items-center gap-6 text-xs font-medium text-white/75 md:flex">
            <a href="#search" className="hover:text-white transition-colors">{t.navSearch}</a>
            <a href="#countries" className="hover:text-white transition-colors">{t.navCountries}</a>
            <a href="#hotels" className="hover:text-white transition-colors">{t.navHotels}</a>
            <a href="/ratings" className="hover:text-white transition-colors text-[#D96B27]">
              {lang === 'ru' ? 'Оценки' : lang === 'ro' ? 'Note' : 'Ratings'}
            </a>
          </nav>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <div className="flex items-center rounded-full border border-white/15 bg-[#161B22] p-0.5 text-[11px] font-semibold">
              {(['ru', 'ro', 'en'] as const).map((l) => (
                <button
                  key={l}
                  onClick={() => {
                    setLang(l);
                    document.documentElement.lang = l;
                    if (departureCity.includes('RMO')) {
                      setDepartureCity(l === 'ru' ? 'Кишинёв (RMO)' : l === 'ro' ? 'Chișinău (RMO)' : 'Chisinau (RMO)');
                    }
                  }}
                  className={`rounded-full px-2 py-1 uppercase transition-colors ${
                    lang === l ? 'bg-[#D96B27] text-white' : 'text-white/65 hover:text-white'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
            <div className="flex items-center rounded-full border border-white/15 bg-[#161B22] p-0.5 text-[11px] font-semibold">
              {(['MDL', 'USD', 'EUR'] as const).map((cur) => (
                <button
                  key={cur}
                  onClick={() => setCurrency(cur)}
                  className={`rounded-full px-2.5 py-1 transition-colors ${
                    currency === cur ? 'bg-[#007A87] text-white' : 'text-white/65 hover:text-white'
                  }`}
                >
                  {cur === 'MDL' ? 'MDL' : cur === 'USD' ? '$' : '€'}
                </button>
              ))}
            </div>
            <button
              onClick={() => setChatOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#007A87] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#006470] transition-colors"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {t.aiChatBtn}
            </button>
          </div>
        </div>
      </header>

      {/* Блок «Stories» (~96px): динамические кружочки из админки в стиле Instagram / Telegram */}
      {stories.length > 0 && (
        <section className="bg-[#0F1419] border-b border-white/10 text-white">
          <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6">
            <div
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              className="flex items-start justify-start sm:justify-center gap-4 sm:gap-6 overflow-x-auto no-scrollbar snap-x"
            >
              {stories.map((story) => {
                const seen = viewedStoryIds.includes(story.id);
                const label = story.ring_title[lang] || story.ring_title.ru;
                return (
                  <button
                    key={story.id}
                    onClick={() => {
                      setViewedStoryIds((prev) => (prev.includes(story.id) ? prev : [...prev, story.id]));
                      setActiveSlideIdx(0);
                      setActiveStory(story);
                    }}
                    className="group snap-start shrink-0 flex flex-col items-center gap-1 w-20 text-center"
                  >
                    <div
                      style={{
                        width: 60,
                        height: 60,
                        padding: 2.5,
                        borderRadius: '9999px',
                        background: getStoryRingGradient(story.ring_accent, seen),
                      }}
                      className="shrink-0 overflow-hidden transition-transform duration-200 group-hover:scale-105"
                    >
                      <img
                        src={story.ring_image_url}
                        alt={label}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          borderRadius: '9999px',
                          border: '2px solid #0F1419',
                          display: 'block',
                        }}
                      />
                    </div>
                    <span className="text-[11px] font-medium text-white/90 leading-tight line-clamp-2 group-hover:text-white">
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Компактный премиальный пульт поиска */}
      <section
        id="search"
        style={{
          backgroundImage:
            'linear-gradient(to bottom, rgba(15,20,25,0.82), rgba(15,20,25,0.72), rgba(15,20,25,1)), url(https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1600&q=80)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
        className="relative bg-[#0F1419] text-white px-4 pt-5 pb-7 sm:px-6"
      >
        <div className="relative mx-auto max-w-7xl space-y-4">
          <div className="max-w-2xl space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D96B27] px-3 py-1 text-[11px] font-semibold text-white shadow-sm">
              <Sparkles className="h-3 w-3" /> {t.heroBadge}
            </span>
            <h1 className="text-2xl font-bold tracking-tight sm:text-4xl leading-tight">
              {t.heroTitle}
            </h1>
            <p className="text-xs text-white/80 sm:text-sm">
              {t.heroSubtitle}
            </p>
          </div>

          {/* Пульт быстрого поиска */}
          <div className="rounded-2xl bg-[#161B22] border border-white/10 p-3.5 sm:p-4 space-y-3 shadow-xl">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6 items-end">
              <div ref={countryPickerRef} className="min-w-0 relative">
                <label className="block text-[10px] uppercase tracking-wider text-white/50 mb-1">
                  {t.countryLabel}
                </label>
                <button
                  type="button"
                  onClick={() => setCountryDropdownOpen((v) => !v)}
                  className="w-full min-w-0 rounded-xl bg-[#0F1419] border border-white/15 px-3 py-2.5 text-sm text-white outline-none focus:border-[#007A87] flex items-center justify-between gap-2 text-left"
                >
                  <span className="truncate">
                    {selectedCountry ? translateCountry(selectedCountry, lang) : t.allCountries}
                  </span>
                  <span className="shrink-0 text-xs text-white/60">{countryDropdownOpen ? '▲' : '▼'}</span>
                </button>

                {countryDropdownOpen && (
                  <div
                    style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 40, marginTop: 6 }}
                    className="rounded-2xl bg-[#0F1419] border border-white/20 p-2.5 shadow-2xl space-y-2"
                  >
                    <input
                      autoFocus
                      value={countrySearch}
                      onChange={(e) => setCountrySearch(e.target.value)}
                      placeholder={
                        lang === 'ru'
                          ? 'Поиск страны...'
                          : lang === 'ro'
                            ? 'Caută țara...'
                            : 'Search country...'
                      }
                      className="w-full rounded-xl bg-[#161B22] border border-white/15 px-3 py-2 text-sm text-white placeholder:text-white/45 outline-none focus:border-[#007A87]"
                    />
                    <div style={{ maxHeight: 240, overflowY: 'auto' }} className="space-y-1 pr-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCountry('');
                          setCountrySearch('');
                          setCountryDropdownOpen(false);
                          fetchHotels({ country: '' });
                        }}
                        className={`w-full text-left rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                          !selectedCountry ? 'bg-[#007A87] text-white' : 'text-white/85 hover:bg-[#161B22]'
                        }`}
                      >
                        {t.allCountries}
                      </button>

                      {(['Europe', 'Middle East', 'Africa', 'Asia', 'Americas'] as const).map((regionKey) => {
                        const qLower = countrySearch.trim().toLowerCase();
                        const regionLabel = REGION_LABELS[lang][regionKey] ?? regionKey;
                        const groupCountries = countries.filter(
                          (c) =>
                            c.region === regionKey &&
                            (!qLower ||
                              c.name.toLowerCase().includes(qLower) ||
                              translateCountry(c.name, lang).toLowerCase().includes(qLower) ||
                              regionLabel.toLowerCase().includes(qLower))
                        );
                        if (groupCountries.length === 0) return null;
                        return (
                          <div key={regionKey} className="pt-1">
                            <div className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/45">
                              {regionLabel}
                            </div>
                            {groupCountries.map((c) => {
                              const active = selectedCountry === c.name;
                              return (
                                <button
                                  type="button"
                                  key={c.code}
                                  onClick={() => {
                                    setSelectedCountry(c.name);
                                    setCountrySearch('');
                                    setCountryDropdownOpen(false);
                                    fetchHotels({ country: c.name });
                                  }}
                                  className={`w-full text-left rounded-lg px-2.5 py-2 text-xs transition-colors ${
                                    active
                                      ? 'bg-[#007A87] text-white font-semibold'
                                      : 'text-white/90 hover:bg-[#161B22]'
                                  }`}
                                >
                                  {translateCountry(c.name, lang)}
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="min-w-0">
                <label className="block text-[10px] uppercase tracking-wider text-white/50 mb-1">
                  {t.fromLabel}
                </label>
                <input
                  list="departure-options"
                  value={departureCity}
                  onChange={(e) => setDepartureCity(e.target.value)}
                  className="w-full min-w-0 rounded-xl bg-[#0F1419] border border-white/15 px-3 py-2.5 text-sm text-white outline-none focus:border-[#007A87]"
                />
                <datalist id="departure-options">
                  <option value="Кишинёв (RMO)" />
                  <option value="Бухарест (OTP)" />
                  <option value="Яссы (IAS)" />
                </datalist>
              </div>

              <div className="min-w-0">
                <label className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-white/50 mb-1">
                  <Calendar className="h-3 w-3" /> {t.dateFromLabel}
                </label>
                <input
                  type="date"
                  min={todayIso}
                  value={dateFrom}
                  onChange={(e) => {
                    const nextFrom = e.target.value;
                    setDateFrom(nextFrom);
                    const nextTo = dateTo && dateTo < nextFrom ? nextFrom : dateTo;
                    if (nextTo !== dateTo) setDateTo(nextTo);
                    if (nextFrom && nextTo) {
                      const diff = Math.max(2, Math.round((new Date(nextTo).getTime() - new Date(nextFrom).getTime()) / 86_400_000));
                      setNights(Math.min(30, diff));
                    }
                    fetchHotels({ date_from: nextFrom, date_to: nextTo });
                  }}
                  style={{ colorScheme: 'dark' }}
                  className="w-full min-w-0 rounded-xl bg-[#0F1419] border border-white/15 px-3 py-2.5 text-sm text-white outline-none focus:border-[#007A87]"
                />
              </div>

              <div className="min-w-0">
                <label className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-white/50 mb-1">
                  <Calendar className="h-3 w-3" /> {t.dateToLabel}
                </label>
                <input
                  type="date"
                  min={dateFrom || todayIso}
                  value={dateTo}
                  onChange={(e) => {
                    const nextTo = e.target.value;
                    setDateTo(nextTo);
                    if (dateFrom && nextTo) {
                      const diff = Math.max(2, Math.round((new Date(nextTo).getTime() - new Date(dateFrom).getTime()) / 86_400_000));
                      setNights(Math.min(30, diff));
                    }
                    fetchHotels({ date_from: dateFrom, date_to: nextTo });
                  }}
                  style={{ colorScheme: 'dark' }}
                  className="w-full min-w-0 rounded-xl bg-[#0F1419] border border-white/15 px-3 py-2.5 text-sm text-white outline-none focus:border-[#007A87]"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[10px] uppercase tracking-wider text-white/50 mb-1">
                  {t.guestsNightsLabel}
                </label>
                <div className="flex gap-1.5 min-w-0">
                  <select
                    value={guests}
                    onChange={(e) => setGuests(Number(e.target.value))}
                    className="flex-1 min-w-0 rounded-xl bg-[#0F1419] border border-white/15 px-2 py-2.5 text-sm text-white outline-none focus:border-[#007A87]"
                  >
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>
                        {n} {t.adultsLabel}
                      </option>
                    ))}
                  </select>
                  <select
                    value={childrenCount}
                    onChange={(e) => setChildrenCount(Number(e.target.value))}
                    className="flex-1 min-w-0 rounded-xl bg-[#0F1419] border border-white/15 px-2 py-2.5 text-sm text-white outline-none focus:border-[#007A87]"
                  >
                    {[0, 1, 2, 3].map((c) => (
                      <option key={c} value={c}>
                        {c} {t.childrenLabel}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={nights}
                    onChange={(e) => setNights(Number(e.target.value) || 7)}
                    className="flex-1 min-w-0 rounded-xl bg-[#0F1419] border border-white/15 px-2 py-2.5 text-sm text-white text-center outline-none focus:border-[#007A87]"
                    title={lang === 'ru' ? 'Ночей' : lang === 'ro' ? 'Nopți' : 'Nights'}
                  />
                </div>
              </div>

              <div className="min-w-0">
                <button
                  onClick={async () => {
                    await fetchHotels();
                    document.getElementById('hotels')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#007A87] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#006470] transition-colors"
                >
                  <Search className="h-4 w-4" />
                  {t.findBtn}
                </button>
              </div>
            </div>

            {/* Горизонтальные чипы сценариев (Vibe) */}
            <div
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
            >
              {Object.entries(VIBE_LABELS[lang]).map(([id, label]) => {
                const active = selectedVibe === id;
                return (
                  <button
                    key={id}
                    onClick={() => {
                      const next = active ? '' : id;
                      setSelectedVibe(next);
                      fetchHotels({ vibe: next });
                    }}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#D96B27] text-white'
                        : 'bg-[#0F1419] text-white/75 border border-white/10 hover:border-white/30'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-8 min-w-0">
        {/* Горизонтальный «Радар вылетов из Кишинёва (RMO)» */}
        <section id="countries" className="space-y-3 min-w-0">
          <div className="space-y-2">
            <h2 className="text-lg font-semibold">{t.radarTitle}</h2>
            <div
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar"
            >
              {Object.entries(REGION_LABELS[lang]).map(([regKey, regLabel]) => (
                <button
                  key={regKey}
                  onClick={() => setSelectedRegion(regKey)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    selectedRegion === regKey
                      ? 'bg-[#0F1419] text-white'
                      : 'bg-white border border-[#0F1419]/10 text-[#0F1419]/70'
                  }`}
                >
                  {regLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-2 snap-x">
            {filteredCountries.map((c) => {
              const isSelected = selectedCountry === c.name;
              const img = COUNTRY_IMAGES[c.name] || DEFAULT_TRAVEL_IMG;
              const evCount = events.filter((e) => e.country === c.name).length;
              const isVisaFree = c.visa_info.toLowerCase().includes('без виз');
              return (
                <button
                  key={c.code}
                  onClick={() => {
                    const next = isSelected ? '' : c.name;
                    setSelectedCountry(next);
                    fetchHotels({ country: next });
                  }}
                  style={{
                    backgroundImage: `linear-gradient(to top, rgba(0,0,0,0.88), rgba(0,0,0,0.34), rgba(0,0,0,0.12)), url(${img})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                  className={`block snap-start shrink-0 w-64 h-40 overflow-hidden text-left rounded-2xl border transition-all ${
                    isSelected
                      ? 'border-[#007A87] ring-2 ring-[#007A87] shadow-lg'
                      : 'border-[#0F1419]/10 hover:shadow-md'
                  }`}
                >
                  <div className="flex h-full flex-col justify-between p-3.5 text-white">
                    <div className="flex items-center justify-between gap-1">
                      <span className="rounded-full bg-white/20 backdrop-blur-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider truncate">
                        {isVisaFree ? (lang === 'ru' ? 'Без визы' : lang === 'ro' ? 'Fără viză' : 'Visa-free') : REGION_LABELS[lang][c.region] ?? c.region}
                      </span>
                      <span className="shrink-0 rounded-full bg-[#D96B27] px-2.5 py-0.5 text-[11px] font-bold">
                        {lang === 'ru' ? 'от ' : lang === 'ro' ? 'de la ' : 'from '}{formatPrice(c.avg_price_per_week_rub)}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <div className="text-lg font-bold truncate">{translateCountry(c.name, lang)}</div>
                        {evCount > 0 && (
                          <span className="shrink-0 rounded-full bg-[#007A87] px-2 py-0.5 text-[10px] font-semibold text-white">
                            🎵 {evCount} {t.eventsBadge}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-white/80 truncate">
                        ✈ RMO ~{c.avg_flight_hours} {lang === 'ru' ? 'ч' : lang === 'ro' ? 'ore' : 'h'} · {localizeText(c.best_season, lang)}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {activeCountryInfo && (
            <div className="rounded-2xl border border-[#007A87]/30 bg-white p-4 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <b className="text-sm">{translateCountry(activeCountryInfo.name, lang)}:</b>{' '}
                {localizeText(activeCountryInfo.visa_info, lang)} ·{' '}
                {lang === 'ru' ? 'Сезон:' : lang === 'ro' ? 'Sezon:' : 'Season:'}{' '}
                <b>{localizeText(activeCountryInfo.best_season, lang)}</b>
              </div>
              <button
                onClick={() => {
                  setSelectedCountry('');
                  fetchHotels({ country: '' });
                }}
                className="text-[#D96B27] font-semibold"
              >
                {lang === 'ru' ? 'Сбросить страну' : lang === 'ro' ? 'Resetează țara' : 'Reset country'}
              </button>
            </div>
          )}
        </section>

        {/* База отелей */}
        <section id="hotels" className="space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <span>{t.hotelsTitle} {selectedCountry ? `· ${translateCountry(selectedCountry, lang)}` : ''}</span>
                <span className="text-xs font-normal rounded-full bg-[#0F1419]/5 border border-[#0F1419]/10 px-2.5 py-0.5 text-[#0F1419]/60">
                  {hotels.length} {lang === 'ru' ? 'отелей' : lang === 'ro' ? 'hoteluri' : 'hotels'}
                </span>
              </h2>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto min-w-0">
              <input
                value={hotelQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setHotelQuery(val);
                  setPage(1);
                  fetchHotels({ q: val });
                }}
                placeholder={lang === 'ru' ? 'Поиск по названию...' : lang === 'ro' ? 'Caută hotel...' : 'Search hotel...'}
                className="flex-1 min-w-0 w-full sm:w-52 rounded-xl border border-[#0F1419]/15 bg-white px-3 py-1.5 text-xs outline-none focus:border-[#007A87]"
              />
              <div className="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-0">
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[#0F1419]/50" />
                <select
                  value={`${sortBy}:${sortDir}`}
                  onChange={(e) => {
                    const [nextBy, nextDir] = e.target.value.split(':') as [
                      NonNullable<HotelSearchParams['sort_by']>,
                      'asc' | 'desc',
                    ];
                    setSortBy(nextBy);
                    setSortDir(nextDir);
                    fetchHotels({ sort_by: nextBy, sort_dir: nextDir });
                  }}
                  className="w-full min-w-0 rounded-xl border border-[#0F1419]/15 bg-white px-3 py-1.5 text-xs font-medium outline-none focus:border-[#007A87]"
                >
                <option value="overall_score:desc">{t.sortRatingDesc}</option>
                <option value="overall_score:asc">{t.sortRatingAsc}</option>
                <option value="base_price_night_rub:asc">{t.sortPriceAsc}</option>
                <option value="base_price_night_rub:desc">{t.sortPriceDesc}</option>
                <option value="event_distance_km:asc">{t.sortEvents}</option>
                <option value="total_reviews:desc">{t.sortReviews}</option>
                <option value="food_score:desc">{t.sortFood}</option>
                <option value="beach_score:desc">{t.sortBeach}</option>
                <option value="sea_distance_m:asc">{t.sortSea}</option>
                <option value="quiet_score:desc">{t.sortQuiet}</option>
              </select>
              </div>
            </div>
          </div>

          {/* Умные пресеты-сценарии (One-Tap Presets) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              onClick={() => {
                const next = !presetTop9;
                setPresetTop9(next);
                fetchHotels({ min_score: next ? 9.0 : undefined });
              }}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium border transition-colors ${
                presetTop9
                  ? 'bg-[#D96B27] border-[#D96B27] text-white'
                  : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
              }`}
            >
              ★ {t.presetTop9}
            </button>
            <button
              onClick={() => {
                const next = !presetSea100;
                setPresetSea100(next);
                fetchHotels({ max_sea_distance_m: next ? 100 : undefined });
              }}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium border transition-colors ${
                presetSea100
                  ? 'bg-[#007A87] border-[#007A87] text-white'
                  : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
              }`}
            >
              🌊 {t.presetSea100}
            </button>
            <button
              onClick={() => {
                const isHistory = sortBy === 'history_distance_km';
                const nextBy = isHistory ? 'overall_score' : 'history_distance_km';
                const nextDir = isHistory ? 'desc' : 'asc';
                setSortBy(nextBy);
                setSortDir(nextDir);
                fetchHotels({ sort_by: nextBy, sort_dir: nextDir });
              }}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium border transition-colors ${
                sortBy === 'history_distance_km'
                  ? 'bg-[#0F1419] border-[#0F1419] text-white'
                  : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
              }`}
            >
              🏛️ {t.presetCenter}
            </button>
            <button
              onClick={() => {
                const next = !presetNearEvents;
                setPresetNearEvents(next);
                const nextBy = next ? 'event_distance_km' : 'overall_score';
                const nextDir = next ? 'asc' : 'desc';
                setSortBy(nextBy);
                setSortDir(nextDir);
                fetchHotels({ near_events: next, sort_by: nextBy, sort_dir: nextDir });
              }}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium border transition-colors ${
                presetNearEvents
                  ? 'bg-[#007A87] border-[#007A87] text-white'
                  : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
              }`}
            >
              🎵 {t.presetEvents} ({events.length})
            </button>
            <button
              onClick={() => {
                const next = !presetNoVisa;
                setPresetNoVisa(next);
                fetchHotels({ no_visa: next });
              }}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium border transition-colors ${
                presetNoVisa
                  ? 'bg-[#007A87] border-[#007A87] text-white'
                  : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
              }`}
            >
              🛂 {t.presetNoVisa}
            </button>
            <button
              onClick={() => {
                const next = !heatedPoolFilter;
                setHeatedPoolFilter(next);
                fetchHotels({ has_heated_pool: next });
              }}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium border transition-colors ${
                heatedPoolFilter
                  ? 'bg-[#D96B27] border-[#D96B27] text-white'
                  : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
              }`}
            >
              🏊 {t.presetHeatedPool}
            </button>
            <button
              onClick={() => {
                const next = minFoodFilter === 9.5 ? undefined : 9.5;
                setMinFoodFilter(next);
                fetchHotels({ min_food_score: next });
              }}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium border transition-colors ${
                minFoodFilter === 9.5
                  ? 'bg-[#D96B27] border-[#D96B27] text-white'
                  : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
              }`}
            >
              🍽️ {t.presetFood95}
            </button>
          </div>

          {/* Контекстная плашка перехода в AI-чат */}
          <div className="rounded-2xl bg-[#0F1419] text-white p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold flex items-center gap-1.5 text-[#D96B27]">
                <Sparkles className="h-3.5 w-3.5" /> {t.chatBannerTitle}
              </div>
              <div className="text-[11px] text-white/75">{t.chatBannerSub}</div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                lang === 'ru'
                  ? 'Барселона или Милан 9.0+ рядом с концертами'
                  : lang === 'ro'
                    ? 'Barcelona sau Milano 9.0+ lângă concerte'
                    : 'Barcelona or Milan 9.0+ near concerts',
                lang === 'ru' ? 'Тунис цена до 2000$' : 'Tunisia under $2000',
              ].map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => {
                    setChatOpen(true);
                    sendChat(prompt);
                  }}
                  className="rounded-full bg-[#161B22] border border-white/15 px-3 py-1 text-[11px] text-white/90 hover:border-[#007A87] transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          {loadingHotels ? (
            <div className="py-10 text-center text-sm text-[#0F1419]/60">Загрузка отелей...</div>
          ) : (() => {
            const filtered = hotels.filter((h) =>
              !hotelQuery.trim()
                ? true
                : h.name.toLowerCase().includes(hotelQuery.trim().toLowerCase()) ||
                  h.city.toLowerCase().includes(hotelQuery.trim().toLowerCase())
            );
            const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
            const safePage = Math.min(page, totalPages);
            const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

            return (
              <>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {paged.map((h) => {
                const inCompare = compareIds.includes(h.id);
                return (
                  <article
                    key={h.id}
                    className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#0F1419]/10 bg-white shadow-sm hover:border-[#007A87]/40 transition-colors"
                  >
                    <div
                      onClick={() => openHotelDetails(h)}
                      className="h-36 w-full cursor-pointer overflow-hidden bg-[#F4F6F9]"
                    >
                      <img
                        src={getHotelImageSrc(h)}
                        alt={h.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                        onError={(e) => handleHotelImageError(e, h.country)}
                      />
                    </div>
                    <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-[11px] font-medium text-[#007A87]">
                            <MapPin className="h-3 w-3 shrink-0" />
                            <span className="truncate">{translateCountry(h.country, lang)}, {localizeText(h.city, lang)}</span>
                            <span className="shrink-0 text-[#D96B27] font-semibold">· {h.stars}★</span>
                          </div>
                          <h3
                            onClick={() => openHotelDetails(h)}
                            className="text-base font-semibold mt-0.5 cursor-pointer hover:text-[#007A87] line-clamp-1"
                          >
                            {h.name}
                          </h3>
                        </div>
                        {h.needs_rescore === 1 || (!h.google_score && !h.tripadvisor_score && !h.tophotels_score) ? (
                          <span
                            title={t.ratingPending}
                            className="shrink-0 rounded-lg bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1"
                          >
                            <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
                            {t.statusNeedsRescore}
                          </span>
                        ) : (
                          <div className="shrink-0 text-right">
                            <span
                              title={t.avgRatingNote}
                              className="rounded-lg bg-[#D96B27] px-2 py-0.5 text-xs font-bold text-white inline-flex items-center gap-1"
                            >
                              <span>★</span>
                              <span>{(h.final_score_10 ?? h.overall_score).toFixed(1)}</span>
                              <span className="text-[10px] font-normal opacity-80">/10</span>
                            </span>
                            {Number(h.total_reviews || 0) > 0 && (
                              <div className="text-[10px] text-[#0F1419]/55 mt-0.5">
                                {Number(h.total_reviews).toLocaleString('ru-RU')} {t.reviewsWord}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {h.nearest_event && (
                        <div className="rounded-lg bg-[#007A87]/10 border border-[#007A87]/25 px-2.5 py-1 text-[11px] text-[#0F1419] flex items-center justify-between gap-2">
                          <span className="truncate font-medium">
                            🎵 {h.nearest_event.title}
                          </span>
                          <span className="shrink-0 font-bold text-[#007A87]">
                            {h.nearest_event_distance_km} {lang === 'en' ? 'km' : 'км'}
                          </span>
                        </div>
                      )}

                      {/* Оценки и ссылки на 3 площадки */}
                      <div className="flex flex-wrap gap-1.5 text-[10px] font-medium">
                        <a
                          href={formatSourceUrl(h, 'tophotels')}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-md bg-[#F4F6F9] px-2 py-0.5 text-[#0F1419]/80 hover:bg-[#007A87]/15 hover:text-[#007A87] transition-colors"
                        >
                          TopHotels: <b>{h.tophotels_score ? h.tophotels_score.toFixed(1) : '—'}</b> ↗
                        </a>
                        <a
                          href={formatSourceUrl(h, 'tripadvisor')}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-md bg-[#F4F6F9] px-2 py-0.5 text-[#0F1419]/80 hover:bg-[#007A87]/15 hover:text-[#007A87] transition-colors"
                        >
                          TripAdvisor: <b>{h.tripadvisor_score ? h.tripadvisor_score.toFixed(1) : '—'}</b> ↗
                        </a>
                        <a
                          href={formatSourceUrl(h, 'google')}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-md bg-[#F4F6F9] px-2 py-0.5 text-[#0F1419]/80 hover:bg-[#007A87]/15 hover:text-[#007A87] transition-colors"
                        >
                          Google: <b>{h.google_score ? h.google_score.toFixed(1) : '—'}</b> ↗
                        </a>
                      </div>

                      <p className="text-xs text-[#0F1419]/70 line-clamp-2">
                        {lang === 'ru'
                          ? h.pitch_ru || h.agent_summary.pitch
                          : lang === 'ro'
                            ? h.pitch_ro || localizeText(h.agent_summary.pitch, lang)
                            : h.pitch_en || localizeText(h.agent_summary.pitch, lang)}
                      </p>

                      {/* Компактные метрики */}
                      <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                        <div className="rounded-lg bg-[#F4F6F9] px-2 py-1">
                          <div className="text-[#0F1419]/50 flex items-center gap-0.5"><Utensils className="h-2.5 w-2.5" /> {t.food}</div>
                          <div className="font-semibold">{fmtMetric(h, h.food_score)}</div>
                        </div>
                        <div className="rounded-lg bg-[#F4F6F9] px-2 py-1">
                          <div className="text-[#0F1419]/50 flex items-center gap-0.5"><Waves className="h-2.5 w-2.5" /> {t.beach}</div>
                          <div className="font-semibold">{fmtMetric(h, h.beach_score)}</div>
                        </div>
                        <div className="rounded-lg bg-[#F4F6F9] px-2 py-1">
                          <div className="text-[#0F1419]/50 flex items-center gap-0.5"><Volume2 className="h-2.5 w-2.5" /> {t.quiet}</div>
                          <div className="font-semibold">{fmtMetric(h, h.quiet_score)}</div>
                        </div>
                        <div className="rounded-lg bg-[#F4F6F9] px-2 py-1">
                          <div className="text-[#0F1419]/50 flex items-center gap-0.5"><Landmark className="h-2.5 w-2.5" /> {t.sea}</div>
                          <div className="font-semibold">{fmtSeaDist(h)}</div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-[#0F1419]/5 pt-3">
                      <div>
                        <div className="text-sm font-bold text-[#0F1419]">
                          {formatPrice(h.base_price_night_rub * nights)}
                        </div>
                        <div className="text-[10px] text-[#0F1419]/50">
                          {t.forNights.replace('{n}', String(nights))} · {t.fxRateNote.replace('{date}', fxRates.updatedAt)}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => toggleCompare(h.id)}
                          className={`rounded-full p-2 border transition-colors ${
                            inCompare ? 'border-[#007A87] bg-[#007A87]/10 text-[#007A87]' : 'border-[#0F1419]/15 text-[#0F1419]/60'
                          }`}
                          title="Сравнить"
                        >
                          <Scale className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => openHotelDetails(h)}
                          className="rounded-full border border-[#0F1419]/15 px-3 py-1.5 text-xs font-medium hover:border-[#007A87]"
                        >
                          {t.detailsBtn}
                        </button>
                        <button
                          onClick={() => {
                            setBookingHotel(h);
                            setBookingId(null);
                            setBookingOpen(true);
                          }}
                          className="rounded-full bg-[#0F1419] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#D96B27] transition-colors"
                        >
                          {t.tourBtn}
                        </button>
                      </div>
                    </div>
                    </div>
                  </article>
                );
                  })}
                </div>

                {totalPages > 1 && (
                  <div className="flex flex-col items-center gap-3 pt-6 pb-2">
                    <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
                      <button
                        disabled={safePage <= 1}
                        onClick={() => {
                          setPage(safePage - 1);
                          document.getElementById('hotels')?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="flex items-center gap-1 rounded-xl border border-[#0F1419]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F1419]/80 transition-colors disabled:opacity-30 disabled:pointer-events-none hover:border-[#007A87] hover:text-[#007A87]"
                      >
                        ← <span className="hidden sm:inline">{lang === 'ru' ? 'Назад' : lang === 'ro' ? 'Înapoi' : 'Prev'}</span>
                      </button>

                      {getPageItems(safePage, totalPages).map((item, idx) => {
                        if (item === 'ellipsis') {
                          return (
                            <span key={`el-${idx}`} className="px-1 text-xs font-bold text-[#0F1419]/35 select-none">
                              …
                            </span>
                          );
                        }
                        const isActive = item === safePage;
                        return (
                          <button
                            key={item}
                            onClick={() => {
                              setPage(item);
                              document.getElementById('hotels')?.scrollIntoView({ behavior: 'smooth' });
                            }}
                            className={`min-w-8 h-8 rounded-xl px-2.5 text-xs font-bold transition-all ${
                              isActive
                                ? 'bg-[#007A87] text-white shadow-sm scale-105'
                                : 'border border-[#0F1419]/15 bg-white text-[#0F1419]/75 hover:border-[#007A87] hover:text-[#007A87] hover:bg-[#007A87]/5'
                            }`}
                          >
                            {item}
                          </button>
                        );
                      })}

                      <button
                        disabled={safePage >= totalPages}
                        onClick={() => {
                          setPage(safePage + 1);
                          document.getElementById('hotels')?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="flex items-center gap-1 rounded-xl border border-[#0F1419]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F1419]/80 transition-colors disabled:opacity-30 disabled:pointer-events-none hover:border-[#007A87] hover:text-[#007A87]"
                      >
                        <span className="hidden sm:inline">{lang === 'ru' ? 'Вперед' : lang === 'ro' ? 'Înainte' : 'Next'}</span> →
                      </button>
                    </div>

                    <div className="text-[11px] text-[#0F1419]/55 font-medium">
                      {lang === 'ru'
                        ? `Страница ${safePage} из ${totalPages}`
                        : lang === 'ro'
                          ? `Pagina ${safePage} din ${totalPages}`
                          : `Page ${safePage} of ${totalPages}`}
                    </div>
                  </div>
                )}
              </>
            );
          })()}

          {comparedHotels.length > 0 && (
            <div className="rounded-2xl border border-[#007A87]/30 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Сравнение ({comparedHotels.length}/3)</h3>
                <button onClick={() => setCompareIds([])} className="text-xs text-[#D96B27] font-medium">
                  Очистить
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#0F1419]/10 text-[#0F1419]/50">
                      <th className="py-1.5 pr-3">Отель</th>
                      <th className="py-1.5 pr-3">Еда</th>
                      <th className="py-1.5 pr-3">Пляж</th>
                      <th className="py-1.5 pr-3">Море</th>
                      <th className="py-1.5">За {nights} ночей</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparedHotels.map((h) => (
                      <tr key={h.id} className="border-b border-[#0F1419]/5">
                        <td className="py-2 pr-3 font-medium">{h.name}</td>
                        <td className="py-2 pr-3">{fmtMetric(h, h.food_score)}</td>
                        <td className="py-2 pr-3">{fmtMetric(h, h.beach_score)}</td>
                        <td className="py-2 pr-3">{fmtSeaDist(h)}</td>
                        <td className="py-2 font-semibold">{formatPrice(h.base_price_night_rub * nights)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Нижняя мобильная панель навигации */}
      <nav className="fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-[#0F1419]/10 bg-white/95 backdrop-blur-md py-2 md:hidden">
        <a href="#search" className="flex flex-col items-center gap-0.5 text-[10px] font-medium text-[#0F1419]/75">
          <Search className="h-4 w-4" /> Поиск
        </a>
        <a href="#countries" className="flex flex-col items-center gap-0.5 text-[10px] font-medium text-[#0F1419]/75">
          <Compass className="h-4 w-4" /> Страны
        </a>
        <a href="#hotels" className="flex flex-col items-center gap-0.5 text-[10px] font-medium text-[#0F1419]/75">
          <Waves className="h-4 w-4" /> Отели
        </a>
        <button
          onClick={() => setChatOpen(true)}
          className="flex flex-col items-center gap-0.5 text-[10px] font-semibold text-[#007A87]"
        >
          <MessageSquare className="h-4 w-4" /> AI-чат
        </button>
      </nav>

      {/* Текстовый AI чат-агент */}
      {chatOpen && (
        <aside className="fixed bottom-14 right-2 left-2 sm:left-auto sm:bottom-5 sm:right-5 sm:w-[400px] z-40 flex h-[520px] flex-col rounded-2xl border border-[#0F1419]/15 bg-white shadow-2xl">
          <div className="flex items-center justify-between bg-[#0F1419] text-white rounded-t-2xl px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#007A87]" />
              <span className="text-xs font-semibold">{t.chatTitle}</span>
            </div>
            <button onClick={() => setChatOpen(false)} className="text-white/60 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
            {messages.map((m) => (
              <div key={m.id} className={`space-y-2 ${m.role === 'user' ? 'text-right' : 'text-left'}`}>
                <div
                  className={`inline-block max-w-[92%] whitespace-pre-line rounded-2xl px-3.5 py-2 leading-relaxed ${
                    m.role === 'user' ? 'bg-[#007A87] text-white' : 'bg-[#F4F6F9] text-[#0F1419]'
                  }`}
                >
                  {renderFormattedChatText(m.text)}
                </div>

                {m.toolsUsed && m.toolsUsed.length > 0 && (
                  <div className="flex flex-wrap gap-1 text-[10px] text-[#0F1419]/45">
                    {m.toolsUsed.map((tool) => (
                      <span key={tool} className="rounded bg-[#F4F6F9] px-1.5 py-0.5 font-mono">
                        fn:{tool}
                      </span>
                    ))}
                  </div>
                )}

                {m.events && m.events.length > 0 && (
                  <div className="space-y-1">
                    {m.events.map((ev) => (
                      <div key={ev.event_id} className="rounded-xl border border-[#007A87]/25 bg-[#007A87]/5 p-2 text-left">
                        <div className="font-semibold text-[#007A87] flex items-center justify-between gap-2">
                          <span>🎵 {ev.title}</span>
                          <span className="text-[10px] shrink-0">{ev.start_date}</span>
                        </div>
                        <div className="text-[10px] text-[#0F1419]/70">
                          {ev.city} · {ev.venue_name}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {m.hotels && m.hotels.length > 0 && (
                  <div className="space-y-1.5">
                    {m.hotels.map((h, idx) => (
                      <div key={h.id} className="rounded-xl border border-[#0F1419]/10 bg-white p-2.5 text-left hover:border-[#007A87]/40 transition-colors">
                        <div className="flex items-center justify-between gap-2 font-semibold">
                          <button
                            type="button"
                            onClick={() => openHotelDetails(h)}
                            className="flex items-center gap-1.5 min-w-0 text-left hover:text-[#007A87] transition-colors cursor-pointer"
                          >
                            <span className="inline-flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded bg-[#F4F6F9] px-1 text-[10px] font-bold text-[#0F1419]/70">
                              {idx + 1}
                            </span>
                            <span className="truncate underline decoration-[#007A87]/35 underline-offset-2">{h.name}</span>
                          </button>
                          <span className="shrink-0 text-[#D96B27]">{(h.final_score_10 ?? h.overall_score).toFixed(1)}/10</span>
                        </div>
                        <div className="text-[10px] text-[#007A87] font-medium mt-0.5">
                          {translateCountry(h.country, lang)}, {localizeText(h.city, lang)} · {h.stars}★
                        </div>
                        <div
                          className="text-[11px] text-[#0F1419]/60 mt-0.5"
                          title={
                            m.displayCurrency && m.displayCurrency !== currency
                              ? formatPrice(h.base_price_night_rub * nights)
                              : undefined
                          }
                        >
                          {t.food} {h.food_score} · {t.sea} {h.sea_distance_m}м ·{' '}
                          {m.displayCurrency
                            ? formatPriceInCurrency(h.base_price_night_rub * nights, m.displayCurrency)
                            : formatPrice(h.base_price_night_rub * nights)}{' '}
                          / {nights} {lang === 'ru' ? 'ноч.' : lang === 'ro' ? 'nopți' : 'nights'}
                        </div>
                        {h.nearest_event && (
                          <div className="text-[10px] text-[#007A87] font-medium mt-0.5">
                            🎵 {h.nearest_event.title} ({h.nearest_event_distance_km} {lang === 'en' ? 'km' : 'км'})
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => openHotelDetails(h)}
                          className="mt-1 text-[11px] font-semibold text-[#007A87] underline"
                        >
                          {t.detailsBtn}
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {m.followUps && m.followUps.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {m.followUps.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={chatLoading}
                        onClick={() => sendChat(q)}
                        className="rounded-full border border-[#007A87]/30 bg-white px-3 py-1.5 text-[11px] font-medium text-[#0F1419] hover:bg-[#007A87] hover:text-white hover:border-[#007A87] disabled:opacity-50 transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {chatLoading && <div className="text-xs text-[#0F1419]/50">Подбираю варианты...</div>}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendChat(chatInput);
            }}
            className="flex items-center gap-2 border-t border-[#0F1419]/10 p-2.5"
          >
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={t.chatPlaceholder}
              className="flex-1 rounded-xl bg-[#F4F6F9] px-3 py-2 text-xs outline-none focus:ring-1 focus:ring-[#007A87]"
            />
            <button
              type="submit"
              disabled={chatLoading}
              className="rounded-xl bg-[#007A87] p-2 text-white hover:bg-[#006470] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </aside>
      )}

      {/* Модальное окно оформления заявки на тур */}
      {bookingOpen && bookingHotel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setBookingOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-[#007A87] font-bold">
                  {lang === 'ru' ? 'Бронирование тура' : lang === 'ro' ? 'Rezervare tur' : 'Tour booking'}
                </span>
                <h3 className="text-lg font-bold text-[#0F1419]">
                  {lang === 'ru' ? 'Оформление заявки' : lang === 'ro' ? 'Cerere de rezervare' : 'Booking request'}
                </h3>
              </div>
              <button onClick={() => setBookingOpen(false)} className="rounded-full p-1.5 hover:bg-[#F4F6F9]">
                <X className="h-5 w-5 text-[#0F1419]/60" />
              </button>
            </div>

            {bookingId ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-2">
                <div className="flex items-center gap-2 text-emerald-700 font-bold text-sm">
                  <Check className="h-4 w-4" />
                  {lang === 'ru' ? `Заявка #${bookingId} принята!` : lang === 'ro' ? `Cererea #${bookingId} a fost trimisă!` : `Request #${bookingId} received!`}
                </div>
                <p className="text-xs text-[#0F1419]/80">
                  {bookingHotel.name} · {translateCountry(bookingHotel.country, lang)} · {dateFrom} — {dateTo} · {bookingServerTotal || formatPrice(bookingHotel.base_price_night_rub * nights)}
                </p>
                <p className="text-xs text-[#0F1419]/60 pt-1">
                  {lang === 'ru'
                    ? 'Наш менеджер из Кишинёва свяжется с вами в течение 15 минут для подтверждения бронирования.'
                    : lang === 'ro'
                      ? 'Managerul nostru din Chișinău vă va contacta în termen de 15 minute pentru confirmare.'
                      : 'Our manager from Chisinau will contact you within 15 minutes to confirm.'}
                </p>
                <button
                  onClick={() => setBookingOpen(false)}
                  className="mt-2 w-full rounded-xl bg-[#007A87] py-2 text-xs font-semibold text-white hover:bg-[#006470]"
                >
                  {lang === 'ru' ? 'Закрыть' : lang === 'ro' ? 'Închide' : 'Close'}
                </button>
              </div>
            ) : (
              <form onSubmit={submitBooking} className="space-y-3">
                <div className="rounded-xl bg-[#F4F6F9] border border-[#0F1419]/10 p-3.5 text-xs space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-sm text-[#0F1419]">{bookingHotel.name}</span>
                    <span className="shrink-0 text-amber-500 font-bold">{bookingHotel.stars}★</span>
                  </div>
                  <div className="text-[#0F1419]/70">
                    {translateCountry(bookingHotel.country, lang)}, {localizeText(bookingHotel.city, lang)}
                  </div>
                  <div className="text-[#0F1419]/70 pt-1">
                    🛫 {departureCity} · {dateFrom} — {dateTo} · {nights} {lang === 'ru' ? 'ночей' : lang === 'ro' ? 'nopți' : 'nights'} · {guests} {lang === 'ru' ? 'чел.' : lang === 'ro' ? 'pers.' : 'guests'}
                  </div>
                  <div className="pt-2 border-t border-[#0F1419]/10 flex items-baseline justify-between">
                    <span className="text-[#0F1419]/60">{lang === 'ru' ? 'Итого за тур:' : lang === 'ro' ? 'Total tur:' : 'Total tour:'}</span>
                    <span className="text-lg font-bold text-[#D96B27]">
                      {formatPrice(bookingHotel.base_price_night_rub * nights)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  {/* Скрытое анти-спам поле (honeypot) */}
                  <div className="sr-only" aria-hidden="true">
                    <input
                      type="text"
                      name="website"
                      tabIndex={-1}
                      autoComplete="off"
                      value={bookingHoneypot}
                      onChange={(e) => setBookingHoneypot(e.target.value)}
                    />
                  </div>
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder={lang === 'ru' ? 'Ваше имя' : lang === 'ro' ? 'Numele dvs.' : 'Your name'}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3.5 py-2.5 text-xs sm:text-sm outline-none focus:border-[#007A87]"
                  />
                  <input
                    required
                    minLength={5}
                    maxLength={100}
                    value={clientContact}
                    onChange={(e) => setClientContact(e.target.value)}
                    placeholder={lang === 'ru' ? 'Телефон или email' : lang === 'ro' ? 'Telefon sau email' : 'Phone or email'}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3.5 py-2.5 text-xs sm:text-sm outline-none focus:border-[#007A87]"
                  />
                  <label className="flex items-start gap-2 pt-1 text-[11px] text-[#0F1419]/75 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bookingConsent}
                      onChange={(e) => setBookingConsent(e.target.checked)}
                      className="mt-0.5 rounded border-[#0F1419]/30 text-[#007A87] focus:ring-[#007A87]"
                    />
                    <span>
                      {t.bookingConsentPrefix}
                      <a
                        href="/privacy"
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#007A87] underline hover:text-[#005f69]"
                      >
                        {t.bookingPrivacyLink}
                      </a>
                      {t.bookingConsentSuffix}
                    </span>
                  </label>
                </div>

                {bookingError && (
                  <div className="rounded-xl bg-[#D96B27]/10 border border-[#D96B27]/35 px-3 py-2 text-xs text-[#9f3f06]">
                    {bookingError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={bookingSubmitting || !bookingConsent}
                  className="w-full rounded-xl bg-[#D96B27] py-3 text-xs sm:text-sm font-semibold text-white hover:bg-[#c25b1d] disabled:opacity-50 transition-colors shadow-sm"
                >
                  {bookingSubmitting
                    ? (lang === 'ru' ? 'Отправка...' : lang === 'ro' ? 'Se trimite...' : 'Sending...')
                    : (lang === 'ru' ? 'Забронировать тур' : lang === 'ro' ? 'Trimite cererea' : 'Book tour')}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Модальное окно детальной карточки отеля */}
      {detailHotel && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4 backdrop-blur-sm"
          onClick={() => setDetailHotel(null)}
        >
          <div
            className="w-full sm:max-w-2xl overflow-hidden rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="max-h-[88vh] overflow-y-auto p-5 space-y-4">
            <img
              src={getHotelImageSrc(detailHotel)}
              alt={detailHotel.name}
              onError={(e) => handleHotelImageError(e, detailHotel.country)}
              style={{ height: '192px', width: '100%', objectFit: 'cover' }}
              className="rounded-xl bg-[#F4F6F9]"
            />
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-[#007A87]">
                  {translateCountry(detailHotel.country, lang)}, {localizeText(detailHotel.city, lang)} · {detailHotel.stars}★
                </div>
                <div className="flex items-center gap-2.5 mt-0.5">
                  <h3 className="text-xl font-bold">{detailHotel.name}</h3>
                  {detailHotel.needs_rescore === 1 || (!detailHotel.google_score && !detailHotel.tripadvisor_score && !detailHotel.tophotels_score) ? (
                    <span
                      title={t.ratingPending}
                      className="rounded-lg bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5"
                    >
                      <span className="inline-block h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                      {t.statusNeedsRescore}
                    </span>
                  ) : (
                    <span
                      title={t.avgRatingNote}
                      className="rounded-lg bg-[#D96B27] px-2 py-0.5 text-xs font-bold text-white flex items-center gap-1"
                    >
                      <span>★</span>
                      <span>{detailHotel.overall_score.toFixed(1)}</span>
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2 text-[11px]">
                  <a
                    href={formatSourceUrl(detailHotel, 'tophotels')}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-md bg-[#F4F6F9] px-2 py-0.5 text-[#0F1419]/80 hover:bg-[#007A87]/15 hover:text-[#007A87] transition-colors"
                  >
                    TopHotels: <b>{detailHotel.tophotels_score ? detailHotel.tophotels_score.toFixed(1) : '—'}</b> ↗
                  </a>
                  <a
                    href={formatSourceUrl(detailHotel, 'tripadvisor')}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-md bg-[#F4F6F9] px-2 py-0.5 text-[#0F1419]/80 hover:bg-[#007A87]/15 hover:text-[#007A87] transition-colors"
                  >
                    TripAdvisor: <b>{detailHotel.tripadvisor_score ? detailHotel.tripadvisor_score.toFixed(1) : '—'}</b> ↗
                  </a>
                  <a
                    href={formatSourceUrl(detailHotel, 'google')}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-md bg-[#F4F6F9] px-2 py-0.5 text-[#0F1419]/80 hover:bg-[#007A87]/15 hover:text-[#007A87] transition-colors"
                  >
                    Google: <b>{detailHotel.google_score ? detailHotel.google_score.toFixed(1) : '—'}</b> ↗
                  </a>
                </div>
              </div>
              <button onClick={() => setDetailHotel(null)} className="rounded-full p-1.5 hover:bg-[#F4F6F9]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-[#0F1419] text-white p-3.5">
              <div>
                <div className="text-[11px] text-white/60">
                  {lang === 'ru' ? `Проживание (${nights} ночей)` : lang === 'ro' ? `Cazare (${nights} nopți)` : `Stay (${nights} nights)`}
                </div>
                <div className="text-lg font-bold text-[#D96B27]">
                  {formatPrice(detailHotel.base_price_night_rub * nights)}
                </div>
              </div>
              <button
                onClick={() => {
                  setBookingHotel(detailHotel);
                  setBookingId(null);
                  setBookingOpen(true);
                }}
                className="rounded-full bg-[#D96B27] px-4 py-2 text-xs font-semibold text-white hover:bg-[#c25b1d] transition-colors"
              >
                {lang === 'ru' ? 'Забронировать тур' : lang === 'ro' ? 'Rezervă turul' : 'Book tour'}
              </button>
            </div>

            <p className="text-sm text-[#0F1419]/80">
              {lang === 'ru'
                ? detailHotel.pitch_ru || detailHotel.agent_summary.pitch
                : lang === 'ro'
                  ? detailHotel.pitch_ro || localizeText(detailHotel.agent_summary.pitch, lang)
                  : detailHotel.pitch_en || localizeText(detailHotel.agent_summary.pitch, lang)}
              {translatingHotel && (
                <span className="ml-2 inline-block text-[11px] text-[#007A87]">
                  {lang === 'ru' ? 'Переводится...' : lang === 'ro' ? 'Se traduce...' : 'Translating...'}
                </span>
              )}
            </p>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
              <div className="rounded-xl bg-[#F4F6F9] p-3">
                <div className="font-semibold text-[#007A87]">{t.food} ({fmtMetric(detailHotel, detailHotel.food_score)})</div>
                <p className="mt-1 text-[#0F1419]/75">{localizeText(detailHotel.agent_summary.food_note, lang)}</p>
              </div>
              <div className="rounded-xl bg-[#F4F6F9] p-3">
                <div className="font-semibold text-[#007A87]">{t.beach} ({fmtMetric(detailHotel, detailHotel.beach_score)})</div>
                <p className="mt-1 text-[#0F1419]/75">{localizeText(detailHotel.agent_summary.beach_note, lang)}</p>
              </div>
              <div className="rounded-xl bg-[#F4F6F9] p-3">
                <div className="font-semibold text-[#007A87]">{t.location}</div>
                <p className="mt-1 text-[#0F1419]/75">{localizeText(detailHotel.agent_summary.surroundings_note, lang)}</p>
                <a
                  href={`https://www.google.com/maps?q=${detailHotel.lat},${detailHotel.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1.5 inline-block text-[11px] font-semibold text-[#007A87] underline"
                >
                  {t.openMap}
                </a>
              </div>
              <div className="rounded-xl bg-[#D96B27]/10 border border-[#D96B27]/25 p-3">
                <div className="font-semibold text-[#D96B27]">{t.honestCons}</div>
                <p className="mt-1 text-[#0F1419]/80">{localizeText(detailHotel.agent_summary.honest_cons, lang)}</p>
              </div>
            </div>

            <div>
              <button
                onClick={() => setShowFullInfo((v) => !v)}
                className="w-full rounded-xl border border-[#007A87]/30 bg-[#007A87]/5 py-2.5 text-xs font-semibold text-[#007A87] hover:bg-[#007A87]/10 transition-colors"
              >
                {showFullInfo
                  ? lang === 'ru' ? 'Скрыть полное описание ▲' : lang === 'ro' ? 'Ascunde descrierea completă ▲' : 'Hide full info ▲'
                  : lang === 'ru' ? 'Подробнее об отеле (номера, инфраструктура, условия) ▼' : lang === 'ro' ? 'Detalii complete (camere, infrastructură, condiții) ▼' : 'Full hotel info (rooms, facilities, policies) ▼'}
              </button>

              {showFullInfo && (
                <div className="mt-3 rounded-xl border border-[#0F1419]/10 bg-[#F4F6F9] p-3.5 text-xs space-y-3 text-[#0F1419]/85">
                  <div className="flex gap-1.5 border-b border-[#0F1419]/10 pb-2 overflow-x-auto">
                    {(
                      [
                        ['overview', lang === 'ru' ? 'Об отеле' : lang === 'ro' ? 'Despre hotel' : 'About hotel'],
                        ['rooms', lang === 'ru' ? 'Номера' : lang === 'ro' ? 'Camere' : 'Rooms'],
                        ['infra', lang === 'ru' ? 'Питание и услуги' : lang === 'ro' ? 'Mâncare & servicii' : 'Dining & services'],
                      ] as const
                    ).map(([tabId, label]) => (
                      <button
                        key={tabId}
                        onClick={() => setInfoTab(tabId as 'overview' | 'infra' | 'policies')}
                        className={`shrink-0 rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                          infoTab === tabId ? 'bg-[#007A87] text-white' : 'bg-white text-[#0F1419]/70 hover:text-[#0F1419]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {(() => {
                    const raw =
                      lang === 'ru'
                        ? detailHotel.full_description_ru || detailHotel.full_description || ''
                        : lang === 'ro'
                          ? detailHotel.full_description_ro || detailHotel.full_description || ''
                          : detailHotel.full_description_en || detailHotel.full_description || '';
                    const sections = raw.split(/\n{2,}/).map((b) => {
                      const lines = b.split('\n');
                      const head = lines[0]?.endsWith(':') ? lines[0] : '';
                      const body = (head ? lines.slice(1) : lines).join('\n').trim();
                      return { head, body };
                    });

                    const pick = (prefixes: string[]) =>
                      sections.filter((s) => prefixes.some((p) => s.head.startsWith(p) || (!s.head && prefixes.includes('Об отеле'))));

                    const activeSections =
                      infoTab === 'overview'
                        ? pick(['Об отеле', 'Преимущества', 'Дополнительно', 'Despre hotel', 'Avantaje', 'Suplimentar', 'About hotel', 'Highlights', 'Additional info'])
                        : infoTab === ('rooms' as string)
                        ? pick(['Номера', 'Camere', 'Rooms'])
                        : pick(['Питание', 'Инфраструктура', 'Mâncare', 'Infrastructură', 'Dining', 'Facilities']);

                    const listToRender = activeSections.length > 0 ? activeSections : sections;

                    return (
                      <div className="leading-relaxed space-y-3">
                        {listToRender.map((sec, idx) => {
                          const hasBullets = sec.body.includes('•');
                          const items = hasBullets
                            ? Array.from(
                                new Set(
                                  sec.body
                                    .split('•')
                                    .map((s) => s.replace(/^[;\s]+|[;\s]+$/g, '').trim())
                                    .filter(Boolean)
                                )
                              )
                            : [];
                          return (
                            <div key={idx} className="space-y-1.5">
                              {sec.head && <div className="font-bold text-[#0F1419]">{localizeText(sec.head, lang)}</div>}
                              {hasBullets ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {items.map((item, i) => (
                                    <span
                                      key={i}
                                      className="rounded-lg border border-[#0F1419]/10 bg-white px-2.5 py-1 text-[11px] text-[#0F1419]/85"
                                    >
                                      {localizeText(item, lang)}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <div className="whitespace-pre-line text-[#0F1419]/80">{localizeText(sec.body, lang)}</div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
            </div>
          </div>
        </div>
      )}

      {/* Компактный мультислайд Story Viewer в стиле Instagram / Telegram */}
      {activeStory && (() => {
        const storyIdx = stories.findIndex((s) => s.id === activeStory.id);
        const slides = activeStory.slides.length > 0 ? activeStory.slides : [];
        const safeSlideIdx = Math.min(activeSlideIdx, Math.max(0, slides.length - 1));
        const slide = slides[safeSlideIdx];
        if (!slide) return null;

        const goStory = (delta: number) => {
          if (slides.length > 1) {
            const nextSlide = safeSlideIdx + delta;
            if (nextSlide >= 0 && nextSlide < slides.length) {
              setActiveSlideIdx(nextSlide);
              return;
            }
          }
          const nextStory = stories[(storyIdx + delta + stories.length) % stories.length];
          if (!nextStory) return;
          setViewedStoryIds((prev) => (prev.includes(nextStory.id) ? prev : [...prev, nextStory.id]));
          setActiveStory(nextStory);
          setActiveSlideIdx(delta < 0 ? Math.max(0, nextStory.slides.length - 1) : 0);
        };

        const title = slide.title[lang] || slide.title.ru;
        const subtitle = slide.subtitle[lang] || slide.subtitle.ru;
        const badge = slide.badge[lang] || slide.badge.ru;
        const bullets = (slide.bullets?.[lang]?.length ? slide.bullets[lang] : slide.bullets?.ru) ?? [];
        const ctaText = slide.cta_text[lang] || slide.cta_text.ru || t.applyStoryCta;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={() => setActiveStory(null)}
          >
            <div
              className="relative w-full max-w-sm overflow-hidden rounded-3xl bg-[#0F1419] text-white shadow-2xl border border-white/15"
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ position: 'relative', height: 210, overflow: 'hidden' }}>
                <img
                  src={slide.image_url || activeStory.ring_image_url}
                  alt={title}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'linear-gradient(to bottom, rgba(0,0,0,0.45) 0%, rgba(15,20,25,0.15) 55%, #0F1419 100%)',
                    pointerEvents: 'none',
                  }}
                />
                <button
                  type="button"
                  onClick={() => goStory(-1)}
                  aria-label="Previous story"
                  style={{ position: 'absolute', top: 32, bottom: 0, left: 0, width: '35%', zIndex: 10, background: 'transparent' }}
                />
                <button
                  type="button"
                  onClick={() => goStory(1)}
                  aria-label="Next story"
                  style={{ position: 'absolute', top: 32, bottom: 0, right: 0, width: '35%', zIndex: 10, background: 'transparent' }}
                />
                <div
                  style={{ position: 'absolute', top: 12, left: 12, right: 12, zIndex: 20 }}
                  className="flex items-center gap-1.5"
                >
                  {slides.map((sl, i) => (
                    <button
                      type="button"
                      key={sl.id || i}
                      onClick={() => setActiveSlideIdx(i)}
                      className={`h-1 flex-1 rounded-full transition-colors ${
                        i <= safeSlideIdx ? 'bg-[#D96B27]' : 'bg-white/30'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveStory(null)}
                  style={{ position: 'absolute', top: 24, right: 12, zIndex: 30 }}
                  className="rounded-full bg-black/55 p-1.5 text-white hover:bg-black/80"
                >
                  <X className="h-4 w-4" />
                </button>
                {badge && (
                  <span
                    style={{ position: 'absolute', bottom: 10, left: 20, zIndex: 20 }}
                    className="inline-block rounded-full bg-[#D96B27] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                  >
                    {badge}
                  </span>
                )}
              </div>

              <div className="px-5 pt-2 pb-4 space-y-2.5">
                <h3 className="text-lg font-bold leading-snug">{title}</h3>
                {subtitle && <p className="text-xs text-white/80 leading-relaxed">{subtitle}</p>}
                {bullets.length > 0 && (
                  <ul className="space-y-1.5 text-[11px] text-white/90">
                    {bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2">
                        <span className="text-[#007A87] font-bold shrink-0">•</span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="p-4 pt-3 flex items-center gap-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => goStory(-1)}
                  className="rounded-xl border border-white/15 px-3.5 py-2.5 text-xs font-semibold text-white/85 hover:text-white hover:border-white/40"
                  title="Prev"
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={() => applyStoryFilter(activeStory)}
                  className="flex-1 rounded-xl bg-[#007A87] py-2.5 text-xs font-semibold text-white hover:bg-[#006470] transition-colors shadow-sm"
                >
                  {ctaText} →
                </button>
                <button
                  type="button"
                  onClick={() => goStory(1)}
                  className="rounded-xl border border-white/15 px-3.5 py-2.5 text-xs font-semibold text-white/85 hover:text-white hover:border-white/40"
                  title="Next"
                >
                  →
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
