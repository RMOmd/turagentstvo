import { getAllCountries, getHotelById, searchHotels } from '../hotels-repo';
import { EventSearchParams, searchCityEvents } from '../events-repo';
import type { CityEvent, Hotel, HotelSearchParams } from '@/types/travel';
import {
  runTravelAgent,
  type AgentDependencies,
  type TravelAgentResult,
} from '../ai/gemini-agent';
import type { ChatCurrency, PaginationState } from '../ai/gemini-types';

export type { ChatCurrency };

export interface AgentQueryContext {
  session_id?: string;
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
}

export interface AgentResponse {
  reply: string;
  hotels: Hotel[];
  events?: CityEvent[];
  tools_used?: string[];
  applied_filters: HotelSearchParams;
  display_currency?: ChatCurrency;
  follow_up_questions: string[];
  booking_hotel_id?: number;
  session_id?: string;
  pagination?: PaginationState;
  selected_hotel_id?: number | null;
  clarification_required?: boolean;
  error_code?: string;
}

/**
 * Явные серверные инструменты AI-агента над локальной SQLite БД
 */
export const AGENT_TOOLS = {
  search_hotels: (args: HotelSearchParams): Promise<Hotel[]> => searchHotels(args),
  search_city_events: (args: EventSearchParams): Promise<CityEvent[]> => searchCityEvents(args),
  get_hotel_by_id: (id: number): Promise<Hotel | null> => getHotelById(id),
  get_all_countries: () => getAllCountries(),
};

/**
 * Единая точка входа в Gemini AI Travel Agent.
 * Заменяет устаревший regex-парсер на полноценный агентный цикл с Function Calling.
 */
export async function handleTravelAgentQuery(
  message: string,
  context?: AgentQueryContext,
  deps?: AgentDependencies
): Promise<AgentResponse> {
  const result: TravelAgentResult = await runTravelAgent(
    {
      message,
      session_id: context?.session_id,
      channel: 'text',
      client_context: context,
    },
    deps
  );

  return {
    reply: result.reply,
    hotels: result.hotels,
    events: result.events,
    tools_used: result.tools_used,
    applied_filters: result.applied_filters,
    display_currency: result.display_currency,
    follow_up_questions: result.follow_up_questions,
    booking_hotel_id: result.booking_hotel_id,
    session_id: result.session_id,
    pagination: result.pagination,
    selected_hotel_id: result.selected_hotel_id,
    clarification_required: result.clarification_required,
    error_code: result.error_code,
  };
}
