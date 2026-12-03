import crypto from 'node:crypto';
import { getAppDb } from '@/lib/db';
import { getHotelById } from '@/lib/hotels-repo';
import type { Hotel, HotelSearchParams } from '@/types/travel';
import { getGeminiConfig } from './gemini-config';
import type {
  AgentExecutionInput,
  AgentTripProfile,
  FilterPatch,
  ServerSessionState,
} from './gemini-types';

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createDefaultTripProfile(
  clientCtx?: AgentExecutionInput['client_context']
): AgentTripProfile {
  const nights =
    typeof clientCtx?.nights === 'number' && Number.isFinite(clientCtx.nights)
      ? Math.min(60, Math.max(1, Math.round(clientCtx.nights)))
      : 7;
  const adults =
    typeof clientCtx?.adults === 'number' && Number.isFinite(clientCtx.adults)
      ? Math.min(12, Math.max(1, Math.round(clientCtx.adults)))
      : 2;
  const children =
    typeof clientCtx?.children === 'number' && Number.isFinite(clientCtx.children)
      ? Math.min(10, Math.max(0, Math.round(clientCtx.children)))
      : 0;
  const currency =
    clientCtx?.default_currency === 'USD' ||
    clientCtx?.default_currency === 'EUR' ||
    clientCtx?.default_currency === 'MDL'
      ? clientCtx.default_currency
      : 'MDL';

  return {
    departure_city:
      typeof clientCtx?.departure_city === 'string' && clientCtx.departure_city.trim()
        ? clientCtx.departure_city.trim().slice(0, 80)
        : 'Кишинёв (RMO)',
    date_from: isIsoDate(clientCtx?.date_from) ? clientCtx.date_from : undefined,
    date_to: isIsoDate(clientCtx?.date_to) ? clientCtx.date_to : undefined,
    adults,
    children,
    nights,
    default_currency: currency,
  };
}

export function isIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

export function generateSessionId(): string {
  return crypto.randomUUID();
}

export function sanitizeUserMessage(raw: string, maxChars: number): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxChars);
}

async function purgeExpiredSessions(): Promise<void> {
  try {
    const db = await getAppDb();
    await db.run('DELETE FROM ai_chat_sessions WHERE expires_at < ?', [new Date().toISOString()]);
  } catch {
    // Non-fatal cleanup
  }
}

