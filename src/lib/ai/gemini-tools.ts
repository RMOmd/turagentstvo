import { getAppDb } from '@/lib/db';
import { searchCityEvents } from '@/lib/events-repo';
import { getFxRatesSnapshot, type FxRatesSnapshot } from '@/lib/fx';
import { haversineKm } from '@/lib/geo';
import {
  getAllCountries,
  getAvailableCities,
  getHotelById,
  getHotelsByIds,
  searchHotels,
} from '@/lib/hotels-repo';
import type {
  BeachSurface,
  CityEvent,
  EventCategory,
  Hotel,
  HotelSearchParams,
  PriceTier,
} from '@/types/travel';
import { convertBudgetToMaxRubPerNight, formatRubAmount, type BudgetScope } from './gemini-budget';
import { applyFilterPatch, isIsoDate } from './gemini-context';
import {
  resolveCities,
  resolveCountryNames,
  resolveLandmarkOrPlace,
  resolveRegion,
} from './gemini-destinations';
import {
  BEACH_SURFACE_VALUES,
  CLEARABLE_FILTER_FIELDS,
  EVENT_CATEGORY_VALUES,
  SORT_BY_VALUES,
  VIBE_VALUES,
  asNumberArray,
  asStringArray,
  clampInt,
  clampNum,
} from './gemini-schemas';
import type {
  FilterPatch,
  ServerSessionState,
  ToolCallInput,
  ToolExecutionContext,
  ToolExecutionResult,
} from './gemini-types';

const MAX_COMPARE_HOTELS = 3;

function isValidCoordinates(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  // (0, 0) in Atlantic ocean represents missing coordinates in catalog data
  return !(lat === 0 && lng === 0);
}

function summarizeHotelForModel(
  h: Hotel,
  nights: number,
  currency: ServerSessionState['trip_profile']['default_currency'],
  position?: number,
  fx?: FxRatesSnapshot
) {
  const totalRub = h.base_price_night_rub * nights;
  return {
    ...(position !== undefined ? { position } : {}),
    id: h.id,
    name: h.name,
    country: h.country,
    city: h.city,
    stars: h.stars,
    price_tier: h.price_tier,
    total_price_display: `${formatRubAmount(totalRub, currency, fx)} (${nights} ноч.)`,
    total_price_usd: formatRubAmount(totalRub, 'USD', fx),
    total_price_eur: formatRubAmount(totalRub, 'EUR', fx),
    overall_score_10: Number((h.final_score_10 ?? h.overall_score).toFixed(2)),
    food_score: h.food_score,
    beach_score: h.beach_score,
    kids_score: h.kids_score,
    quiet_score: h.quiet_score,
    sea_distance_m: h.sea_distance_m,
    history_distance_km: h.history_distance_km,
    beach_surface: h.beach_surface,
    vibe_tags: h.vibe_tags,
    total_reviews: h.total_reviews ?? 0,
    nearest_event: h.nearest_event
      ? {
          title: h.nearest_event.title,
          category: h.nearest_event.category,
          start_date: h.nearest_event.start_date,
          end_date: h.nearest_event.end_date,
          venue: h.nearest_event.venue_name,
          distance_km: h.nearest_event_distance_km,
        }
      : null,
    pitch: (h.pitch_ru || h.agent_summary?.pitch || '').slice(0, 180),
    honest_cons: (h.agent_summary?.honest_cons || '').slice(0, 160),
    food_note: (h.agent_summary?.food_note || '').slice(0, 120),
    beach_note: (h.agent_summary?.beach_note || '').slice(0, 120),
  };
}

function summarizeHotelList(
  hotels: Hotel[],
  nights: number,
  currency: ServerSessionState['trip_profile']['default_currency'],
  fx?: FxRatesSnapshot
) {
  return hotels.map((h, idx) => summarizeHotelForModel(h, nights, currency, idx + 1, fx));
}

async function resolveHotelFromArgs(
  args: Record<string, unknown>,
  session: ServerSessionState
): Promise<Hotel | null> {
  const explicitId = clampInt(args.hotel_id, 1, 1_000_000);
  if (explicitId !== undefined) {
    return getHotelById(explicitId);
  }
  const pos = clampInt(args.position_in_last_results, 1, 50);
  if (pos !== undefined && session.last_hotels[pos - 1]) {
    return (await getHotelById(session.last_hotels[pos - 1].id)) || session.last_hotels[pos - 1];
  }
  if (session.selected_hotel_id) {
    return getHotelById(session.selected_hotel_id);
  }
  if (session.last_hotels.length === 1) {
    return (await getHotelById(session.last_hotels[0].id)) || session.last_hotels[0];
  }
  return null;
}

async function executeHotelSearchWithSession(
  session: ServerSessionState,
  filters: HotelSearchParams,
  limit: number,
  options: { excludeShown?: boolean } = {}
): Promise<{ hotels: Hotel[]; hasMore: boolean }> {
  const excludeIds = options.excludeShown ? session.shown_hotel_ids : [];
  const queryParams: HotelSearchParams = {
    ...filters,
    exclude_ids: excludeIds.length > 0 ? excludeIds : undefined,
    limit: Math.min(21, limit + 1),
  };

  const fetched = await searchHotels(queryParams);
  const hasMore = fetched.length > limit;
  const sliced = fetched.slice(0, limit);

  if (options.excludeShown) {
    for (const h of sliced) {
      if (!session.shown_hotel_ids.includes(h.id)) {
        session.shown_hotel_ids.push(h.id);
      }
    }
  } else {
    session.shown_hotel_ids = sliced.map((h) => h.id);
  }

  session.last_hotels = sliced;
  session.last_landmark = null;
  session.pagination = {
    page_size: limit,
    offset: session.shown_hotel_ids.length,
    has_more: hasMore,
    total_shown: session.shown_hotel_ids.length,
  };

  return { hotels: sliced, hasMore };
}

