import { Type, type FunctionDeclaration } from '@google/genai';

export const VIBE_VALUES = [
  'quiet',
  'family',
  'adults_only',
  'gastronomy',
  'sightseeing',
  'beach',
  'nature',
  'romantic',
  'active',
  'luxury',
  'budget',
] as const;

export const BEACH_SURFACE_VALUES = [
  'sand',
  'pebble',
  'sand_pebble',
  'pontoon',
  'coral',
  'none',
] as const;

export const SORT_BY_VALUES = [
  'final_score_10',
  'overall_score',
  'base_price_night_rub',
  'sea_distance_m',
  'history_distance_km',
  'event_distance_km',
  'food_score',
  'beach_score',
  'quiet_score',
  'kids_score',
  'stars',
  'total_reviews',
] as const;

export const EVENT_CATEGORY_VALUES = [
  'concert',
  'festival',
  'sport',
  'exhibition',
  'city_event',
] as const;

export const CLEARABLE_FILTER_FIELDS = [
  'country',
  'countries',
  'city',
  'cities',
  'region',
  'budget',
  'min_stars',
  'min_score',
  'min_food_score',
  'min_quiet_score',
  'min_kids_score',
  'max_sea_distance_m',
  'max_history_distance_km',
  'beach_surface',
  'vibe',
  'no_visa',
  'near_events',
  'has_heated_pool',
  'landmark',
] as const;

