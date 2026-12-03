import crypto from 'node:crypto';
import type { CityEvent, Hotel, HotelSearchParams } from '@/types/travel';
import { GoogleGeminiRunner, callGeminiWithResilience } from './gemini-client';
import { getGeminiConfig, type GeminiConfig } from './gemini-config';
import { detectAmbiguousBudgetFastPath } from './gemini-budget';
import {
  appendHistoryTurn,
  buildContextDigestForPrompt,
  loadOrCreateSession,
  sanitizeUserMessage,
  saveSession,
} from './gemini-context';
import {
  GeminiAgentError,
  classifyGeminiError,
  getUserFriendlyErrorMessage,
  sanitizeSensitiveText,
} from './gemini-errors';
import { buildSystemInstruction } from './gemini-system-prompt';
import { executeToolCall } from './gemini-tools';
import { consumeDailyModelCallBudget } from './usage-budget';
import type {
  AgentChannel,
  AgentExecutionInput,
  ChatCurrency,
  GeminiRunner,
  PaginationState,
  ServerSessionState,
  StructuredAgentLog,
} from './gemini-types';

export interface TravelAgentResult {
  reply: string;
  hotels: Hotel[];
  events?: CityEvent[];
  tools_used?: string[];
  applied_filters: HotelSearchParams;
  display_currency?: ChatCurrency;
  follow_up_questions: string[];
  booking_hotel_id?: number;
  session_id: string;
  pagination: PaginationState;
  selected_hotel_id?: number | null;
  clarification_required?: boolean;
  error_code?: string;
}

export interface AgentDependencies {
  runner?: GeminiRunner;
  config?: GeminiConfig;
  logger?: (entry: StructuredAgentLog) => void;
}

function detectLanguageQuick(text: string): 'ru' | 'ro' | 'en' {
  if (/[а-яА-ЯёЁ]/.test(text)) return 'ru';
  if (/[ăâîșțĂÂÎȘȚ]/.test(text) || /\b(vreau|hoteluri|plaja|buna|cazare)\b/i.test(text)) return 'ro';
  return 'en';
}