async function handleSearchHotels(
  args: Record<string, unknown>,
  session: ServerSessionState,
  fx: FxRatesSnapshot
): Promise<ToolExecutionResult> {
  const resetAll = args.reset_all === true;
  if (resetAll) {
    session.shown_hotel_ids = [];
    session.last_landmark = null;
    session.selected_hotel_id = null;
    session.budget_currency = null;
  }

  const limit = clampInt(args.limit, 1, 20) ?? session.active_filters.limit ?? 3;
  const patch: FilterPatch = { limit };

  // Explicit filter removals
  const clearFields = asStringArray(args.clear_filters, 20) ?? [];
  for (const rawField of clearFields) {
    if (!(CLEARABLE_FILTER_FIELDS as readonly string[]).includes(rawField)) continue;
    if (rawField === 'budget') {
      patch.max_price_night_rub = null;
      session.budget_currency = null;
    }
    else if (rawField === 'vibe') {
      patch.vibe = null;
      patch.vibes = null;
    } else if (rawField === 'landmark') {
      session.last_landmark = null;
    } else if (rawField === 'country' || rawField === 'countries') {
      patch.country = null;
      patch.countries = null;
    } else if (rawField === 'city' || rawField === 'cities') {
      patch.city = null;
      patch.cities = null;
    } else {
      (patch as Record<string, unknown>)[rawField] = null;
    }
  }

  if (typeof args.query === 'string' && args.query.trim()) {
    patch.q = args.query.trim().slice(0, 80);
  }

  const rawCountries = asStringArray(args.countries, 10);
  if (rawCountries) {
    const res = await resolveCountryNames(rawCountries);
    if (res.resolved.length === 0) {
      return {
        name: 'search_hotels',
        ok: false,
        error_code: 'COUNTRY_NOT_FOUND',
        data: {
          error: 'Requested country/countries not found in AERO // ROUTE catalog.',
          unmatched: res.unmatched,
          available_countries: res.allCountries.map((c) => c.name),
        },
      };
    }
    patch.countries = res.resolved;
  }

  const rawCities = asStringArray(args.cities, 10);
  if (rawCities) {
    const countryScope = patch.countries ?? (resetAll ? undefined : session.active_filters.countries || (session.active_filters.country ? [session.active_filters.country] : undefined));
    const res = await resolveCities(rawCities, rawCountries ? countryScope : undefined);
    if (res.cities.length === 0) {
      const sampleCities = await getAvailableCities(countryScope);
      return {
        name: 'search_hotels',
        ok: false,
        error_code: 'CITY_NOT_FOUND',
        data: {
          error: 'Requested city/cities were not found in the hotel database.',
          unmatched: res.unmatched,
          sample_cities: sampleCities.slice(0, 25),
        },
      };
    }
    patch.cities = res.cities;
    if (!patch.countries && res.inferredCountries.length > 0) {
      // Do not overwrite user's broader country list unless city comes from inferred country
      patch.countries = res.inferredCountries;
    }
  }

  if (typeof args.region === 'string') {
    const reg = resolveRegion(args.region);
    if (reg) patch.region = reg;
  }

  const minStars = clampInt(args.min_stars, 1, 5);
  if (minStars !== undefined) patch.min_stars = minStars;

  const minScore = clampNum(args.min_score, 0, 10);
  if (minScore !== undefined) patch.min_score = minScore;

  const minFood = clampNum(args.min_food_score, 0, 10);
  if (minFood !== undefined) patch.min_food_score = minFood;

  const minQuiet = clampNum(args.min_quiet_score, 0, 10);
  if (minQuiet !== undefined) patch.min_quiet_score = minQuiet;

  const minKids = clampNum(args.min_kids_score, 0, 10);
  if (minKids !== undefined) patch.min_kids_score = minKids;

  const maxSea = clampInt(args.max_sea_distance_m, 0, 50000);
  if (maxSea !== undefined) patch.max_sea_distance_m = maxSea;

  const maxHistory = clampNum(args.max_history_distance_km, 0, 100);
  if (maxHistory !== undefined) patch.max_history_distance_km = maxHistory;

  if (typeof args.beach_surface === 'string' && (BEACH_SURFACE_VALUES as readonly string[]).includes(args.beach_surface)) {
    patch.beach_surface = args.beach_surface as BeachSurface;
  }

  const vibes = asStringArray(args.vibes, 6);
  if (vibes) {
    patch.vibes = vibes;
    if (vibes.includes('adults_only') && !vibes.includes('family')) {
      patch.min_kids_score = null;
    }
  }

  if (typeof args.no_visa === 'boolean') patch.no_visa = args.no_visa;
  if (typeof args.near_events === 'boolean') patch.near_events = args.near_events;
  if (typeof args.has_heated_pool === 'boolean') patch.has_heated_pool = args.has_heated_pool;

  if (isIsoDate(args.date_from)) patch.date_from = args.date_from;
  if (isIsoDate(args.date_to)) patch.date_to = args.date_to;

  if (typeof args.sort_by === 'string' && (SORT_BY_VALUES as readonly string[]).includes(args.sort_by)) {
    patch.sort_by = args.sort_by as HotelSearchParams['sort_by'];
  }
  if (args.sort_dir === 'asc' || args.sort_dir === 'desc') {
    patch.sort_dir = args.sort_dir;
  }

  const argNights = clampInt(args.nights, 1, 60);
  if (argNights !== undefined) session.trip_profile.nights = argNights;

  let budgetNote: string | undefined;
  const budgetAmount = clampNum(args.budget_amount, 1, 10_000_000);
  if (budgetAmount !== undefined) {
    const conv = await convertBudgetToMaxRubPerNight({
      amount: budgetAmount,
      currency: typeof args.budget_currency === 'string' ? args.budget_currency : undefined,
      scope: typeof args.budget_scope === 'string' ? (args.budget_scope as BudgetScope) : 'total_trip',
      nights: session.trip_profile.nights,
      adults: session.trip_profile.adults,
      children: session.trip_profile.children,
      defaultCurrency: session.trip_profile.default_currency,
    });
    if (!conv.ok || conv.ambiguous || !conv.max_price_night_rub) {
      return {
        name: 'search_hotels',
        ok: true,
        clarification_required: true,
        data: {
          clarification_required: true,
          reason: conv.clarification_reason || 'ambiguous_budget',
          message:
            'Budget currency or period is ambiguous. Ask user briefly which currency (EUR/USD/MDL) and whether it is for the whole trip or per night.',
          trip_profile_default_currency: session.trip_profile.default_currency,
        },
      };
    }
    patch.max_price_night_rub = conv.max_price_night_rub;
    if (conv.currency_used === 'USD' || conv.currency_used === 'EUR' || conv.currency_used === 'MDL') {
      session.budget_currency = conv.currency_used;
    }
    budgetNote = `${conv.formatted_label} (FX updated ${conv.fx_updated_at})`;
  }

  // Filter / re-sort strictly within previous_hotels if requested (Scenario 19)
  if (args.only_from_previous_results === true && session.last_hotels.length > 0) {
    let subset = [...session.last_hotels];
    if (patch.min_food_score !== undefined && patch.min_food_score !== null) {
      subset = subset.filter((h) => h.food_score >= patch.min_food_score!);
    }
    if (patch.min_quiet_score !== undefined && patch.min_quiet_score !== null) {
      subset = subset.filter((h) => h.quiet_score >= patch.min_quiet_score!);
    }
    if (patch.min_kids_score !== undefined && patch.min_kids_score !== null) {
      subset = subset.filter((h) => h.kids_score >= patch.min_kids_score!);
    }
    if (patch.max_sea_distance_m !== undefined && patch.max_sea_distance_m !== null) {
      subset = subset.filter((h) => h.sea_distance_m <= patch.max_sea_distance_m!);
    }
    if (patch.beach_surface && patch.beach_surface !== null) {
      subset = subset.filter((h) => h.beach_surface === patch.beach_surface);
    }
    if (patch.sort_by === 'food_score') {
      subset.sort((a, b) => b.food_score - a.food_score);
    } else if (patch.sort_by === 'sea_distance_m') {
      subset.sort((a, b) => a.sea_distance_m - b.sea_distance_m);
    } else if (patch.sort_by === 'quiet_score') {
      subset.sort((a, b) => b.quiet_score - a.quiet_score);
    } else if (patch.sort_by === 'kids_score') {
      subset.sort((a, b) => b.kids_score - a.kids_score);
    } else if (patch.sort_by === 'base_price_night_rub') {
      subset.sort((a, b) =>
        patch.sort_dir === 'desc'
          ? b.base_price_night_rub - a.base_price_night_rub
          : a.base_price_night_rub - b.base_price_night_rub
      );
    } else {
      subset.sort((a, b) => b.food_score - a.food_score || (b.final_score_10 ?? b.overall_score) - (a.final_score_10 ?? a.overall_score));
    }

    session.last_hotels = subset.slice(0, limit);
    return {
      name: 'search_hotels',
      ok: true,
      hotels: session.last_hotels,
      data: {
        filtered_previous_results: true,
        count: session.last_hotels.length,
        hotels: summarizeHotelList(
          session.last_hotels,
          session.trip_profile.nights,
          session.trip_profile.default_currency
        ),
      },
    };
  }

  const nextFilters = applyFilterPatch(session.active_filters, patch, session.trip_profile, {
    reset: resetAll,
  });
  session.active_filters = nextFilters;

  const { hotels, hasMore } = await executeHotelSearchWithSession(session, nextFilters, limit, {
    excludeShown: false,
  });

  const allCountries = await getAllCountries();
  const countriesMeta = allCountries.filter((c) => {
    if (nextFilters.countries?.length) return nextFilters.countries.includes(c.name);
    if (nextFilters.country) return c.name === nextFilters.country;
    return false;
  });

  return {
    name: 'search_hotels',
    ok: true,
    hotels,
    data: {
      count: hotels.length,
      has_more: hasMore,
      applied_filters: nextFilters,
      budget_note: budgetNote,
      countries_meta: countriesMeta.map((c) => ({
        name: c.name,
        visa_info: c.visa_info,
        avg_flight_hours: c.avg_flight_hours,
        best_season: c.best_season,
      })),
      hotels: summarizeHotelList(
        hotels,
        session.trip_profile.nights,
        session.trip_profile.default_currency,
        fx
      ),
    },
  };
}

