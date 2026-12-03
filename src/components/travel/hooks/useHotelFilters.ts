'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CityEvent, CountryInfo, Hotel, HotelSearchParams } from '@/types/travel';
import type { StoryRecord } from '@/types/admin';

export interface UseHotelFiltersInput {
  initialCountries: CountryInfo[];
  initialHotels: Hotel[];
  initialEvents: CityEvent[];
  initialDateFrom: string;
  initialDateTo: string;
}

export function useHotelFilters({
  initialCountries,
  initialHotels,
  initialEvents,
  initialDateFrom,
  initialDateTo,
}: UseHotelFiltersInput) {
  const [countries] = useState<CountryInfo[]>(initialCountries);
  const [hotels, setHotels] = useState<Hotel[]>(initialHotels);
  const [events, setEvents] = useState<CityEvent[]>(initialEvents);
  const [loadingHotels, setLoadingHotels] = useState(false);

  const [todayIso] = useState(initialDateFrom);
  const [selectedRegion, setSelectedRegion] = useState('Все');
  const [selectedCountry, setSelectedCountry] = useState<string>('');
  const [countrySearch, setCountrySearch] = useState<string>('');
  const [countryDropdownOpen, setCountryDropdownOpen] = useState(false);
  const countryPickerRef = useRef<HTMLDivElement | null>(null);
  const [selectedVibe, setSelectedVibe] = useState<string>('');
  const [departureCity, setDepartureCity] = useState('Кишинёв (RMO)');
  const [dateFrom, setDateFrom] = useState(initialDateFrom);
  const [dateTo, setDateTo] = useState(initialDateTo);
  const [guests, setGuests] = useState(2);
  const [childrenCount, setChildrenCount] = useState(0);
  const [nights, setNights] = useState(7);

  const [sortBy, setSortBy] = useState<NonNullable<HotelSearchParams['sort_by']>>('overall_score');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [hotelQuery, setHotelQuery] = useState('');
  const [page, setPage] = useState(1);

  const [presetTop9, setPresetTop9] = useState(false);
  const [presetSea100, setPresetSea100] = useState(false);
  const [presetNearEvents, setPresetNearEvents] = useState(false);
  const [presetNoVisa, setPresetNoVisa] = useState(false);
  const [minFoodFilter, setMinFoodFilter] = useState<number | undefined>(undefined);
  const [heatedPoolFilter, setHeatedPoolFilter] = useState(false);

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

  const filteredCountries = useMemo(() => {
    if (selectedRegion === 'Все') return countries;
    return countries.filter((c) => c.region === selectedRegion);
  }, [countries, selectedRegion]);

  const activeCountryInfo = useMemo(
    () => countries.find((c) => c.name === selectedCountry) ?? null,
    [countries, selectedCountry]
  );

  const fetchHotels = useCallback(
    async (overrides?: Partial<HotelSearchParams>) => {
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
    },
    [
      selectedCountry,
      selectedVibe,
      hotelQuery,
      sortBy,
      sortDir,
      presetTop9,
      presetSea100,
      presetNearEvents,
      presetNoVisa,
      minFoodFilter,
      heatedPoolFilter,
      dateFrom,
      dateTo,
    ]
  );

  function applySearchFilter(f: Partial<HotelSearchParams>) {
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
    if (f.q !== undefined) setHotelQuery(f.q);

    fetchHotels({
      q: f.q,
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

  function applyStoryFilter(story: StoryRecord, activeSlideIdx: number) {
    const activeSlide = story.slides[activeSlideIdx] ?? story.slides[0];
    applySearchFilter(activeSlide?.filter || story.filter || {});
  }

  return {
    countries,
    filteredCountries,
    activeCountryInfo,
    hotels,
    setHotels,
    events,
    loadingHotels,
    todayIso,
    selectedRegion,
    setSelectedRegion,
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
    sortBy,
    setSortBy,
    sortDir,
    setSortDir,
    hotelQuery,
    setHotelQuery,
    page,
    setPage,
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
    fetchHotels,
    applySearchFilter,
    applyStoryFilter,
  };
}