function buildFollowUpQuestions(
  lang: 'ru' | 'ro' | 'en',
  session: ServerSessionState,
  hotels: Hotel[],
  clarificationRequired: boolean,
  userMessage: string,
  toolsUsedCount: number
): string[] {
  const hasActiveSearchFilters =
    Boolean(session.active_filters.country || session.active_filters.countries?.length) ||
    session.active_filters.max_price_night_rub !== undefined ||
    session.active_filters.min_stars !== undefined ||
    session.active_filters.min_score !== undefined;

  // Ambiguous numeric budget (e.g. "хочу отдохнуть за 2000") or vague query before any search
  if (hotels.length === 0 && (clarificationRequired || (toolsUsedCount === 0 && !hasActiveSearchFilters))) {
    const numMatch = userMessage.match(/\b(\d{2,6})\b/);
    if (numMatch) {
      const amt = numMatch[1];
      if (lang === 'ro') {
        return [
          `€${amt} · tot turul`,
          `$${amt} · tot turul`,
          `${amt} MDL · tot turul`,
          `€${amt} · pe noapte`,
          `$${amt} · pe noapte`,
        ];
      }
      if (lang === 'en') {
        return [
          `$${amt} · total trip`,
          `€${amt} · total trip`,
          `${amt} MDL · total trip`,
          `$${amt} · per night`,
          `€${amt} · per night`,
        ];
      }
      return [
        `$${amt} · весь тур`,
        `€${amt} · весь тур`,
        `${amt} MDL · весь тур`,
        `$${amt} · за ночь`,
        `€${amt} · за ночь`,
      ];
    }

    if (lang === 'ro') {
      return ['🏖️ Lângă mare', '🛂 Fără viză din RMO', '🤫 Liniște 18+', '👨‍👩‍👧 Familie', '🏛️ Istorie'];
    }
    if (lang === 'en') {
      return ['🏖️ Beachfront', '🛂 Visa-free from RMO', '🤫 Quiet 18+', '👨‍👩‍👧 Family', '🏛️ Sightseeing'];
    }
    return ['🏖️ У моря (≤150 м)', '🛂 Без визы из RMO', '🤫 Тихий 18+', '👨‍👩‍👧 С детьми', '🏛️ Экскурсии'];
  }

  if (hotels.length === 0) {
    if (lang === 'ro') return ['💸 Fără limită buget', '⭐ Orice rating', '🌍 Toate țările'];
    if (lang === 'en') return ['💸 Remove budget limit', '⭐ Any rating', '🌍 All countries'];
    return ['💸 Без лимита бюджета', '⭐ Любой рейтинг', '🌍 Все страны'];
  }

  if (lang === 'ro') {
    const q = ['➕ Încă 5 hoteluri'];
    if (hotels.length >= 2) q.push('⚖️ Compară 1 și 2');
    q.push('✈️ Tur în #1');
    if (session.active_filters.max_price_night_rub !== undefined) q.push('💸 Fără limită buget');
    return q.slice(0, 4);
  }

  if (lang === 'en') {
    const q = ['➕ 5 more'];
    if (hotels.length >= 2) q.push('⚖️ Compare 1 & 2');
    q.push('✈️ Book #1');
    if (session.active_filters.max_price_night_rub !== undefined) q.push('💸 No budget limit');
    return q.slice(0, 4);
  }

  const questions: string[] = [];
  if (session.pagination.has_more) {
    questions.push('➕ Ещё 5 вариантов');
  }
  if (hotels.length >= 2) {
    questions.push('⚖️ Сравнить 1 и 2');
  }
  questions.push('✈️ Собрать тур в #1');
  if (session.active_filters.max_price_night_rub !== undefined) {
    questions.push('💸 Без лимита бюджета');
  }
  return questions.slice(0, 4);
}

export function stripDuplicateHotelListFromReply(
  reply: string,
  hotels: Hotel[],
  toolsUsed: Set<string>,
  lang: 'ru' | 'ro' | 'en'
): string {
  if (hotels.length === 0) return reply;
  // Keep full prose for explicit detail / comparison / booking responses
  if (
    toolsUsed.has('compare_hotels') ||
    toolsUsed.has('get_hotel_details') ||
    toolsUsed.has('open_booking_builder')
  ) {
    return reply;
  }

  const hotelNamePrefixes = hotels
    .map((h) => h.name.split('(')[0].trim().toLowerCase())
    .filter((n) => n.length >= 4);

  const keptLines: string[] = [];
  for (const rawLine of reply.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line) continue;
    // Also strip inline numbered list appended on the same line (e.g. "Вот 10 вариантов: 1. Sea Side...")
    const inlineListIdx = line.search(/(?:^|\s)1[.)]\s+(?:\*\*)?[A-ZА-ЯЁ]/);
    if (inlineListIdx >= 0) {
      const before = line.slice(0, inlineListIdx).trim();
      const tail = line.slice(inlineListIdx).toLowerCase();
      const tailHasHotel = hotelNamePrefixes.some((prefix) => tail.includes(prefix));
      if (inlineListIdx === 0 || tailHasHotel) {
        if (before) keptLines.push(before);
        break;
      }
    }
    // Remove numbered / bulleted lines (e.g. "1. Sea Side Resort...")
    if (/^(?:\*\*)?(?:\d{1,2}[.)]|[-•*])\s+/.test(line)) continue;
    const lower = line.toLowerCase();
    if (hotelNamePrefixes.some((prefix) => lower.includes(prefix))) continue;
    if (
      /^(?:какой из (?:этих )?вариантов|могу рассказать подробнее|care dintre aceste|which of these options)/i.test(
        lower
      )
    ) {
      continue;
    }
    line = line.replace(/\*\*/g, '').trim();
    if (line) keptLines.push(line);
  }

  const cleaned = keptLines.join('\n').trim();
  if (cleaned) return cleaned;
  return buildFallbackTextFromResults(lang, hotels, []);
}