async function handleSearchDestinations(args: Record<string, unknown>): Promise<ToolExecutionResult> {
  let countries = await getAllCountries();
  const cityRows = await getAvailableCities();
  const countByCountry = new Map<string, { total: number; cities: Array<{ city: string; count: number }> }>();
  for (const r of cityRows) {
    const entry = countByCountry.get(r.country) ?? { total: 0, cities: [] };
    entry.total += Number(r.count);
    entry.cities.push({ city: r.city, count: Number(r.count) });
    countByCountry.set(r.country, entry);
  }

  const reqCountries = asStringArray(args.countries, 10);
  if (reqCountries) {
    const resolved = await resolveCountryNames(reqCountries);
    if (resolved.resolved.length === 0) {
      return {
        name: 'search_destinations',
        ok: true,
        data: {
          count: 0,
          unmatched: resolved.unmatched,
          available_countries: countries.map((c) => c.name),
        },
      };
    }
    countries = countries.filter((c) => resolved.resolved.includes(c.name));
  }

  if (typeof args.region === 'string') {
    const reg = resolveRegion(args.region);
    if (reg) countries = countries.filter((c) => c.region === reg);
  }

  if (args.no_visa_only === true) {
    countries = countries.filter((c) => /без виз/i.test(c.visa_info));
  }

  const maxFlight = clampNum(args.max_flight_hours, 0.5, 24);
  if (maxFlight !== undefined) {
    countries = countries.filter((c) => c.avg_flight_hours <= maxFlight);
  }

  if (typeof args.vibe === 'string' && args.vibe.trim()) {
    const vLower = args.vibe.trim().toLowerCase();
    const narrowed = countries.filter(
      (c) =>
        c.vibe_tags.some((t) => t.toLowerCase().includes(vLower)) ||
        c.description.toLowerCase().includes(vLower)
    );
    if (narrowed.length > 0) countries = narrowed;
  }

  return {
    name: 'search_destinations',
    ok: true,
    data: {
      count: countries.length,
      destinations: countries.map((c) => {
        const stats = countByCountry.get(c.name);
        return {
          code: c.code,
          name: c.name,
          region: c.region,
          capital: c.capital,
          best_season: c.best_season,
          visa_info: c.visa_info,
          avg_flight_hours: c.avg_flight_hours,
          hotels_count: stats?.total ?? 0,
          top_cities: (stats?.cities ?? []).slice(0, 8),
          vibe_tags: c.vibe_tags,
        };
      }),
    },
  };
}

