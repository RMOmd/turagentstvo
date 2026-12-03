'use client';

import React from 'react';
import { Calendar, Search, Sparkles } from 'lucide-react';
import type { CityEvent, CountryInfo, HotelSearchParams } from '@/types/travel';
import { I18N, localizeText, translateCountry, type Lang } from '@/lib/i18n';
import {
  COUNTRY_IMAGES,
  DEFAULT_TRAVEL_IMG,
  REGION_LABELS,
  VIBE_LABELS,
} from '@/lib/travel-constants';

interface SearchFiltersProps {
  lang: Lang;
  countries: CountryInfo[];
  filteredCountries: CountryInfo[];
  activeCountryInfo: CountryInfo | null;
  events: CityEvent[];
  todayIso: string;
  selectedRegion: string;
  setSelectedRegion: (r: string) => void;
  selectedCountry: string;
  setSelectedCountry: (c: string) => void;
  countrySearch: string;
  setCountrySearch: (q: string) => void;
  countryDropdownOpen: boolean;
  setCountryDropdownOpen: React.Dispatch<React.SetStateAction<boolean>>;
  countryPickerRef: React.RefObject<HTMLDivElement | null>;
  selectedVibe: string;
  setSelectedVibe: (v: string) => void;
  departureCity: string;
  setDepartureCity: (d: string) => void;
  dateFrom: string;
  setDateFrom: (d: string) => void;
  dateTo: string;
  setDateTo: (d: string) => void;
  guests: number;
  setGuests: (g: number) => void;
  childrenCount: number;
  setChildrenCount: (c: number) => void;
  nights: number;
  setNights: (n: number) => void;
  formatPrice: (rub: number) => string;
  fetchHotels: (overrides?: Partial<HotelSearchParams>) => Promise<void>;
}

export function HeroSearchConsole(props: SearchFiltersProps) {
  const {
    lang,
    countries,
    todayIso,
    selectedCountry,
    setSelectedCountry,
    countrySearch,
    setCountrySearch,
    countryDropdownOpen,
    setCountryDropdownOpen,
    countryPickerRef,
    selectedVibe,
    setSelectedVibe,
    departureCity,
    setDepartureCity,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    guests,
    setGuests,
    childrenCount,
    setChildrenCount,
    nights,
    setNights,
    fetchHotels,
  } = props;
  const t = I18N[lang];

  return (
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
          <p className="text-xs text-white/80 sm:text-sm">{t.heroSubtitle}</p>
        </div>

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
                    placeholder={lang === 'ru' ? 'Поиск страны...' : lang === 'ro' ? 'Caută țara...' : 'Search country...'}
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
                                  active ? 'bg-[#007A87] text-white font-semibold' : 'text-white/90 hover:bg-[#161B22]'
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
                    active ? 'bg-[#D96B27] text-white' : 'bg-[#0F1419] text-white/75 border border-white/10 hover:border-white/30'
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
  );
}

export function CountryRadarSection({
  lang,
  selectedRegion,
  setSelectedRegion,
  filteredCountries,
  selectedCountry,
  setSelectedCountry,
  activeCountryInfo,
  events,
  formatPrice,
  fetchHotels,
}: Pick<
  SearchFiltersProps,
  | 'lang'
  | 'selectedRegion'
  | 'setSelectedRegion'
  | 'filteredCountries'
  | 'selectedCountry'
  | 'setSelectedCountry'
  | 'activeCountryInfo'
  | 'events'
  | 'formatPrice'
  | 'fetchHotels'
>) {
  const t = I18N[lang];

  return (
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
                selectedRegion === regKey ? 'bg-[#0F1419] text-white' : 'bg-white border border-[#0F1419]/10 text-[#0F1419]/70'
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
                isSelected ? 'border-[#007A87] ring-2 ring-[#007A87] shadow-lg' : 'border-[#0F1419]/10 hover:shadow-md'
              }`}
            >
              <div className="flex h-full flex-col justify-between p-3.5 text-white">
                <div className="flex items-center justify-between gap-1">
                  <span className="rounded-full bg-white/20 backdrop-blur-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider truncate">
                    {isVisaFree ? (lang === 'ru' ? 'Без визы' : lang === 'ro' ? 'Fără viză' : 'Visa-free') : REGION_LABELS[lang][c.region] ?? c.region}
                  </span>
                  <span className="shrink-0 rounded-full bg-[#D96B27] px-2.5 py-0.5 text-[11px] font-bold">
                    {lang === 'ru' ? 'от ' : lang === 'ro' ? 'de la ' : 'from '}
                    {formatPrice(c.avg_price_per_week_rub)}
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
  );
}