function buildFallbackTextFromResults(
  lang: 'ru' | 'ro' | 'en',
  hotels: Hotel[],
  events: CityEvent[]
): string {
  if (hotels.length > 0) {
    if (lang === 'ro') return `Am selectat ${hotels.length} hoteluri reale din baza AERO // ROUTE.`;
    if (lang === 'en') return `Selected ${hotels.length} matching hotels from the AERO // ROUTE database.`;
    return `Подобрал ${hotels.length} подходящих вариант(а) из базы AERO // ROUTE.`;
  }
  if (events.length > 0) {
    if (lang === 'ro') return `Am găsit ${events.length} evenimente în perioada selectată.`;
    if (lang === 'en') return `Found ${events.length} matching events for your dates.`;
    return `Нашёл ${events.length} событий по вашему запросу.`;
  }
  if (lang === 'ro') return 'Spuneți-mi țara, bugetul sau stilul de vacanță dorit.';
  if (lang === 'en') return 'Please let me know your preferred destination, budget, or travel style.';
  return 'Уточните, пожалуйста, страну, бюджет или пожелания к отдыху.';
}

function defaultLogger(entry: StructuredAgentLog, debug: boolean): void {
  const payload = debug ? entry : { ...entry };
  console.info('[AERO_AI_AGENT]', JSON.stringify(payload));
}