async function handleSearchCityEvents(
  args: Record<string, unknown>,
  session: ServerSessionState,
  fx: FxRatesSnapshot
): Promise<ToolExecutionResult> {
  const rawCountries = asStringArray(args.countries, 10);
  const resolvedCountries = rawCountries ? (await resolveCountryNames(rawCountries)).resolved : undefined;

  const rawCities = asStringArray(args.cities, 10);
  const resolvedCitiesRes = rawCities ? await resolveCities(rawCities, resolvedCountries) : undefined;

  const rawCats = asStringArray(args.categories, 5);
  const validCats = rawCats?.filter((c): c is EventCategory =>
    (EVENT_CATEGORY_VALUES as readonly string[]).includes(c)
  );

  const dateFrom = isIsoDate(args.date_from)
    ? args.date_from
    : session.active_filters.date_from || session.trip_profile.date_from;
  const dateTo = isIsoDate(args.date_to)
    ? args.date_to
    : session.active_filters.date_to || session.trip_profile.date_to;

  // Keep dates/cities synchronized in active_filters cleanly
  const eventFilterPatch: FilterPatch = {};
  if (resolvedCountries && resolvedCountries.length > 0) eventFilterPatch.countries = resolvedCountries;
  if (resolvedCitiesRes && resolvedCitiesRes.cities.length > 0) {
    eventFilterPatch.cities = resolvedCitiesRes.cities;
    if (!eventFilterPatch.countries && resolvedCitiesRes.inferredCountries.length > 0) {
      eventFilterPatch.countries = resolvedCitiesRes.inferredCountries;
    }
  }
  if (dateFrom) eventFilterPatch.date_from = dateFrom;
  if (dateTo) eventFilterPatch.date_to = dateTo;

  session.active_filters = applyFilterPatch(session.active_filters, eventFilterPatch, session.trip_profile);

  const events = await searchCityEvents({
    countries: session.active_filters.countries,
    country: session.active_filters.countries?.length ? undefined : session.active_filters.country,
    cities: session.active_filters.cities,
    city: session.active_filters.cities?.length ? undefined : session.active_filters.city,
    categories: validCats && validCats.length > 0 ? validCats : undefined,
    date_from: dateFrom,
    date_to: dateTo,
    limit: 15,
  });

  session.last_events = events.slice(0, 6);

  let matchedHotels: Hotel[] = [];
  if (args.include_nearby_hotels !== false) {
    const hotelLimit = clampInt(args.hotel_limit, 1, 20) ?? 3;
    const candidates = await searchHotels({
      ...session.active_filters,
      near_events: events.length > 0 ? undefined : session.active_filters.near_events,
      limit: 200,
    });

    if (events.length > 0 && candidates.length > 0) {
      matchedHotels = candidates
        .map((h) => {
          let bestEv: CityEvent | null = h.nearest_event ?? null;
          let bestDist = h.nearest_event_distance_km ?? Infinity;
          if (isValidCoordinates(h.lat, h.lng)) {
            for (const ev of events) {
              if (ev.country === h.country && isValidCoordinates(ev.lat, ev.lng)) {
                const d = Math.round(haversineKm(h.lat, h.lng, ev.lat, ev.lng) * 10) / 10;
                if (d <= 35 && d < bestDist) {
                  bestDist = d;
                  bestEv = ev;
                }
              }
            }
          }
          return bestEv ? { ...h, nearest_event: bestEv, nearest_event_distance_km: bestDist } : h;
        })
        .sort(
          (a, b) =>
            (a.nearest_event_distance_km ?? Infinity) - (b.nearest_event_distance_km ?? Infinity) ||
            (b.final_score_10 ?? b.overall_score) - (a.final_score_10 ?? a.overall_score)
        )
        .slice(0, hotelLimit);
    } else {
      matchedHotels = candidates.slice(0, hotelLimit);
    }

    if (matchedHotels.length > 0) {
      session.last_hotels = matchedHotels;
      session.shown_hotel_ids = matchedHotels.map((h) => h.id);
    }
  }

  return {
    name: 'search_city_events',
    ok: true,
    events: session.last_events,
    hotels: matchedHotels,
    data: {
      events_count: events.length,
      events: events.slice(0, 8).map((ev) => ({
        event_id: ev.event_id,
        title: ev.title,
        category: ev.category,
        country: ev.country,
        city: ev.city,
        start_date: ev.start_date,
        end_date: ev.end_date,
        venue_name: ev.venue_name,
      })),
      hotels_count: matchedHotels.length,
      hotels: summarizeHotelList(
        matchedHotels,
        session.trip_profile.nights,
        session.trip_profile.default_currency,
        fx
      ),
    },
  };
}