function hydrateSessionRow(rawJson: string, sessionId: string): ServerSessionState | null {
  try {
    const parsed = JSON.parse(rawJson) as Partial<ServerSessionState>;
    if (!parsed || typeof parsed !== 'object') return null;

    const lastHotels = Array.isArray(parsed.last_hotels)
      ? parsed.last_hotels.slice(0, 20).filter((h): h is Hotel => Boolean(h && typeof h.id === 'number'))
      : [];

    return {
      session_id: sessionId,
      history: Array.isArray(parsed.history) ? parsed.history.slice(-20) : [],
      history_summary: typeof parsed.history_summary === 'string' ? parsed.history_summary : undefined,
      active_filters:
        parsed.active_filters && typeof parsed.active_filters === 'object' ? parsed.active_filters : {},
      budget_currency:
        parsed.budget_currency === 'USD' ||
        parsed.budget_currency === 'EUR' ||
        parsed.budget_currency === 'MDL'
          ? parsed.budget_currency
          : null,
      trip_profile: parsed.trip_profile || createDefaultTripProfile(),
      shown_hotel_ids: Array.isArray(parsed.shown_hotel_ids)
        ? parsed.shown_hotel_ids.filter((id): id is number => Number.isInteger(id) && id > 0).slice(-300)
        : [],
      last_hotels: lastHotels,
      last_events: Array.isArray(parsed.last_events) ? parsed.last_events.slice(0, 20) : [],
      last_landmark: parsed.last_landmark ?? null,
      selected_hotel_id: typeof parsed.selected_hotel_id === 'number' ? parsed.selected_hotel_id : null,
      pagination: parsed.pagination || { page_size: 3, offset: 0, has_more: false, total_shown: 0 },
      updated_at: typeof parsed.updated_at === 'string' ? parsed.updated_at : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function loadOrCreateSession(input: AgentExecutionInput): Promise<ServerSessionState> {
  await purgeExpiredSessions();
  const db = await getAppDb();
  const nowIso = new Date().toISOString();

  const candidateId = input.session_id?.trim();
  const validUuid = candidateId && UUID_V4_RE.test(candidateId) ? candidateId : undefined;

  if (validUuid) {
    const row = await db.get<{ state_json?: string; expires_at?: string }>(
      'SELECT state_json, expires_at FROM ai_chat_sessions WHERE session_id = ? LIMIT 1',
      [validUuid]
    );

    if (row?.state_json && (!row.expires_at || row.expires_at >= nowIso)) {
      const existing = hydrateSessionRow(row.state_json, validUuid);
      if (existing) {
        // Merge explicitly safe UI trip parameters (dates, departure city, currency, party size)
        const trip = existing.trip_profile;
        const ctx = input.client_context;
        if (ctx) {
          if (typeof ctx.departure_city === 'string' && ctx.departure_city.trim()) {
            trip.departure_city = ctx.departure_city.trim().slice(0, 80);
          }
          if (isIsoDate(ctx.date_from)) trip.date_from = ctx.date_from;
          if (isIsoDate(ctx.date_to)) trip.date_to = ctx.date_to;
          if (typeof ctx.nights === 'number' && Number.isFinite(ctx.nights) && ctx.nights > 0) {
            trip.nights = Math.min(60, Math.round(ctx.nights));
          }
          if (typeof ctx.adults === 'number' && Number.isFinite(ctx.adults) && ctx.adults > 0) {
            trip.adults = Math.min(12, Math.round(ctx.adults));
          }
          if (typeof ctx.children === 'number' && Number.isFinite(ctx.children) && ctx.children >= 0) {
            trip.children = Math.min(10, Math.round(ctx.children));
          }
          if (
            ctx.default_currency === 'USD' ||
            ctx.default_currency === 'EUR' ||
            ctx.default_currency === 'MDL'
          ) {
            trip.default_currency = ctx.default_currency;
          }
        }
        return existing;
      }
    }
  }

  // Сервер сам выдаёт UUID сессии: неизвестный или неподтверждённый клиентский ID не принимается
  const sessionId = generateSessionId();
  const tripProfile = createDefaultTripProfile(input.client_context);
  const initialFilters: HotelSearchParams = {};
  if (tripProfile.date_from) initialFilters.date_from = tripProfile.date_from;
  if (tripProfile.date_to) initialFilters.date_to = tripProfile.date_to;

  // Backward-compatible bootstrap only if caller had no session_id yet
  const ctx = input.client_context;
  const shownIds: number[] = [];
  const lastHotels: Hotel[] = [];

  if (ctx?.selected_country && typeof ctx.selected_country === 'string') {
    initialFilters.country = ctx.selected_country.trim().slice(0, 60);
  }
  if (ctx?.previous_filters && typeof ctx.previous_filters === 'object') {
    const p = ctx.previous_filters;
    if (typeof p.country === 'string') initialFilters.country = p.country.slice(0, 60);
    if (Array.isArray(p.countries)) initialFilters.countries = p.countries.slice(0, 10);
    if (typeof p.city === 'string') initialFilters.city = p.city.slice(0, 60);
    if (Array.isArray(p.cities)) initialFilters.cities = p.cities.slice(0, 10);
    if (typeof p.min_stars === 'number') initialFilters.min_stars = p.min_stars;
    if (typeof p.min_score === 'number') initialFilters.min_score = p.min_score;
    if (typeof p.max_price_night_rub === 'number') initialFilters.max_price_night_rub = p.max_price_night_rub;
    if (typeof p.max_sea_distance_m === 'number') initialFilters.max_sea_distance_m = p.max_sea_distance_m;
    if (typeof p.beach_surface === 'string') initialFilters.beach_surface = p.beach_surface;
    if (typeof p.vibe === 'string') initialFilters.vibe = p.vibe;
    if (typeof p.sort_by === 'string') initialFilters.sort_by = p.sort_by;
    if (p.sort_dir === 'asc' || p.sort_dir === 'desc') initialFilters.sort_dir = p.sort_dir;
  }

  if (Array.isArray(ctx?.previous_hotels)) {
    for (const h of ctx.previous_hotels.slice(0, 20)) {
      if (h && Number.isInteger(h.id) && h.id > 0) {
        const verified = await getHotelById(h.id);
        if (verified) {
          lastHotels.push(verified);
          if (!shownIds.includes(verified.id)) shownIds.push(verified.id);
        }
      }
    }
  }

  if (Array.isArray(ctx?.exclude_hotel_ids)) {
    for (const id of ctx.exclude_hotel_ids.slice(0, 150)) {
      if (Number.isInteger(id) && id > 0 && !shownIds.includes(id)) {
        shownIds.push(id);
      }
    }
  }

  return {
    session_id: sessionId,
    history: [],
    active_filters: initialFilters,
    trip_profile: tripProfile,
    shown_hotel_ids: shownIds,
    last_hotels: lastHotels,
    last_events: [],
    last_landmark: null,
    selected_hotel_id: null,
    pagination: {
      page_size: 3,
      offset: shownIds.length,
      has_more: false,
      total_shown: shownIds.length,
    },
    updated_at: nowIso,
  };
}

export async function saveSession(session: ServerSessionState): Promise<void> {
  const db = await getAppDb();
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresIso = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  session.updated_at = nowIso;

  const serialized = JSON.stringify({
    ...session,
    shown_hotel_ids: session.shown_hotel_ids.slice(-300),
    last_hotels: session.last_hotels.slice(0, 20),
    last_events: session.last_events.slice(0, 20),
  });

  await db.run(
    `INSERT INTO ai_chat_sessions (session_id, state_json, created_at, updated_at, expires_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(session_id) DO UPDATE SET
       state_json = excluded.state_json,
       updated_at = excluded.updated_at,
       expires_at = excluded.expires_at`,
    [session.session_id, serialized, nowIso, nowIso, expiresIso]
  );
}

/**
 * Применяет частичный патч фильтров:
 * - undefined => оставить как было
 * - null => удалить конкретное ограничение
 * - значение => обновить конкретное ограничение
 */
export function applyFilterPatch(
  current: HotelSearchParams,
  patch: FilterPatch,
  tripProfile: AgentTripProfile,
  options: { reset?: boolean } = {}
): HotelSearchParams {
  const next: HotelSearchParams = options.reset ? {} : { ...current };

  if (options.reset) {
    if (tripProfile.date_from) next.date_from = tripProfile.date_from;
    if (tripProfile.date_to) next.date_to = tripProfile.date_to;
  }

  const scalarKeys: Array<keyof FilterPatch> = [
    'q',
    'region',
    'beach_surface',
    'price_tier',
    'max_sea_distance_m',
    'max_history_distance_km',
    'max_price_night_rub',
    'min_food_score',
    'min_quiet_score',
    'min_kids_score',
    'min_score',
    'min_stars',
    'no_visa',
    'near_events',
    'has_heated_pool',
    'date_from',
    'date_to',
    'sort_by',
    'sort_dir',
    'limit',
  ];

  for (const key of scalarKeys) {
    const val = patch[key];
    if (val === undefined) continue;
    if (val === null) {
      delete next[key as keyof HotelSearchParams];
    } else {
      (next as Record<string, unknown>)[key] = val;
    }
  }

  const prevCountrySig = (current.countries ?? (current.country ? [current.country] : []))
    .slice()
    .sort()
    .join('|');

  // Countries vs single country mutually synchronized
  if (patch.countries !== undefined) {
    if (patch.countries === null || patch.countries.length === 0) {
      delete next.countries;
      delete next.country;
    } else if (patch.countries.length === 1) {
      next.country = patch.countries[0];
      delete next.countries;
    } else {
      next.countries = patch.countries;
      delete next.country;
    }
  } else if (patch.country !== undefined) {
    if (patch.country === null) {
      delete next.country;
      delete next.countries;
    } else {
      next.country = patch.country;
      delete next.countries;
    }
  }

  const nextCountrySig = (next.countries ?? (next.country ? [next.country] : []))
    .slice()
    .sort()
    .join('|');
  const countryChanged = prevCountrySig !== nextCountrySig;

  // Cities vs single city mutually synchronized (auto-clear stale city when country changes)
  if (patch.cities !== undefined) {
    if (patch.cities === null || patch.cities.length === 0) {
      delete next.cities;
      delete next.city;
    } else if (patch.cities.length === 1) {
      next.city = patch.cities[0];
      delete next.cities;
    } else {
      next.cities = patch.cities;
      delete next.city;
    }
  } else if (patch.city !== undefined) {
    if (patch.city === null) {
      delete next.city;
      delete next.cities;
    } else {
      next.city = patch.city;
      delete next.cities;
    }
  } else if (countryChanged) {
    delete next.city;
    delete next.cities;
  }

  // Vibes vs single vibe mutually synchronized
  if (patch.vibes !== undefined) {
    if (patch.vibes === null || patch.vibes.length === 0) {
      delete next.vibes;
      delete next.vibe;
    } else if (patch.vibes.length === 1) {
      next.vibe = patch.vibes[0];
      delete next.vibes;
    } else {
      next.vibes = patch.vibes;
      delete next.vibe;
    }
  } else if (patch.vibe !== undefined) {
    if (patch.vibe === null) {
      delete next.vibe;
      delete next.vibes;
    } else {
      next.vibe = patch.vibe;
      delete next.vibes;
    }
  }

  return next;
}

export function appendHistoryTurn(
  session: ServerSessionState,
  role: 'user' | 'model',
  text: string
): void {
  const cfg = getGeminiConfig();
  const clean = sanitizeUserMessage(text, 2500);
  if (!clean) return;

  session.history.push({
    role,
    text: clean,
    timestamp: new Date().toISOString(),
  });

  // Compact oldest turns into summary if count or char budget is exceeded
  while (
    session.history.length > cfg.maxHistoryTurns ||
    session.history.reduce((sum, h) => sum + h.text.length, 0) > cfg.maxHistoryChars
  ) {
    const removed = session.history.shift();
    if (!removed) break;
    if (removed.role === 'user') {
      const snippet = removed.text.slice(0, 120);
      session.history_summary = session.history_summary
        ? `${session.history_summary} | ${snippet}`.slice(-600)
        : snippet;
    }
  }
}

export function buildContextDigestForPrompt(session: ServerSessionState): string {
  const f = session.active_filters;
  const activeParts: string[] = [];

  if (f.countries?.length) activeParts.push(`countries=${f.countries.join(', ')}`);
  else if (f.country) activeParts.push(`country=${f.country}`);

  if (f.cities?.length) activeParts.push(`cities=${f.cities.join(', ')}`);
  else if (f.city) activeParts.push(`city=${f.city}`);

  if (f.region) activeParts.push(`region=${f.region}`);
  if (f.min_stars !== undefined) activeParts.push(`min_stars=${f.min_stars}`);
  if (f.min_score !== undefined) activeParts.push(`min_score=${f.min_score}`);
  if (f.min_food_score !== undefined) activeParts.push(`min_food_score=${f.min_food_score}`);
  if (f.min_quiet_score !== undefined) activeParts.push(`min_quiet_score=${f.min_quiet_score}`);
  if (f.min_kids_score !== undefined) activeParts.push(`min_kids_score=${f.min_kids_score}`);
  if (f.max_price_night_rub !== undefined) activeParts.push(`max_price_night_rub=${f.max_price_night_rub}`);
  if (f.max_sea_distance_m !== undefined) activeParts.push(`max_sea_distance_m=${f.max_sea_distance_m}`);
  if (f.beach_surface) activeParts.push(`beach_surface=${f.beach_surface}`);
  if (f.vibes?.length) activeParts.push(`vibes=${f.vibes.join(',')}`);
  else if (f.vibe) activeParts.push(`vibe=${f.vibe}`);
  if (f.no_visa) activeParts.push('no_visa=true');
  if (f.near_events) activeParts.push('near_events=true');
  if (f.has_heated_pool) activeParts.push('has_heated_pool=true');
  if (f.sort_by) activeParts.push(`sort=${f.sort_by}:${f.sort_dir || 'default'}`);

  const lastHotelsDigest =
    session.last_hotels.length > 0
      ? session.last_hotels
          .map(
            (h, i) =>
              `#${i + 1} [id=${h.id}] ${h.name} (${h.country}, ${h.city}, ${h.stars}*, score=${(h.final_score_10 ?? h.overall_score).toFixed(1)}, food=${h.food_score}, sea=${h.sea_distance_m}m, beach=${h.beach_surface})`
          )
          .join('; ')
      : 'none';

  return [
    `[TRUSTED_SERVER_STATE]`,
    `trip_profile: departure=${session.trip_profile.departure_city}, dates=${session.trip_profile.date_from || 'unset'}..${session.trip_profile.date_to || 'unset'}, nights=${session.trip_profile.nights}, adults=${session.trip_profile.adults}, children=${session.trip_profile.children}, ui_display_currency=${session.trip_profile.default_currency} (display preference only; NEVER override an explicit currency or symbol like $ / EUR / MDL in the user's message!)`,
    `active_filters: ${activeParts.length ? activeParts.join('; ') : 'none'}`,
    `active_landmark: ${session.last_landmark ? `${session.last_landmark.label} (${session.last_landmark.country})` : 'none'}`,
    `shown_hotel_ids_count: ${session.shown_hotel_ids.length}`,
    `last_hotels_shown: ${lastHotelsDigest}`,
    session.history_summary ? `earlier_summary: ${session.history_summary}` : '',
    `[/TRUSTED_SERVER_STATE]`,
  ]
    .filter(Boolean)
    .join('\n');
}
