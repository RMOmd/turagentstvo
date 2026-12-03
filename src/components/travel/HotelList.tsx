'use client';

import React from 'react';
import { SlidersHorizontal, Sparkles } from 'lucide-react';
import type { CityEvent, Hotel, HotelSearchParams } from '@/types/travel';
import { I18N, translateCountry, type Lang } from '@/lib/i18n';
import { getPageItems } from '@/lib/travel-constants';
import HotelCard from './HotelCard';

interface Props {
  lang: Lang;
  hotels: Hotel[];
  events: CityEvent[];
  loadingHotels: boolean;
  selectedCountry: string;
  hotelQuery: string;
  setHotelQuery: (q: string) => void;
  sortBy: NonNullable<HotelSearchParams['sort_by']>;
  setSortBy: (s: NonNullable<HotelSearchParams['sort_by']>) => void;
  sortDir: 'asc' | 'desc';
  setSortDir: (d: 'asc' | 'desc') => void;
  page: number;
  setPage: (p: number) => void;
  pageSize: number;
  nights: number;
  fxUpdatedAt: string;
  compareIds: number[];
  presetTop9: boolean;
  setPresetTop9: (v: boolean) => void;
  presetSea100: boolean;
  setPresetSea100: (v: boolean) => void;
  presetNearEvents: boolean;
  setPresetNearEvents: (v: boolean) => void;
  presetNoVisa: boolean;
  setPresetNoVisa: (v: boolean) => void;
  minFoodFilter: number | undefined;
  setMinFoodFilter: (v: number | undefined) => void;
  heatedPoolFilter: boolean;
  setHeatedPoolFilter: (v: boolean) => void;
  formatPrice: (rub: number) => string;
  fetchHotels: (overrides?: Partial<HotelSearchParams>) => Promise<void>;
  onToggleCompare: (id: number) => void;
  onOpenDetails: (hotel: Hotel) => void;
  onOpenBooking: (hotel: Hotel) => void;
  onQuickChat: (prompt: string) => void;
}

export default function HotelList({
  lang,
  hotels,
  events,
  loadingHotels,
  selectedCountry,
  hotelQuery,
  setHotelQuery,
  sortBy,
  setSortBy,
  sortDir,
  setSortDir,
  page,
  setPage,
  pageSize,
  nights,
  fxUpdatedAt,
  compareIds,
  presetTop9,
  setPresetTop9,
  presetSea100,
  setPresetSea100,
  presetNearEvents,
  setPresetNearEvents,
  presetNoVisa,
  setPresetNoVisa,
  minFoodFilter,
  setMinFoodFilter,
  heatedPoolFilter,
  setHeatedPoolFilter,
  formatPrice,
  fetchHotels,
  onToggleCompare,
  onOpenDetails,
  onOpenBooking,
  onQuickChat,
}: Props) {
  const t = I18N[lang];
  const filtered = hotels.filter((h) =>
    !hotelQuery.trim()
      ? true
      : h.name.toLowerCase().includes(hotelQuery.trim().toLowerCase()) ||
        h.city.toLowerCase().includes(hotelQuery.trim().toLowerCase())
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <span>
              {t.hotelsTitle} {selectedCountry ? `· ${translateCountry(selectedCountry, lang)}` : ''}
            </span>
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

      {/* Умные пресеты */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          onClick={() => {
            const next = !presetTop9;
            setPresetTop9(next);
            fetchHotels({ min_score: next ? 9.0 : undefined });
          }}
          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium border transition-colors ${
            presetTop9 ? 'bg-[#D96B27] border-[#D96B27] text-white' : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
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
            presetSea100 ? 'bg-[#007A87] border-[#007A87] text-white' : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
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
            sortBy === 'history_distance_km' ? 'bg-[#0F1419] border-[#0F1419] text-white' : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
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
            presetNearEvents ? 'bg-[#007A87] border-[#007A87] text-white' : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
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
            presetNoVisa ? 'bg-[#007A87] border-[#007A87] text-white' : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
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
            heatedPoolFilter ? 'bg-[#D96B27] border-[#D96B27] text-white' : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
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
            minFoodFilter === 9.5 ? 'bg-[#D96B27] border-[#D96B27] text-white' : 'bg-white border-[#0F1419]/15 text-[#0F1419]/80 hover:border-[#007A87]'
          }`}
        >
          🍽️ {t.presetFood95}
        </button>
      </div>

      {/* Плашка быстрого входа в AI-чат */}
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
              onClick={() => onQuickChat(prompt)}
              className="rounded-full bg-[#161B22] border border-white/15 px-3 py-1 text-[11px] text-white/90 hover:border-[#007A87] transition-colors"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {loadingHotels ? (
        <div className="py-10 text-center text-sm text-[#0F1419]/60">Загрузка отелей...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {paged.map((h) => (
              <HotelCard
                key={h.id}
                hotel={h}
                lang={lang}
                nights={nights}
                fxUpdatedAt={fxUpdatedAt}
                inCompare={compareIds.includes(h.id)}
                formatPrice={formatPrice}
                onToggleCompare={onToggleCompare}
                onOpenDetails={onOpenDetails}
                onOpenBooking={onOpenBooking}
              />
            ))}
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
      )}
    </>
  );
}