async function handleSearchNearbyPlaces(
  args: Record<string, unknown>,
  session: ServerSessionState,
  fx: FxRatesSnapshot
): Promise<ToolExecutionResult> {
  const placeQuery = typeof args.place_query === 'string' ? args.place_query.trim() : '';
  const countryHintRaw = typeof args.country_hint === 'string' ? args.country_hint.trim() : undefined;
  const resolvedHint = countryHintRaw
    ? (await resolveCountryNames([countryHintRaw])).resolved[0]
    : session.active_filters.country;

  let target: { label: string; country: string; city?: string; lat: number; lng: number } | undefined;

  const explicitLat = clampNum(args.lat, -90, 90);
  const explicitLng = clampNum(args.lng, -180, 180);
  if (explicitLat !== undefined && explicitLng !== undefined && isValidCoordinates(explicitLat, explicitLng)) {
    target = {
      label: placeQuery || 'Specified coordinates',
      country: resolvedHint || session.active_filters.country || '',
      lat: explicitLat,
      lng: explicitLng,
    };
  } else {
    const resolved = await resolveLandmarkOrPlace(placeQuery, resolvedHint);
    if (resolved.ambiguous && resolved.candidates) {
      return {
        name: 'search_nearby_places',
        ok: true,
        clarification_required: true,
        data: {
          ambiguous: true,
          candidates: resolved.candidates.map((c) => ({ label: c.label, country: c.country })),
          message: 'Multiple landmarks matched. Clarify which country/landmark the user means.',
        },
      };
    }
    if (resolved.found && resolved.poi) {
      target = resolved.poi;
    }
  }

  if (!target) {
    return {
      name: 'search_nearby_places',
      ok: true,
      clarification_required: true,
      data: {
        found: false,
        place_query: placeQuery,
        message: 'Could not determine exact coordinates for this place in local geo catalog. Ask the user for city or country.',
      },
    };
  }

  const limit = clampInt(args.limit, 1, 20) ?? 3;
  const radiusKm = clampNum(args.radius_km, 0.5, 200);

  // Preserve non-location filters (budget, stars, score, dates) while scoping to target country
  const searchFilters = applyFilterPatch(
    session.active_filters,
    {
      country: target.country || session.active_filters.country,
      city: target.city ?? null,
    },
    session.trip_profile
  );
  session.active_filters = searchFilters;
  session.last_landmark = {
    label: target.label,
    country: target.country,
    lat: target.lat,
    lng: target.lng,
  };

  const candidates = (await searchHotels({ ...searchFilters, limit: 5000 })).filter((h) =>
    isValidCoordinates(h.lat, h.lng)
  );

  const ranked = candidates
    .map((h) => ({
      hotel: h,
      distance_km: Math.round(haversineKm(h.lat, h.lng, target!.lat, target!.lng) * 10) / 10,
    }))
    .filter((item) => (radiusKm !== undefined ? item.distance_km <= radiusKm : true))
    .sort((a, b) => a.distance_km - b.distance_km || (b.hotel.final_score_10 ?? b.hotel.overall_score) - (a.hotel.final_score_10 ?? a.hotel.overall_score));

  const sliced = ranked.slice(0, limit);
  const hotels = sliced.map((r) => r.hotel);

  session.last_hotels = hotels;
  session.shown_hotel_ids = hotels.map((h) => h.id);
  session.pagination = {
    page_size: limit,
    offset: hotels.length,
    has_more: ranked.length > limit,
    total_shown: hotels.length,
  };

  return {
    name: 'search_nearby_places',
    ok: true,
    hotels,
    data: {
      landmark: target.label,
      country: target.country,
      count: hotels.length,
      has_more: ranked.length > limit,
      hotels: sliced.map((r, idx) => ({
        ...summarizeHotelForModel(r.hotel, session.trip_profile.nights, session.trip_profile.default_currency, idx + 1, fx),
        distance_to_place_km: r.distance_km,
      })),
    },
  };
}