export async function runTravelAgent(
  input: AgentExecutionInput,
  deps: AgentDependencies = {}
): Promise<TravelAgentResult> {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID().slice(0, 12);
  const config = deps.config ?? getGeminiConfig();
  const channel: AgentChannel = input.channel ?? 'text';

  const cleanMessage = sanitizeUserMessage(input.message || '', config.maxMessageChars + 1);
  if (!cleanMessage) {
    throw new GeminiAgentError('BAD_REQUEST', 'Empty message', { httpStatus: 400 });
  }
  if (cleanMessage.length > config.maxMessageChars) {
    throw new GeminiAgentError(
      'INPUT_TOO_LARGE',
      `Message exceeds maximum length of ${config.maxMessageChars} characters`,
      { httpStatus: 400 }
    );
  }

  const lang = detectLanguageQuick(cleanMessage);
  const session = await loadOrCreateSession(input);

  const toolsUsed = new Set<string>();
  let resultHotels: Hotel[] = [];
  let resultEvents: CityEvent[] = [];
  let bookingHotelId: number | undefined;
  let clarificationRequired = false;
  let geminiCalls = 0;
  let toolCallsCount = 0;
  let modelUsed = config.model;
  let fallbackUsed = false;
  let totalTokensPrompt = 0;
  let totalTokensCandidates = 0;
  let errorCode: string | undefined;

  const logTurn = deps.logger ?? ((entry) => defaultLogger(entry, config.debug));

  try {
    let runner = deps.runner;
    if (!runner) {
      if (!config.apiKey) {
        throw new GeminiAgentError('MISSING_API_KEY', 'GEMINI_API_KEY is not configured', {
          httpStatus: 503,
        });
      }
      runner = new GoogleGeminiRunner(config.apiKey);
    }

    // Мгновенный локальный fast-path (<5 мс, без вызова Gemini), если пользователь указал сумму бюджета без валюты
    const fastBudget = detectAmbiguousBudgetFastPath(cleanMessage);
    if (fastBudget) {
      const fastReply =
        lang === 'ro'
          ? `Specificați moneda și formatul pentru suma de ${fastBudget.amountLabel} — alegeți un buton de mai jos:`
          : lang === 'en'
            ? `Please choose the currency and period for ${fastBudget.amountLabel} below:`
            : `Уточните валюту и формат для бюджета ${fastBudget.amountLabel} — выберите значок ниже:`;

      const fastChips = buildFollowUpQuestions(
        lang,
        session,
        [],
        true,
        String(fastBudget.amount),
        0
      );

      appendHistoryTurn(session, 'user', cleanMessage);
      appendHistoryTurn(session, 'model', fastReply);
      await saveSession(session);

      logTurn({
        ts: new Date().toISOString(),
        request_id: requestId,
        session_id: session.session_id,
        channel,
        model: 'local-fastpath',
        fallback_used: false,
        duration_ms: Date.now() - startedAt,
        gemini_calls: 0,
        tool_calls: 0,
        tools_used: [],
        hotels_found: 0,
        events_found: 0,
      });

      return {
        reply: fastReply,
        hotels: [],
        tools_used: [],
        applied_filters: session.active_filters,
        follow_up_questions: fastChips,
        session_id: session.session_id,
        pagination: session.pagination,
        selected_hotel_id: session.selected_hotel_id,
        clarification_required: true,
      };
    }

    const systemInstruction = buildSystemInstruction(channel);
    const contextDigest = buildContextDigestForPrompt(session);

    const contents: unknown[] = session.history.map((h) => ({
      role: h.role,
      parts: [{ text: h.text }],
    }));

    contents.push({
      role: 'user',
      parts: [
        {
          text: `${contextDigest}\n\n[USER_MESSAGE]\n${cleanMessage}\n[/USER_MESSAGE]`,
        },
      ],
    });

    let finalReply = '';
    const maxLoopIterations = Math.max(1, config.maxToolCalls);

    for (let step = 0; step < maxLoopIterations; step += 1) {
      const modelBudget = await consumeDailyModelCallBudget();
      if (!modelBudget.allowed) {
        throw new GeminiAgentError('DAILY_BUDGET_EXCEEDED', 'Daily Gemini model call limit exceeded', {
          httpStatus: 429,
          retryable: false,
          shouldFallbackModel: false,
        });
      }

      const res = await callGeminiWithResilience(runner, config, {
        systemInstruction,
        contents,
      });

      geminiCalls += 1;
      modelUsed = res.modelUsed;
      if (res.fallbackUsed) fallbackUsed = true;

      if (res.response.usageMetadata) {
        totalTokensPrompt += res.response.usageMetadata.promptTokenCount ?? 0;
        totalTokensCandidates += res.response.usageMetadata.candidatesTokenCount ?? 0;
      }

      const calls = res.response.functionCalls ?? [];
      if (calls.length === 0) {
        finalReply = sanitizeSensitiveText((res.response.text || '').trim());
        break;
      }

      // Append model turn containing functionCall parts
      contents.push(
        res.response.modelContent || {
          role: 'model',
          parts: calls.map((fc) => ({
            functionCall: {
              id: fc.id,
              name: fc.name,
              args: fc.args,
            },
          })),
        }
      );

      const responseParts: Array<{
        functionResponse: {
          id?: string;
          name: string;
          response: Record<string, unknown>;
        };
      }> = [];

      for (const rawCall of calls) {
        const callName = (rawCall.name || '').trim();
        const callArgs =
          rawCall.args && typeof rawCall.args === 'object' ? rawCall.args : {};

        if (!callName) {
          responseParts.push({
            functionResponse: {
              id: rawCall.id,
              name: 'unknown_tool',
              response: {
                output: { ok: false, error: 'Missing tool name' },
              },
            },
          });
          continue;
        }

        if (toolCallsCount >= config.maxToolCalls) {
          responseParts.push({
            functionResponse: {
              id: rawCall.id,
              name: callName,
              response: {
                output: {
                  ok: false,
                  error: `Tool call budget exhausted (max ${config.maxToolCalls}). Provide your best answer from already retrieved data.`,
                },
              },
            },
          });
          continue;
        }

        toolCallsCount += 1;
        toolsUsed.add(callName);
        const execResult = await executeToolCall(
          { id: rawCall.id, name: callName, args: callArgs },
          { session, request_id: requestId }
        );

        if (execResult.hotels) {
          resultHotels = execResult.hotels;
        }
        if (execResult.events) {
          resultEvents = execResult.events;
        }
        if (execResult.booking_hotel_id) {
          bookingHotelId = execResult.booking_hotel_id;
        }
        if (execResult.clarification_required) {
          clarificationRequired = true;
        }
        if (!execResult.ok && execResult.error_code) {
          errorCode = execResult.error_code;
        }

        responseParts.push({
          functionResponse: {
            id: rawCall.id,
            name: callName,
            response: {
              output: execResult.data,
            },
          },
        });
      }

      contents.push({
        role: 'user',
        parts: responseParts,
      });
    }

    if (!finalReply) {
      finalReply = buildFallbackTextFromResults(lang, resultHotels, resultEvents);
    } else {
      finalReply = stripDuplicateHotelListFromReply(finalReply, resultHotels, toolsUsed, lang);
    }

    // Persist turn into history & save server session
    appendHistoryTurn(session, 'user', cleanMessage);
    appendHistoryTurn(session, 'model', finalReply);
    await saveSession(session);

    const followUps = buildFollowUpQuestions(
      lang,
      session,
      resultHotels,
      clarificationRequired,
      cleanMessage,
      toolCallsCount
    );

    logTurn({
      ts: new Date().toISOString(),
      request_id: requestId,
      session_id: session.session_id,
      channel,
      model: modelUsed,
      fallback_used: fallbackUsed,
      duration_ms: Date.now() - startedAt,
      gemini_calls: geminiCalls,
      tool_calls: toolCallsCount,
      tools_used: Array.from(toolsUsed),
      hotels_found: resultHotels.length,
      events_found: resultEvents.length,
      error_code: errorCode,
      usage:
        totalTokensPrompt > 0 || totalTokensCandidates > 0
          ? {
              prompt_tokens: totalTokensPrompt,
              candidates_tokens: totalTokensCandidates,
              total_tokens: totalTokensPrompt + totalTokensCandidates,
            }
          : undefined,
    });

    return {
      reply: finalReply,
      hotels: resultHotels,
      events: resultEvents.length > 0 ? resultEvents : undefined,
      tools_used: Array.from(toolsUsed),
      applied_filters: session.active_filters,
      display_currency: session.budget_currency ?? undefined,
      follow_up_questions: followUps,
      booking_hotel_id: bookingHotelId,
      session_id: session.session_id,
      pagination: session.pagination,
      selected_hotel_id: session.selected_hotel_id,
      clarification_required: clarificationRequired || undefined,
      error_code: errorCode,
    };
  } catch (err) {
    const classified = classifyGeminiError(err);
    errorCode = classified.code;

    // Preserve session context even if Gemini call fails transiently
    try {
      await saveSession(session);
    } catch {
      // ignore storage errors while reporting primary failure
    }

    logTurn({
      ts: new Date().toISOString(),
      request_id: requestId,
      session_id: session.session_id,
      channel,
      model: modelUsed,
      fallback_used: fallbackUsed,
      duration_ms: Date.now() - startedAt,
      gemini_calls: geminiCalls,
      tool_calls: toolCallsCount,
      tools_used: Array.from(toolsUsed),
      hotels_found: resultHotels.length,
      events_found: resultEvents.length,
      error_code: classified.code,
    });

    return {
      reply: getUserFriendlyErrorMessage(classified, lang),
      hotels: [],
      tools_used: Array.from(toolsUsed),
      applied_filters: session.active_filters,
      follow_up_questions: [],
      session_id: session.session_id,
      pagination: session.pagination,
      selected_hotel_id: session.selected_hotel_id,
      error_code: classified.code,
    };
  }
}
