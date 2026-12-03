'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Compass, MessageSquare, Search, Waves } from 'lucide-react';
import type { CityEvent, CountryInfo, Hotel } from '@/types/travel';
import type { StoryRecord } from '@/types/admin';
import type {
  CollectionRecord,
  HighlightRecord,
  PublicStoriesOverview,
  StoryItemRecord,
} from '@/types/stories';
import type { AgentResponse } from '@/lib/agent/travel-agent';
import {
  CURRENCY_META,
  DEFAULT_FX_RATES,
  DEFAULT_FX_UPDATED_AT,
  type FxRatesSnapshot,
} from '@/lib/fx-constants';
import { I18N, type Lang } from '@/lib/i18n';
import type { ChatMessage, Currency } from '@/lib/travel-constants';
import {
  getOrCreateSessionId,
  getOrCreateViewerId,
  markLocalFeedStorySeen,
  markLocalHighlightStorySeen,
  readLocalSeenFeedStories,
  readLocalSeenHighlights,
  sendHighlightViewBeacon,
  sendStoryEventBeacon,
} from '@/lib/story-viewer-client';
import { useHotelFilters } from './hooks/useHotelFilters';
import { useHotelTranslations } from './hooks/useHotelTranslations';
import StoriesBar from './StoriesBar';
import StoryViewer, { type StoryPlaybackMode } from './StoryViewer';
import { CountryRadarSection, HeroSearchConsole } from './SearchFilters';
import HotelList from './HotelList';
import CompareBar from './CompareBar';
import HotelDetailModal from './HotelDetailModal';
import BookingForm from './BookingForm';
import ChatWidget, { createWelcomeMessage } from './ChatWidget';

interface Props {
  initialCountries: CountryInfo[];
  initialHotels: Hotel[];
  initialEvents?: CityEvent[];
  initialStories?: StoryRecord[];
  initialStoriesOverview?: PublicStoriesOverview;
  initialStoryPlayerConfig?: {
    default_photo_duration: number;
    video_completion_threshold: number;
  };
  initialFxRates?: FxRatesSnapshot;
  initialDateFrom: string;
  initialDateTo: string;
}

const DEFAULT_CLIENT_FX: FxRatesSnapshot = {
  rates: DEFAULT_FX_RATES,
  updatedAt: DEFAULT_FX_UPDATED_AT,
};

const PAGE_SIZE = 12;

interface ActiveStorySession {
  key: string;
  mode: StoryPlaybackMode;
  stories: StoryItemRecord[];
  initialIndex: number;
  highlight: HighlightRecord | null;
  nextHighlight: HighlightRecord | null;
  collection: CollectionRecord | null;
  viewerId: string;
  sessionId: string;
}