async function handleGetHotelDetails(
  args: Record<string, unknown>,
  session: ServerSessionState,
  fx: FxRatesSnapshot
): Promise<ToolExecutionResult> {
  const hotel = await resolveHotelFromArgs(args, session);
  if (!hotel) {
    return {
      name: 'get_hotel_details',
      ok: false,
      error_code: 'HOTEL_NOT_FOUND',
      data: {
        error: 'Hotel not found. Specify hotel_id or select one from previously shown results.',
      },
    };
  }

  session.selected_hotel_id = hotel.id;

  const db = await getAppDb();
  const reviews = await db.query<{ source: string; author: string; rating: number; review_date: string; text: string }>(
    `SELECT source, author, rating, review_date, text
     FROM hotel_reviews
     WHERE hotel_id = ?
     ORDER BY review_date DESC, id DESC
     LIMIT 5`,
    [hotel.id]
  );

  const descRaw = hotel.full_description_ru || hotel.full_description || hotel.full_description_en || '';

  return {
    name: 'get_hotel_details',
    ok: true,
    hotels: [hotel],
    data: {
      hotel: {
        ...summarizeHotelForModel(hotel, session.trip_profile.nights, session.trip_profile.default_currency, undefined, fx),
        lat: hotel.lat,
        lng: hotel.lng,
        tophotels_score: hotel.tophotels_score,
        tripadvisor_score: hotel.tripadvisor_score,
        google_score: hotel.google_score,
        surroundings_note: hotel.agent_summary?.surroundings_note || null,
        full_description_excerpt: descRaw ? descRaw.slice(0, 900) : null,
      },
      recent_reviews: reviews.map((r) => ({
        source: r.source,
        rating: r.rating,
        date: r.review_date,
        text: r.text.slice(0, 220),
      })),
    },
  };
}

async function handleCompareHotels(
  args: Record<string, unknown>,
  session: ServerSessionState,
  fx: FxRatesSnapshot
): Promise<ToolExecutionResult> {
  const explicitIds = asNumberArray(args.hotel_ids, MAX_COMPARE_HOTELS) ?? [];
  const positions = asNumberArray(args.positions, MAX_COMPARE_HOTELS) ?? [];

  const targetIds: number[] = [...explicitIds];
  for (const pos of positions) {
    const match = session.last_hotels[pos - 1];
    if (match && !targetIds.includes(match.id)) {
      targetIds.push(match.id);
    }
  }

  if (targetIds.length < 2 && session.last_hotels.length >= 2 && targetIds.length === 0) {
    for (const h of session.last_hotels.slice(0, MAX_COMPARE_HOTELS)) {
      targetIds.push(h.id);
    }
  }

  const hotels = await getHotelsByIds(targetIds.slice(0, MAX_COMPARE_HOTELS));
  if (hotels.length < 2) {
    return {
      name: 'compare_hotels',
      ok: false,
      error_code: 'INSUFFICIENT_HOTELS_TO_COMPARE',
      data: {
        error: 'Need at least 2 valid hotel IDs or positions from previous results to compare.',
        last_shown_count: session.last_hotels.length,
      },
    };
  }

  return {
    name: 'compare_hotels',
    ok: true,
    hotels,
    data: {
      compared_count: hotels.length,
      hotels: summarizeHotelList(
        hotels,
        session.trip_profile.nights,
        session.trip_profile.default_currency,
        fx
      ),
      leaders: {
        highest_overall: hotels.slice().sort((a, b) => (b.final_score_10 ?? b.overall_score) - (a.final_score_10 ?? a.overall_score))[0]?.name,
        best_food: hotels.slice().sort((a, b) => b.food_score - a.food_score)[0]?.name,
        closest_to_sea: hotels.slice().sort((a, b) => a.sea_distance_m - b.sea_distance_m)[0]?.name,
        lowest_price: hotels.slice().sort((a, b) => a.base_price_night_rub - b.base_price_night_rub)[0]?.name,
        quietest: hotels.slice().sort((a, b) => b.quiet_score - a.quiet_score)[0]?.name,
      },
    },
  };
}