export const GEMINI_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'search_hotels',
    description:
      'Search real hotels in the local AERO // ROUTE database. Uses partial filter inheritance by default: any omitted filter keeps its value from previous turns unless reset_all=true or listed in clear_filters. Supports single/multiple countries, cities, budget conversion, scores, beach type, vibe, and filtering within previous_hotels.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reset_all: {
          type: Type.BOOLEAN,
          description: 'Set true ONLY when user explicitly asks to start over / forget previous filters.',
        },
        clear_filters: {
          type: Type.ARRAY,
          items: { type: Type.STRING, enum: [...CLEARABLE_FILTER_FIELDS] },
          description: 'Specific filter fields to explicitly remove (e.g. ["budget"] when user says "without budget limit").',
        },
        query: {
          type: Type.STRING,
          description: 'Free-text hotel name or keyword match if user asks for a specific hotel by name.',
        },
        countries: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'One or more countries in Russian, English, or ISO code (e.g. ["Испания", "Италия", "Греция"] or ["Турция"]).',
        },
        cities: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'One or more cities or resorts (e.g. ["Barcelona", "Milano"] or ["Анталья"]).',
        },
        region: {
          type: Type.STRING,
          enum: ['Europe', 'Asia', 'Middle East', 'Africa', 'Americas', 'Oceania'],
          description: 'World region filter when user picks a broad region.',
        },
        min_stars: {
          type: Type.INTEGER,
          description: 'Minimum hotel stars (1..5).',
        },
        min_score: {
          type: Type.NUMBER,
          description: 'Minimum overall rating out of 10 (0..10, e.g. 9.0).',
        },
        min_food_score: {
          type: Type.NUMBER,
          description: 'Minimum food rating out of 10 (e.g. 8.5 or 9.0).',
        },
        min_quiet_score: {
          type: Type.NUMBER,
          description: 'Minimum quietness rating out of 10.',
        },
        min_kids_score: {
          type: Type.NUMBER,
          description: 'Minimum family/kids score out of 10.',
        },
        budget_amount: {
          type: Type.NUMBER,
          description: 'Numeric budget amount stated by the user.',
        },
        budget_currency: {
          type: Type.STRING,
          description: 'Currency code or symbol mentioned by the user (EUR, USD, MDL, RUB). Leave omitted if user gave a number without currency.',
        },
        budget_scope: {
          type: Type.STRING,
          enum: ['total_trip', 'per_night', 'per_person_total', 'per_person_per_night'],
          description: 'Whether the budget applies to the whole trip, per night, or per person.',
        },
        nights: {
          type: Type.INTEGER,
          description: 'Number of nights mentioned in the query if different from session profile.',
        },
        max_sea_distance_m: {
          type: Type.INTEGER,
          description: 'Maximum distance to sea in meters (e.g. 150 for first line / close to beach).',
        },
        max_history_distance_km: {
          type: Type.NUMBER,
          description: 'Maximum distance to historical center in km.',
        },
        beach_surface: {
          type: Type.STRING,
          enum: [...BEACH_SURFACE_VALUES],
          description: 'Preferred beach surface type.',
        },
        vibes: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Vibe tags: quiet, family, adults_only, gastronomy, sightseeing, beach, nature.',
        },
        no_visa: {
          type: Type.BOOLEAN,
          description: 'Set true if user requires visa-free travel.',
        },
        near_events: {
          type: Type.BOOLEAN,
          description: 'Set true if user wants hotels near city events/festivals/concerts.',
        },
        has_heated_pool: {
          type: Type.BOOLEAN,
          description: 'Set true if user specifically asks for a heated swimming pool.',
        },
        date_from: {
          type: Type.STRING,
          description: 'Optional trip start date YYYY-MM-DD.',
        },
        date_to: {
          type: Type.STRING,
          description: 'Optional trip end date YYYY-MM-DD.',
        },
        only_from_previous_results: {
          type: Type.BOOLEAN,
          description: 'Set true when user refines or re-sorts the already shown hotels (e.g. "which of them have good food?").',
        },
        sort_by: {
          type: Type.STRING,
          enum: [...SORT_BY_VALUES],
          description: 'Sort metric.',
        },
        sort_dir: {
          type: Type.STRING,
          enum: ['asc', 'desc'],
          description: 'Sort direction.',
        },
        limit: {
          type: Type.INTEGER,
          description: 'How many hotels to return (1..20, default 3).',
        },
      },
    },
  },
  {
    name: 'search_destinations',
    description:
      'Inspect available countries, regions, cities, visa rules from Moldova/RMO, average flight hours, and hotel counts from the database. Never guess destinations not returned here.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        countries: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional country names/aliases to check.',
        },
        region: {
          type: Type.STRING,
          enum: ['Europe', 'Asia', 'Middle East', 'Africa', 'Americas', 'Oceania'],
          description: 'Optional region filter (e.g. Asia, Europe).',
        },
        no_visa_only: {
          type: Type.BOOLEAN,
          description: 'Only countries without visa requirements.',
        },
        max_flight_hours: {
          type: Type.NUMBER,
          description: 'Maximum average flight duration in hours from Chisinau (RMO).',
        },
        vibe: {
          type: Type.STRING,
          description: 'Optional vibe keyword to match destination vibe tags.',
        },
      },
    },
  },
  {
    name: 'search_city_events',
    description:
      'Find real concerts, festivals, sports matches, exhibitions, or city events from the database, and optionally match nearby hotels.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        countries: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional countries filter.',
        },
        cities: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional cities filter (e.g. ["Barcelona"] or ["Rome"]).',
        },
        categories: {
          type: Type.ARRAY,
          items: { type: Type.STRING, enum: [...EVENT_CATEGORY_VALUES] },
          description: 'Event categories (support multiple categories at once).',
        },
        date_from: {
          type: Type.STRING,
          description: 'Start date YYYY-MM-DD.',
        },
        date_to: {
          type: Type.STRING,
          description: 'End date YYYY-MM-DD.',
        },
        include_nearby_hotels: {
          type: Type.BOOLEAN,
          description: 'When true, also return hotels sorted by real haversine distance to matched events while respecting active hotel filters.',
        },
        hotel_limit: {
          type: Type.INTEGER,
          description: 'Number of nearby hotels to return (1..20, default 3).',
        },
      },
    },
  },
  {
    name: 'search_nearby_places',
    description:
      'Find real hotels sorted by haversine distance to a landmark, monument, city center, or event venue (e.g. Colosseum Rome vs El Jem Tunisia, Giza Pyramids, Acropolis, Sagrada Familia, Burj Khalifa, Pamukkale).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        place_query: {
          type: Type.STRING,
          description: 'Name of landmark, historical site, city center, or venue.',
        },
        country_hint: {
          type: Type.STRING,
          description: 'Optional country to disambiguate landmarks.',
        },
        lat: {
          type: Type.NUMBER,
          description: 'Optional explicit latitude if already known.',
        },
        lng: {
          type: Type.NUMBER,
          description: 'Optional explicit longitude if already known.',
        },
        radius_km: {
          type: Type.NUMBER,
          description: 'Optional max distance filter in km (0.5..150).',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Number of closest hotels to return (1..20, default 3).',
        },
      },
      required: ['place_query'],
    },
  },
  {
    name: 'get_hotel_details',
    description:
      'Fetch complete factual details and verified review snippets for one specific hotel from the database by hotel_id or 1-based position in last shown hotels.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        hotel_id: {
          type: Type.INTEGER,
          description: 'Exact numeric hotel ID.',
        },
        position_in_last_results: {
          type: Type.INTEGER,
          description: '1-based index from last_hotels_shown (e.g. 1 for first, 2 for second).',
        },
      },
    },
  },
  {
    name: 'compare_hotels',
    description:
      'Compare 2 or 3 hotels side-by-side using real metrics from the database (rating, food, beach surface, sea distance, center distance, price, kids, quietness).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        hotel_ids: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER },
          description: '2 or 3 exact numeric hotel IDs.',
        },
        positions: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER },
          description: '2 or 3 1-based positions from last_hotels_shown (e.g. [1, 3]).',
        },
      },
    },
  },
  {
    name: 'get_more_hotels',
    description:
      'Paginate to the next unseen batch of hotels using current active search filters and sorting, automatically excluding all previously shown hotels.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: {
          type: Type.INTEGER,
          description: 'How many additional hotels to return (1..20, default 3).',
        },
        min_stars: {
          type: Type.INTEGER,
          description: 'Optional additional filter update when user asks "more, but 5 stars only".',
        },
        countries: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional country override when user asks "show more in Turkey" while preserving all other filters.',
        },
        sort_by: {
          type: Type.STRING,
          enum: [...SORT_BY_VALUES],
          description: 'Optional sort override.',
        },
      },
    },
  },
  {
    name: 'search_by_vibe',
    description:
      'Semantic vacation-style search mapped cleanly to verified DB scores and tags (quiet, family, adults_only, gastronomy, sightseeing, beach, nature, romantic, active, luxury, budget). Preserves active destination/budget filters unless overridden.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        styles: {
          type: Type.ARRAY,
          items: { type: Type.STRING, enum: [...VIBE_VALUES] },
          description: 'One or more vacation styles requested by the user.',
        },
        countries: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional country filter.',
        },
        cities: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional city filter.',
        },
        avoid_large_crowds: {
          type: Type.BOOLEAN,
          description: 'Prefer quieter hotels when user avoids noisy crowds.',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Number of hotels to return (1..20, default 3).',
        },
      },
      required: ['styles'],
    },
  },
  {
    name: 'open_booking_builder',
    description:
      'Prepare and open the existing AERO // ROUTE tour booking form for a specific hotel (by hotel_id or 1-based position in last results). Does NOT finalize payment or reserve a ticket.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        hotel_id: {
          type: Type.INTEGER,
          description: 'Exact numeric hotel ID.',
        },
        position_in_last_results: {
          type: Type.INTEGER,
          description: '1-based index from last_hotels_shown (e.g. 2 for "второй отель").',
        },
      },
    },
  },
];

export function asStringArray(raw: unknown, maxLen = 10): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items = raw
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim())
    .filter(Boolean)
    .slice(0, maxLen);
  return items.length > 0 ? items : undefined;
}

export function asNumberArray(raw: unknown, maxLen = 10): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const nums = raw
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, maxLen);
  return nums.length > 0 ? nums : undefined;
}

export function clampNum(raw: unknown, min: number, max: number): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(max, Math.max(min, n));
}

export function clampInt(raw: unknown, min: number, max: number): number | undefined {
  const n = clampNum(raw, min, max);
  return n === undefined ? undefined : Math.round(n);
}