export default function TravelWorkspace({
  initialCountries,
  initialHotels,
  initialEvents = [],
  initialStoriesOverview,
  initialStoryPlayerConfig,
  initialFxRates,
  initialDateFrom,
  initialDateTo,
}: Props) {
  const [storiesOverview, setStoriesOverview] = useState<PublicStoriesOverview>(
    initialStoriesOverview ?? { active_feed: [], highlights: [], collections: [] }
  );
  const [playerConfig, setPlayerConfig] = useState(
    initialStoryPlayerConfig ?? { default_photo_duration: 6, video_completion_threshold: 90 }
  );
  const fxRates = initialFxRates ?? DEFAULT_CLIENT_FX;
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

  const filters = useHotelFilters({
    initialCountries,
    initialHotels,
    initialEvents,
    initialDateFrom,
    initialDateTo,
  });

  const [detailHotel, setDetailHotel] = useState<Hotel | null>(null);
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [bookingHotel, setBookingHotel] = useState<Hotel | null>(null);

  const [activeViewer, setActiveViewer] = useState<ActiveStorySession | null>(null);
  const [seenFeedIds, setSeenFeedIds] = useState<number[]>([]);
  const [seenHighlightMap, setSeenHighlightMap] = useState<Record<number, number[]>>({});

  useEffect(() => {
    const vid = getOrCreateViewerId();
    const sid = getOrCreateSessionId();

    let cancelled = false;
    fetch(`/api/stories/feed?viewerId=${encodeURIComponent(vid)}`)
      .then((res) => res.json())
      .then(
        (
          data: PublicStoriesOverview & {
            player_config?: { default_photo_duration: number; video_completion_threshold: number };
          }
        ) => {
          if (cancelled) return;
          setSeenFeedIds(readLocalSeenFeedStories());
          setSeenHighlightMap(readLocalSeenHighlights());
          if (data?.highlights) {
            setStoriesOverview({
              active_feed: data.active_feed ?? [],
              highlights: data.highlights ?? [],
              collections: data.collections ?? [],
            });
          }
          if (data?.player_config) {
            setPlayerConfig(data.player_config);
          }
          if ((data?.highlights?.length ?? 0) > 0 || (data?.active_feed?.length ?? 0) > 0) {
            sendStoryEventBeacon({
              eventType: 'highlights_impression',
              viewerId: vid,
              sessionId: sid,
            });
          }
        }
      )
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  const handleOpenFeedStory = useCallback((story: StoryItemRecord, index: number, feedList: StoryItemRecord[]) => {
    const vid = getOrCreateViewerId();
    const sid = getOrCreateSessionId();
    setSeenFeedIds(markLocalFeedStorySeen(story.id));
    setActiveViewer({
      key: `feed-${story.id}-${Date.now()}`,
      mode: 'feed',
      stories: feedList,
      initialIndex: index,
      highlight: null,
      nextHighlight: null,
      collection: null,
      viewerId: vid,
      sessionId: sid,
    });
    sendStoryEventBeacon({ eventType: 'story_open', viewerId: vid, sessionId: sid, storyId: story.id });
  }, []);

  const handleOpenHighlight = useCallback(
    async (hl: HighlightRecord) => {
      const vid = getOrCreateViewerId();
      const sid = getOrCreateSessionId();
      sendStoryEventBeacon({ eventType: 'highlight_open', viewerId: vid, sessionId: sid, highlightId: hl.id });

      const res = await fetch(`/api/highlights/${hl.id}/stories?viewerId=${encodeURIComponent(vid)}`).catch(() => null);
      const data = res ? ((await res.json().catch(() => null)) as { stories?: StoryItemRecord[] } | null) : null;
      const storiesList = data?.stories ?? [];
      if (storiesList.length === 0) return;

      const hIdx = storiesOverview.highlights.findIndex((item) => item.id === hl.id);
      const nextHighlight =
        hIdx >= 0 && hIdx + 1 < storiesOverview.highlights.length
          ? storiesOverview.highlights[hIdx + 1]
          : null;

      // Открываем с первой непросмотренной истории внутри подборки, если уже частично смотрели
      const localSeen = new Set(seenHighlightMap[hl.id] ?? []);
      const firstUnseenIdx = storiesList.findIndex((s) => !localSeen.has(s.id));

      setActiveViewer({
        key: `hl-${hl.id}-${Date.now()}`,
        mode: 'highlight',
        stories: storiesList,
        initialIndex: firstUnseenIdx >= 0 ? firstUnseenIdx : 0,
        highlight: hl,
        nextHighlight,
        collection: null,
        viewerId: vid,
        sessionId: sid,
      });
    },
    [storiesOverview.highlights, seenHighlightMap]
  );

  const handleOpenCollection = useCallback(async (col: CollectionRecord) => {
    const vid = getOrCreateViewerId();
    const sid = getOrCreateSessionId();
    sendStoryEventBeacon({ eventType: 'collection_open', viewerId: vid, sessionId: sid, collectionId: col.id });

    const res = await fetch(`/api/collections/${col.id}/stories`).catch(() => null);
    const data = res ? ((await res.json().catch(() => null)) as { stories?: StoryItemRecord[] } | null) : null;
    const storiesList = data?.stories ?? [];
    if (storiesList.length === 0) return;

    setActiveViewer({
      key: `col-${col.id}-${Date.now()}`,
      mode: 'collection',
      stories: storiesList,
      initialIndex: 0,
      highlight: null,
      nextHighlight: null,
      collection: col,
      viewerId: vid,
      sessionId: sid,
    });
  }, []);

  const handleStorySeenInPlayer = useCallback((storyId: number, highlightId?: number | null) => {
    const vid = getOrCreateViewerId();
    setSeenFeedIds(markLocalFeedStorySeen(storyId));
    if (highlightId) {
      const nextMap = markLocalHighlightStorySeen(highlightId, storyId);
      setSeenHighlightMap(nextMap);
      sendHighlightViewBeacon({
        highlightId,
        viewerId: vid,
        seenStoryIds: nextMap[highlightId] ?? [storyId],
        lastSeenStoryId: storyId,
      });
    }
  }, []);

  const resolveLinkedHotel = useCallback(
    async (hotelId: number): Promise<Hotel | null> => {
      const inMem = filters.hotels.find((h) => h.id === hotelId) || initialHotels.find((h) => h.id === hotelId);
      if (inMem) return inMem;
      try {
        const res = await fetch(`/api/hotels/${hotelId}`);
        if (!res.ok) return null;
        const data = (await res.json()) as { hotel?: Hotel };
        return data.hotel ?? null;
      } catch {
        return null;
      }
    },
    [filters.hotels, initialHotels]
  );

  const [chatOpen, setChatOpen] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [createWelcomeMessage()]);

  const { translatingHotel } = useHotelTranslations({
    hotels: filters.hotels,
    setHotels: filters.setHotels,
    detailHotel,
    setDetailHotel,
    hotelQuery: filters.hotelQuery,
    page: filters.page,
    pageSize: PAGE_SIZE,
    lang,
  });

  const comparedHotels = filters.hotels.filter((h) => compareIds.includes(h.id));

  function toggleCompare(id: number) {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev
    );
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

    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: trimmed }]);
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
            selected_country: filters.selectedCountry || undefined,
            departure_city: filters.departureCity,
            date_from: filters.dateFrom || undefined,
            date_to: filters.dateTo || undefined,
            adults: filters.guests,
            children: filters.childrenCount,
            nights: filters.nights,
            default_currency: currency,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<AgentResponse>;
      if (data.session_id) setChatSessionId(data.session_id);

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.reply || t.chatErrorFallback,
          hotels: Array.isArray(data.hotels) ? data.hotels : [],
          events: Array.isArray(data.events) ? data.events : undefined,
          toolsUsed: Array.isArray(data.tools_used) ? data.tools_used : undefined,
          followUps: Array.isArray(data.follow_up_questions) ? data.follow_up_questions : undefined,
          appliedFilters: data.applied_filters,
          displayCurrency: data.display_currency,
        },
      ]);

      if (res.ok && data.booking_hotel_id && Array.isArray(data.hotels) && data.hotels.length > 0) {
        const target = data.hotels.find((h) => h.id === data.booking_hotel_id) || data.hotels[0];
        setBookingHotel(target);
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

  return (
    <div style={{ overflowX: 'clip' }} className="min-h-screen bg-[#F4F6F9] text-[#0F1419] pb-20 md:pb-8">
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
          </nav>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <div className="flex items-center rounded-full border border-white/15 bg-[#161B22] p-0.5 text-[11px] font-semibold">
              {(['ru', 'ro', 'en'] as const).map((l) => (
                <button
                  key={l}
                  onClick={() => {
                    setLang(l);
                    document.documentElement.lang = l;
                    if (filters.departureCity.includes('RMO')) {
                      filters.setDepartureCity(l === 'ru' ? 'Кишинёв (RMO)' : l === 'ro' ? 'Chișinău (RMO)' : 'Chisinau (RMO)');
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

      <StoriesBar
        activeFeed={storiesOverview.active_feed}
        highlights={storiesOverview.highlights}
        collections={storiesOverview.collections}
        lang={lang}
        seenFeedIds={seenFeedIds}
        seenHighlightMap={seenHighlightMap}
        onOpenFeedStory={handleOpenFeedStory}
        onOpenHighlight={handleOpenHighlight}
        onOpenCollection={handleOpenCollection}
      />

      <HeroSearchConsole lang={lang} formatPrice={formatPrice} {...filters} />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-8 min-w-0">
        <CountryRadarSection
          lang={lang}
          selectedRegion={filters.selectedRegion}
          setSelectedRegion={filters.setSelectedRegion}
          filteredCountries={filters.filteredCountries}
          selectedCountry={filters.selectedCountry}
          setSelectedCountry={filters.setSelectedCountry}
          activeCountryInfo={filters.activeCountryInfo}
          events={filters.events}
          formatPrice={formatPrice}
          fetchHotels={filters.fetchHotels}
        />

        <section id="hotels" className="space-y-4 min-w-0">
          <HotelList
            lang={lang}
            hotels={filters.hotels}
            events={filters.events}
            loadingHotels={filters.loadingHotels}
            selectedCountry={filters.selectedCountry}
            hotelQuery={filters.hotelQuery}
            setHotelQuery={filters.setHotelQuery}
            sortBy={filters.sortBy}
            setSortBy={filters.setSortBy}
            sortDir={filters.sortDir}
            setSortDir={filters.setSortDir}
            page={filters.page}
            setPage={filters.setPage}
            pageSize={PAGE_SIZE}
            nights={filters.nights}
            fxUpdatedAt={fxRates.updatedAt}
            compareIds={compareIds}
            presetTop9={filters.presetTop9}
            setPresetTop9={filters.setPresetTop9}
            presetSea100={filters.presetSea100}
            setPresetSea100={filters.setPresetSea100}
            presetNearEvents={filters.presetNearEvents}
            setPresetNearEvents={filters.setPresetNearEvents}
            presetNoVisa={filters.presetNoVisa}
            setPresetNoVisa={filters.setPresetNoVisa}
            minFoodFilter={filters.minFoodFilter}
            setMinFoodFilter={filters.setMinFoodFilter}
            heatedPoolFilter={filters.heatedPoolFilter}
            setHeatedPoolFilter={filters.setHeatedPoolFilter}
            formatPrice={formatPrice}
            fetchHotels={filters.fetchHotels}
            onToggleCompare={toggleCompare}
            onOpenDetails={setDetailHotel}
            onOpenBooking={setBookingHotel}
            onQuickChat={(prompt) => {
              setChatOpen(true);
              sendChat(prompt);
            }}
          />

          <CompareBar
            hotels={comparedHotels}
            lang={lang}
            nights={filters.nights}
            formatPrice={formatPrice}
            onClear={() => setCompareIds([])}
          />
        </section>
      </main>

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

      <ChatWidget
        open={chatOpen}
        lang={lang}
        currency={currency}
        selectedCountry={filters.selectedCountry}
        departureCity={filters.departureCity}
        dateFrom={filters.dateFrom}
        dateTo={filters.dateTo}
        guests={filters.guests}
        childrenCount={filters.childrenCount}
        nights={filters.nights}
        messages={messages}
        chatLoading={chatLoading}
        formatPrice={formatPrice}
        formatPriceInCurrency={formatPriceInCurrency}
        onSendChat={sendChat}
        onOpenDetails={setDetailHotel}
        onClose={() => setChatOpen(false)}
      />

      {bookingHotel && (
        <BookingForm
          key={bookingHotel.id}
          hotel={bookingHotel}
          lang={lang}
          currency={currency}
          departureCity={filters.departureCity}
          dateFrom={filters.dateFrom}
          dateTo={filters.dateTo}
          guests={filters.guests}
          childrenCount={filters.childrenCount}
          nights={filters.nights}
          formatPrice={formatPrice}
          onClose={() => setBookingHotel(null)}
        />
      )}

      {detailHotel && (
        <HotelDetailModal
          key={detailHotel.id}
          hotel={detailHotel}
          lang={lang}
          nights={filters.nights}
          translatingHotel={translatingHotel}
          formatPrice={formatPrice}
          onBook={(h) => setBookingHotel(h)}
          onClose={() => setDetailHotel(null)}
        />
      )}

      {activeViewer && (
        <StoryViewer
          key={activeViewer.key}
          mode={activeViewer.mode}
          stories={activeViewer.stories}
          initialIndex={activeViewer.initialIndex}
          highlight={activeViewer.highlight}
          nextHighlight={activeViewer.nextHighlight}
          collection={activeViewer.collection}
          playerConfig={playerConfig}
          lang={lang}
          viewerId={activeViewer.viewerId}
          sessionId={activeViewer.sessionId}
          onStorySeen={handleStorySeenInPlayer}
          onSelectNextHighlight={(nextHl) => {
            handleOpenHighlight(nextHl);
          }}
          onCtaAction={async (story) => {
            const vid = getOrCreateViewerId();
            const sid = getOrCreateSessionId();
            setActiveViewer(null);

            if (story.cta_type === 'external_url' && story.cta_url) {
              window.open(story.cta_url, '_blank', 'noopener,noreferrer');
              return;
            }

            if ((story.cta_type === 'hotel' || story.cta_type === 'booking') && story.hotel_id) {
              const target = await resolveLinkedHotel(story.hotel_id);
              if (target) {
                sendStoryEventBeacon({
                  eventType: 'hotel_open',
                  viewerId: vid,
                  sessionId: sid,
                  storyId: story.id,
                  metadata: { hotel_id: target.id },
                });
                if (story.cta_type === 'booking') setBookingHotel(target);
                else setDetailHotel(target);
                return;
              }
            }

            if (story.cta_type === 'contact_manager') {
              setChatOpen(true);
              sendChat(story.title[lang] || story.title.ru);
              return;
            }

            if (story.cta_type === 'promotion' || story.cta_type === 'get_offer') {
              sendStoryEventBeacon({
                eventType: 'promotion_open',
                viewerId: vid,
                sessionId: sid,
                storyId: story.id,
              });
              if (story.hotel_id) {
                const target = await resolveLinkedHotel(story.hotel_id);
                if (target) {
                  setBookingHotel(target);
                  return;
                }
              }
            }

            if (story.cta_type === 'destination' || story.country_code) {
              sendStoryEventBeacon({
                eventType: 'destination_open',
                viewerId: vid,
                sessionId: sid,
                storyId: story.id,
                metadata: { country_code: story.country_code },
              });
            }

            const matchedCountry = story.country_code
              ? initialCountries.find((c) => c.code === story.country_code)?.name
              : undefined;
            filters.applySearchFilter({
              ...story.filter,
              country: story.filter?.country || matchedCountry || '',
              q: story.filter?.q || story.resort_city || undefined,
            });
          }}
          onClose={() => setActiveViewer(null)}
        />
      )}
    </div>
  );
}