async function handleGetMoreHotels(
  args: Record<string, unknown>,
  session: ServerSessionState,
  fx: FxRatesSnapshot
): Promise<ToolExecutionResult> {
  const limit = clampInt(args.limit, 1, 20) ?? session.active_filters.limit ?? 3;
  const patch: FilterPatch = { limit };

  const rawCountries = asStringArray(args.countries, 10);
  if (rawCountries) {
    const resolved = await resolveCountryNames(rawCountries);
    if (resolved.resolved.length > 0) {
      patch.countries = resolved.resolved;
      // Clear landmark when explicitly switching country for pagination
      if (session.last_landmark && !resolved.resolved.includes(session.last_landmark.country)) {
        session.last_landmark = null;
      }
    }
  }

  const minStars = clampInt(args.min_stars, 1, 5);
  if (minStars !== undefined) patch.min_stars = minStars;

  if (typeof args.sort_by === 'string' && (SORT_BY_VALUES as readonly string[]).includes(args.sort_by)) {
    patch.sort_by = args.sort_by as HotelSearchParams['sort_by'];
  }

  session.active_filters = applyFilterPatch(session.active_filters, patch, session.trip_profile);

  // If currently browsing around a landmark, continue paginating by landmark distance
  if (session.last_landmark) {
    const target = session.last_landmark;
    const excl = new Set(session.shown_hotel_ids);
    const candidates = (await searchHotels({ ...session.active_filters, limit: 5000 })).filter(
      (h) => isValidCoordinates(h.lat, h.lng) && !excl.has(h.id)
    );
    const ranked = candidates
      .map((h) => ({
        hotel: h,
        distance_km: Math.round(haversineKm(h.lat, h.lng, target.lat, target.lng) * 10) / 10,
      }))
      .sort((a, b) => a.distance_km - b.distance_km || (b.hotel.final_score_10 ?? b.hotel.overall_score) - (a.hotel.final_score_10 ?? a.hotel.overall_score));

    const sliced = ranked.slice(0, limit);
    const hotels = sliced.map((s) => s.hotel);
    for (const h of hotels) session.shown_hotel_ids.push(h.id);
    session.last_hotels = hotels;
    session.pagination = {
      page_size: limit,
      offset: session.shown_hotel_ids.length,
      has_more: ranked.length > limit,
      total_shown: session.shown_hotel_ids.length,
    };

    return {
      name: 'get_more_hotels',
      ok: true,
      hotels,
      data: {
        count: hotels.length,
        has_more: ranked.length > limit,
        landmark: target.label,
        applied_filters: session.active_filters,
        hotels: sliced.map((r, idx) => ({
          ...summarizeHotelForModel(r.hotel, session.trip_profile.nights, session.trip_profile.default_currency, idx + 1, fx),
          distance_to_place_km: r.distance_km,
        })),
      },
    };
  }

  const { hotels, hasMore } = await executeHotelSearchWithSession(
    session,
    session.active_filters,
    limit,
    { excludeShown: true }
  );

  return {
    name: 'get_more_hotels',
    ok: true,
    hotels,
    data: {
      count: hotels.length,
      has_more: hasMore,
      applied_filters: session.active_filters,
      hotels: summarizeHotelList(
        hotels,
        session.trip_profile.nights,
        session.trip_profile.default_currency,
        fx
      ),
    },
  };
}

async function handleSearchByVibe(
  args: Record<string, unknown>,
  session: ServerSessionState,
  fx: FxRatesSnapshot
): Promise<ToolExecutionResult> {
  const stylesRaw = asStringArray(args.styles, 6) ?? [];
  const styles = stylesRaw.filter((s): s is (typeof VIBE_VALUES)[number] =>
    (VIBE_VALUES as readonly string[]).includes(s)
  );
  if (styles.length === 0) {
    return {
      name: 'search_by_vibe',
      ok: false,
      error_code: 'INVALID_VIBE_STYLES',
      data: { error: 'At least one valid vacation style is required.', allowed: VIBE_VALUES },
    };
  }

  const limit = clampInt(args.limit, 1, 20) ?? session.active_filters.limit ?? 3;
  const patch: FilterPatch = { limit };
  const mappedDbSignals: string[] = [];
  const unavailableSignals: string[] = [];

  const rawCountries = asStringArray(args.countries, 10);
  if (rawCountries) {
    const resolved = await resolveCountryNames(rawCountries);
    if (resolved.resolved.length > 0) patch.countries = resolved.resolved;
  }

  const rawCities = asStringArray(args.cities, 10);
  if (rawCities) {
    const resolved = await resolveCities(rawCities);
    if (resolved.cities.length > 0) patch.cities = resolved.cities;
  }

  const dbVibeTags: string[] = [];
  for (const st of styles) {
    if (st === 'quiet') {
      dbVibeTags.push('quiet');
      patch.min_quiet_score = patch.min_quiet_score ?? 7.5;
      patch.sort_by = patch.sort_by ?? 'quiet_score';
      mappedDbSignals.push('quiet_score >= 7.5, vibe=quiet');
    } else if (st === 'family') {
      dbVibeTags.push('family');
      patch.min_kids_score = 7.5;
      patch.sort_by = patch.sort_by ?? 'kids_score';
      mappedDbSignals.push('kids_score >= 7.5, vibe=family');
    } else if (st === 'adults_only') {
      dbVibeTags.push('adults_only');
      patch.min_kids_score = null;
      mappedDbSignals.push('vibe=adults_only (removed family filter)');
    } else if (st === 'gastronomy') {
      dbVibeTags.push('gastronomy');
      patch.min_food_score = 8.0;
      patch.sort_by = patch.sort_by ?? 'food_score';
      mappedDbSignals.push('food_score >= 8.0, vibe=gastronomy');
    } else if (st === 'sightseeing') {
      dbVibeTags.push('sightseeing');
      patch.sort_by = patch.sort_by ?? 'history_distance_km';
      patch.sort_dir = 'asc';
      mappedDbSignals.push('sort=history_distance_km ASC, vibe=sightseeing');
    } else if (st === 'beach') {
      dbVibeTags.push('beach');
      patch.max_sea_distance_m = session.active_filters.max_sea_distance_m ?? 300;
      patch.sort_by = patch.sort_by ?? 'sea_distance_m';
      patch.sort_dir = 'asc';
      mappedDbSignals.push('sea_distance_m <= 300m, vibe=beach');
    } else if (st === 'nature') {
      dbVibeTags.push('nature');
      mappedDbSignals.push('vibe=nature');
    } else if (st === 'luxury') {
      patch.price_tier = 'luxury' as PriceTier;
      patch.min_stars = 5;
      patch.sort_by = patch.sort_by ?? 'final_score_10';
      mappedDbSignals.push('price_tier=luxury, min_stars=5');
    } else if (st === 'budget') {
      patch.sort_by = 'base_price_night_rub';
      patch.sort_dir = 'asc';
      mappedDbSignals.push('sort=base_price_night_rub ASC');
    } else if (st === 'romantic') {
      dbVibeTags.push('adults_only', 'quiet');
      patch.min_quiet_score = patch.min_quiet_score ?? 7.5;
      unavailableSignals.push('No dedicated romantic_score column; approximated via adults_only + quiet_score');
    } else if (st === 'active') {
      unavailableSignals.push('No dedicated active_sports column; returning matching resorts with general vibe/location metrics');
    }
  }

  if (args.avoid_large_crowds === true) {
    if (!dbVibeTags.includes('quiet')) dbVibeTags.push('quiet');
    patch.min_quiet_score = Math.max(patch.min_quiet_score ?? 0, 8.0);
    patch.sort_by = patch.sort_by ?? 'quiet_score';
    mappedDbSignals.push('quiet_score >= 8.0 (smaller/calmer vibe)');
  }

  if (dbVibeTags.length > 0) {
    patch.vibes = Array.from(new Set(dbVibeTags));
  }

  const nextFilters = applyFilterPatch(session.active_filters, patch, session.trip_profile);
  session.active_filters = nextFilters;

  const { hotels, hasMore } = await executeHotelSearchWithSession(session, nextFilters, limit, {
    excludeShown: false,
  });

  return {
    name: 'search_by_vibe',
    ok: true,
    hotels,
    data: {
      styles_requested: styles,
      db_signals_used: mappedDbSignals,
      schema_notes: unavailableSignals,
      count: hotels.length,
      has_more: hasMore,
      applied_filters: nextFilters,
      hotels: summarizeHotelList(
        hotels,
        session.trip_profile.nights,
        session.trip_profile.default_currency,
        fx
      ),
    },
  };
}

