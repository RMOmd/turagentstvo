import test from 'node:test';
import assert from 'node:assert/strict';
import { getAppDb } from '@/lib/db';
import { runTravelAgent } from '@/lib/ai/gemini-agent';
import { handleTravelAgentQuery } from '@/lib/agent/travel-agent';
import type { GeminiRunner } from '@/lib/ai/gemini-types';

type ScriptedCall = {
  id?: string;
  name: string;
  args: Record<string, unknown>;
};

function createScriptedRunner(
  handler: (callIndex: number, promptText: string, hasFunctionResponses: boolean) => {
    text?: string;
    functionCalls?: ScriptedCall[];
  }
): GeminiRunner {
  let step = 0;
  return {
    async generateWithTools(params) {
      const idx = step++;
      const serialized = JSON.stringify(params.contents);
      const lastContent = params.contents[params.contents.length - 1] as {
        parts?: Array<{ functionResponse?: unknown }>;
      };
      const hasFnResp = Boolean(lastContent?.parts?.some((p) => Boolean(p.functionResponse)));
      const out = handler(idx, serialized, hasFnResp);
      return {
        text: out.text,
        functionCalls: out.functionCalls,
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45, totalTokenCount: 165 },
      };
    },
  };
}

test('Integration: Function calling loop, partial filter inheritance, pagination, comparison, and booking', async () => {
  const clientCandidateId = `test-sess-${Date.now()}`;

  // Turn 1: Search Greece, 5*, score >= 8, budget <= 2000 EUR for 7 nights
  const runner1 = createScriptedRunner((_i, _txt, hasFnResp) => {
    if (!hasFnResp) {
      return {
        functionCalls: [
          {
            id: 'c1',
            name: 'search_hotels',
            args: {
              countries: ['Греция'],
              min_stars: 4,
              min_score: 7.5,
              budget_amount: 3000,
              budget_currency: 'EUR',
              budget_scope: 'total_trip',
              limit: 3,
            },
          },
        ],
      };
    }
    return { text: 'Вот лучшие отели в Греции по вашему бюджету и рейтингу.' };
  });

  const turn1 = await runTravelAgent(
    {
      message: 'Нужен отель в Греции от 4 звезд, рейтинг от 7.5, бюджет до 3000 евро на 7 ночей',
      session_id: clientCandidateId,
      client_context: { departure_city: 'Кишинёв (RMO)', nights: 7, default_currency: 'EUR' },
    },
    { runner: runner1 }
  );

  // Сервер игнорирует неизвестный ID и выдаёт собственный UUID
  const sessionId = turn1.session_id;
  assert.notEqual(sessionId, clientCandidateId);
  assert.match(sessionId, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.ok(turn1.hotels.length > 0 && turn1.hotels.length <= 3);
  assert.equal(turn1.applied_filters.country, 'Греция');
  assert.equal(turn1.applied_filters.min_stars, 4);
  assert.ok(turn1.tools_used?.includes('search_hotels'));

  // Turn 2: Change ONLY country to Turkey — min_stars=4, min_score=7.5, max_price_night_rub MUST persist!
  const runner2 = createScriptedRunner((_i, _txt, hasFnResp) => {
    if (!hasFnResp) {
      return {
        functionCalls: [
          {
            id: 'c2',
            name: 'search_hotels',
            args: { countries: ['Турция'] },
          },
        ],
      };
    }
    return { text: 'Сменил направление на Турцию с сохранением звёздности, рейтинга и бюджета.' };
  });

  const turn2 = await runTravelAgent(
    { message: 'А теперь покажи в Турции', session_id: sessionId },
    { runner: runner2 }
  );

  assert.equal(turn2.applied_filters.country, 'Турция');
  assert.equal(turn2.applied_filters.min_stars, 4);
  assert.equal(turn2.applied_filters.min_score, 7.5);
  assert.ok(turn2.applied_filters.max_price_night_rub !== undefined);
  assert.ok(turn2.hotels.every((h) => h.country === 'Турция'));

  // Turn 3: Remove budget filter only — country & min_stars must remain
  const runner3 = createScriptedRunner((_i, _txt, hasFnResp) => {
    if (!hasFnResp) {
      return {
        functionCalls: [
          { id: 'c3', name: 'search_hotels', args: { clear_filters: ['budget'], limit: 3 } },
        ],
      };
    }
    return { text: 'Убрал ограничение по бюджету, остальные условия сохранены.' };
  });

  const turn3 = await runTravelAgent(
    { message: 'Без ограничения по бюджету', session_id: sessionId },
    { runner: runner3 }
  );

  assert.equal(turn3.applied_filters.country, 'Турция');
  assert.equal(turn3.applied_filters.min_stars, 4);
  assert.equal(turn3.applied_filters.max_price_night_rub, undefined);

  // Turn 4: Pagination ("покажи ещё 5") — zero overlap with turn3 results
  const runner4 = createScriptedRunner((_i, _txt, hasFnResp) => {
    if (!hasFnResp) {
      return {
        functionCalls: [{ id: 'c4', name: 'get_more_hotels', args: { limit: 5 } }],
      };
    }
    return { text: 'Следующие 5 отелей в Турции.' };
  });

  const turn4 = await runTravelAgent(
    { message: 'Покажи еще 5', session_id: sessionId },
    { runner: runner4 }
  );

  const turn3Ids = new Set(turn3.hotels.map((h) => h.id));
  assert.ok(turn4.hotels.length > 0 && turn4.hotels.length <= 5);
  assert.equal(turn4.hotels.some((h) => turn3Ids.has(h.id)), false);
  assert.equal(turn4.applied_filters.country, 'Турция');

  // Turn 5: Compare 1st and 2nd hotels from Turn 4
  const runner5 = createScriptedRunner((_i, _txt, hasFnResp) => {
    if (!hasFnResp) {
      return {
        functionCalls: [{ id: 'c5', name: 'compare_hotels', args: { positions: [1, 2] } }],
      };
    }
    return { text: 'Сравнение первого и второго отеля готово.' };
  });

  const turn5 = await runTravelAgent(
    { message: 'Сравни первый и второй отель', session_id: sessionId },
    { runner: runner5 }
  );
  assert.equal(turn5.hotels.length, 2);
  assert.equal(turn5.hotels[0].id, turn4.hotels[0].id);
  assert.equal(turn5.hotels[1].id, turn4.hotels[1].id);

  // Turn 6: Open booking builder for 2nd hotel from last shown results
  const runner6 = createScriptedRunner((_i, _txt, hasFnResp) => {
    if (!hasFnResp) {
      return {
        functionCalls: [{ id: 'c6', name: 'open_booking_builder', args: { position_in_last_results: 2 } }],
      };
    }
    return { text: 'Открываю форму заявки для второго отеля.' };
  });

  const turn6 = await runTravelAgent(
    { message: 'Давай соберем тур со вторым отелем', session_id: sessionId },
    { runner: runner6 }
  );
  assert.equal(turn6.booking_hotel_id, turn5.hotels[1].id);

  // Clean up test session row from DB
  const db = await getAppDb();
  await db.run('DELETE FROM ai_chat_sessions WHERE session_id = ?', [sessionId]);
});

test('Integration: Landmark disambiguation, events, vibe search, and missing-key diagnostic', async () => {
  const sessionId = `test-sess-geo-${Date.now()}`;

  const landmarkRunner = createScriptedRunner((_i, _txt, hasFnResp) => {
    if (!hasFnResp) {
      return {
        functionCalls: [{ id: 'g1', name: 'search_nearby_places', args: { place_query: 'Колизей', limit: 3 } }],
      };
    }
    return { text: 'Ближайшие отели к Колизею в Риме.' };
  });

  const geoRes = await runTravelAgent(
    { message: 'Хочу отель рядом с Колизеем', session_id: sessionId },
    { runner: landmarkRunner }
  );
  const activeGeoSessionId = geoRes.session_id;
  assert.ok(geoRes.tools_used?.includes('search_nearby_places'));
  assert.ok(geoRes.hotels.every((h) => h.country === 'Италия'));

  const vibeRunner = createScriptedRunner((_i, _txt, hasFnResp) => {
    if (!hasFnResp) {
      return {
        functionCalls: [{ id: 'v1', name: 'search_by_vibe', args: { styles: ['adults_only', 'quiet'], countries: ['Турция'], limit: 3 } }],
      };
    }
    return { text: 'Спокойные отели 18+ в Турции.' };
  });

  const vibeRes = await handleTravelAgentQuery(
    'Спокойный отдых без детей 18+ в Турции',
    { session_id: activeGeoSessionId },
    { runner: vibeRunner }
  );
  assert.ok(vibeRes.tools_used?.includes('search_by_vibe'));
  assert.ok(vibeRes.hotels.length > 0);

  // Missing API key controlled diagnostic (no real network call)
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const noKeyRes = await runTravelAgent({ message: 'Привет, подбери отель', session_id: activeGeoSessionId });
    assert.equal(noKeyRes.error_code, 'MISSING_API_KEY');
    assert.deepEqual(noKeyRes.hotels, []);
    assert.ok(noKeyRes.reply.includes('GEMINI_API_KEY'));
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    const db = await getAppDb();
    await db.run('DELETE FROM ai_chat_sessions WHERE session_id = ?', [activeGeoSessionId]);
  }
});

