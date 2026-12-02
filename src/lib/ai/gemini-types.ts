import type { BeachSurface, CityEvent, Hotel, HotelSearchParams, PriceTier, WorldRegion } from '@/types/travel';

export type ChatCurrency = 'MDL' | 'USD' | 'EUR';
export type ExtendedCurrency = ChatCurrency | 'RUB';
export type AgentChannel = 'text' | 'voice';

export interface AgentTripProfile {
  departure_city: string;
  date_from?: string;
  date_to?: string;
  adults: number;
  children: number;
  nights: number;
  default_currency: ChatCurrency;
}

/**
 * Partial update patch over HotelSearchParams:
 * - undefined => keep previous value unchanged
 * - null => explicitly remove this filter constraint
 * - value => set/replace this filter constraint
 */
export interface FilterPatch {
  q?: string | null;
  country?: string | null;
  countries?: string[] | null;
  city?: string | null;
  cities?: string[] | null;
  region?: WorldRegion | null;
  vibe?: string | null;
  vibes?: string[] | null;
  beach_surface?: BeachSurface | null;
  price_tier?: PriceTier | null;
  max_sea_distance_m?: number | null;
  max_history_distance_km?: number | null;
  max_price_night_rub?: number | null;
  min_food_score?: number | null;
  min_quiet_score?: number | null;
  min_kids_score?: number | null;
  min_score?: number | null;
  min_stars?: number | null;
  no_visa?: boolean | null;
  near_events?: boolean | null;
  has_heated_pool?: boolean | null;
  date_from?: string | null;
  date_to?: string | null;
  sort_by?: HotelSearchParams['sort_by'] | null;
  sort_dir?: 'asc' | 'desc' | null;
  limit?: number | null;
}

export interface AgentHistoryTurn {
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  summary?: string;
}

export interface ActiveLandmarkState {
  label: string;
  country: string;
  lat: number;
  lng: number;
}

export interface PaginationState {
  page_size: number;
  offset: number;
  has_more: boolean;
  total_shown: number;
}

export interface ServerSessionState {
  session_id: string;
  history: AgentHistoryTurn[];
  history_summary?: string;
  active_filters: HotelSearchParams;
  budget_currency?: ChatCurrency | null;
  trip_profile: AgentTripProfile;
  shown_hotel_ids: number[];
  last_hotels: Hotel[];
  last_events: CityEvent[];
  last_landmark?: ActiveLandmarkState | null;
  selected_hotel_id?: number | null;
  pagination: PaginationState;
  updated_at: string;
}

export interface ToolCallInput {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolExecutionContext {
  session: ServerSessionState;
  request_id: string;
}

export interface ToolExecutionResult {
  name: string;
  ok: boolean;
  data: Record<string, unknown>;
  hotels?: Hotel[];
  events?: CityEvent[];
  booking_hotel_id?: number;
  clarification_required?: boolean;
  error_code?: string;
}

export interface StructuredAgentLog {
  ts: string;
  request_id: string;
  session_id: string;
  channel: AgentChannel;
  model: string;
  fallback_used: boolean;
  duration_ms: number;
  gemini_calls: number;
  tool_calls: number;
  tools_used: string[];
  hotels_found: number;
  events_found: number;
  error_code?: string;
  usage?: {
    prompt_tokens?: number;
    candidates_tokens?: number;
    total_tokens?: number;
  };
}

export interface AgentExecutionInput {
  message: string;
  session_id?: string;
  channel?: AgentChannel;
  client_context?: {
    previous_filters?: HotelSearchParams;
    previous_hotels?: Array<Pick<Hotel, 'id'> & Partial<Hotel>>;
    exclude_hotel_ids?: number[];
    selected_country?: string;
    departure_city?: string;
    date_from?: string;
    date_to?: string;
    adults?: number;
    children?: number;
    nights?: number;
    default_currency?: ChatCurrency;
  };
}

export interface GeminiContentPart {
  text?: string;
  functionCall?: {
    id?: string;
    name?: string;
    args?: Record<string, unknown>;
  };
  functionResponse?: {
    id?: string;
    name: string;
    response: Record<string, unknown>;
  };
}

export interface GeminiConversationContent {
  role: 'user' | 'model' | 'tool';
  parts: GeminiContentPart[];
}

export interface GeminiRawCallResponse {
  text?: string;
  functionCalls?: Array<{
    id?: string;
    name?: string;
    args?: Record<string, unknown>;
  }>;
  modelContent?: unknown;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

export interface GeminiRunnerParams {
  model: string;
  systemInstruction: string;
  contents: unknown[];
  temperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
}

export interface GeminiRunner {
  generateWithTools(params: GeminiRunnerParams): Promise<GeminiRawCallResponse>;
}