async function handleOpenBookingBuilder(
  args: Record<string, unknown>,
  session: ServerSessionState,
  fx: FxRatesSnapshot
): Promise<ToolExecutionResult> {
  const target = await resolveHotelFromArgs(args, session);
  if (!target) {
    return {
      name: 'open_booking_builder',
      ok: false,
      error_code: 'BOOKING_TARGET_NOT_FOUND',
      data: {
        error: 'Could not identify which hotel to book. Ask user which hotel or position number (1, 2, 3...) they choose.',
      },
    };
  }

  session.selected_hotel_id = target.id;
  // Preserve last_hotels list or ensure target is included for UI modal binding
  if (!session.last_hotels.some((h) => h.id === target.id)) {
    session.last_hotels = [target, ...session.last_hotels].slice(0, 10);
  }

  const trip = session.trip_profile;
  return {
    name: 'open_booking_builder',
    ok: true,
    hotels: [target],
    booking_hotel_id: target.id,
    data: {
      booking_form_opened_not_reserved: true,
      important_note:
        'Only the booking request form is opened in the UI. Flight tickets and hotel rooms are NOT actually purchased/booked yet until the user submits the form and a manager confirms.',
      hotel: summarizeHotelForModel(target, trip.nights, trip.default_currency, undefined, fx),
      trip_params: {
        departure_city: trip.departure_city,
        date_from: trip.date_from ?? null,
        date_to: trip.date_to ?? null,
        nights: trip.nights,
        adults: trip.adults,
        children: trip.children,
      },
    },
  };
}

export async function executeToolCall(
  call: ToolCallInput,
  ctx: ToolExecutionContext
): Promise<ToolExecutionResult> {
  const args = call.args && typeof call.args === 'object' ? call.args : {};
  try {
    const fx = await getFxRatesSnapshot();
    switch (call.name) {
      case 'search_hotels':
        return await handleSearchHotels(args, ctx.session, fx);
      case 'search_destinations':
        return await handleSearchDestinations(args);
      case 'search_city_events':
        return await handleSearchCityEvents(args, ctx.session, fx);
      case 'search_nearby_places':
        return await handleSearchNearbyPlaces(args, ctx.session, fx);
      case 'get_hotel_details':
        return await handleGetHotelDetails(args, ctx.session, fx);
      case 'compare_hotels':
        return await handleCompareHotels(args, ctx.session, fx);
      case 'get_more_hotels':
        return await handleGetMoreHotels(args, ctx.session, fx);
      case 'search_by_vibe':
        return await handleSearchByVibe(args, ctx.session, fx);
      case 'open_booking_builder':
        return await handleOpenBookingBuilder(args, ctx.session, fx);
      default:
        return {
          name: call.name,
          ok: false,
          error_code: 'UNKNOWN_TOOL',
          data: { error: `Tool "${call.name}" does not exist.` },
        };
    }
  } catch (err) {
    return {
      name: call.name,
      ok: false,
      error_code: 'TOOL_EXECUTION_ERROR',
      data: {
        error: err instanceof Error ? err.message : 'Database/tool execution error',
      },
    };
  }
}