test('Integration: Destinations, city events, hotel details, previous-subset filter, and reset', async () => {
  const sessionId = `test-sess-ext-${Date.now()}`;

  // 1. Destinations
  const destRunner = createScriptedRunner((_i, _txt, hasFnResp) =>
    !hasFnResp
      ? { functionCalls: [{ name: 'search_destinations', args: { region: 'Asia', no_visa_only: true } }] }
      : { text: 'Доступные безвизовые направления в Азии.' }
  );
  const destRes = await runTravelAgent({ message: 'Куда в Азию без визы?', session_id: sessionId }, { runner: destRunner });
  const extSessionId = destRes.session_id;
  assert.ok(destRes.tools_used?.includes('search_destinations'));

  // 2. City events + nearby hotels
  const evRunner = createScriptedRunner((_i, _txt, hasFnResp) =>
    !hasFnResp
      ? {
          functionCalls: [
            {
              name: 'search_city_events',
              args: {
                cities: ['Barcelona'],
                categories: ['concert', 'festival'],
                date_from: '2026-12-01',
                date_to: '2026-12-25',
                include_nearby_hotels: true,
                hotel_limit: 3,
              },
            },
          ],
        }
      : { text: 'Вот события в Барселоне и ближайшие отели.' }
  );
  const evRes = await runTravelAgent(
    { message: 'Хочу на концерт или фестиваль в Барселоне в декабре', session_id: extSessionId },
    { runner: evRunner }
  );
  assert.ok(evRes.events && evRes.events.length > 0);
  assert.ok(evRes.hotels.length > 0);

  // 3. Filter within previous results ("а какие из них с хорошим питанием?")
  const prevRunner = createScriptedRunner((_i, _txt, hasFnResp) =>
    !hasFnResp
      ? {
          functionCalls: [
            {
              name: 'search_hotels',
              args: { only_from_previous_results: true, sort_by: 'food_score', limit: 3 },
            },
          ],
        }
      : { text: 'Отсортировал эти варианты по питанию.' }
  );
  const prevRes = await runTravelAgent(
    { message: 'А какие из них с лучшим питанием?', session_id: extSessionId },
    { runner: prevRunner }
  );
  const evHotelIds = new Set(evRes.hotels.map((h) => h.id));
  assert.ok(prevRes.hotels.every((h) => evHotelIds.has(h.id)));

  // 4. Hotel details by position 1
  const detailRunner = createScriptedRunner((_i, _txt, hasFnResp) =>
    !hasFnResp
      ? { functionCalls: [{ name: 'get_hotel_details', args: { position_in_last_results: 1 } }] }
      : { text: 'Вот детали пляжа и отзывы по первому отелю.' }
  );
  const detailRes = await runTravelAgent(
    { message: 'А что у него с пляжем?', session_id: extSessionId },
    { runner: detailRunner }
  );
  assert.equal(detailRes.selected_hotel_id, prevRes.hotels[0].id);

  // 5. Explicit reset to Cyprus clears dates/cities/stars/budget filters
  const resetRunner = createScriptedRunner((_i, _txt, hasFnResp) =>
    !hasFnResp
      ? { functionCalls: [{ name: 'search_hotels', args: { reset_all: true, countries: ['Кипр'], limit: 3 } }] }
      : { text: 'Начал заново: лучшие отели на Кипре.' }
  );
  const resetRes = await runTravelAgent(
    { message: 'Начнем сначала. Хочу отдых на Кипре', session_id: extSessionId },
    { runner: resetRunner }
  );
  assert.equal(resetRes.applied_filters.country, 'Кипр');
  assert.equal(resetRes.applied_filters.city, undefined);
  assert.ok(resetRes.hotels.every((h) => h.country === 'Кипр'));

  const db = await getAppDb();
  await db.run('DELETE FROM ai_chat_sessions WHERE session_id = ?', [extSessionId]);
});

test('Integration: Tool budget cap stops infinite tool loops cleanly', async () => {
  const sessionId = `test-sess-loop-${Date.now()}`;
  const loopingRunner = createScriptedRunner(() => ({
    functionCalls: [{ name: 'search_destinations', args: { region: 'Europe' } }],
  }));

  const res = await runTravelAgent(
    { message: 'Куда поехать в Европу?', session_id: sessionId },
    {
      runner: loopingRunner,
      config: {
        apiKey: 'mock',
        model: 'gemini-3.8-flash',
        fallbackModel: 'gemini-3.1-flash-lite',
        backupModels: [],
        maxOutputTokens: 1024,
        maxToolCalls: 3,
        maxRetries: 0,
        timeoutMs: 5000,
        temperature: 0.2,
        maxHistoryTurns: 10,
        maxHistoryChars: 8000,
        maxMessageChars: 1500,
        debug: false,
      },
    }
  );
  assert.ok(res.reply.length > 0);
  const db = await getAppDb();
  await db.run('DELETE FROM ai_chat_sessions WHERE session_id = ?', [res.session_id]);
});
