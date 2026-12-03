import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertBudgetToMaxRubPerNight,
  detectAmbiguousBudgetFastPath,
  normalizeCurrencyCode,
} from '@/lib/ai/gemini-budget';
import { applyFilterPatch } from '@/lib/ai/gemini-context';
import {
  resolveCities,
  resolveCountryNames,
  resolveLandmarkOrPlace,
} from '@/lib/ai/gemini-destinations';
import { callGeminiWithResilience, clearModelCooldowns } from '@/lib/ai/gemini-client';
import { stripDuplicateHotelListFromReply } from '@/lib/ai/gemini-agent';
import { getGeminiConfig } from '@/lib/ai/gemini-config';
import { GeminiAgentError, classifyGeminiError, sanitizeSensitiveText } from '@/lib/ai/gemini-errors';
import { searchHotels } from '@/lib/hotels-repo';
import { searchCityEvents } from '@/lib/events-repo';
import { getFxRatesSnapshot } from '@/lib/fx';
import type { GeminiRunner } from '@/lib/ai/gemini-types';

test('Budget conversion handles total trip, per night, per person, and missing currency', async () => {
  const { rates } = await getFxRatesSnapshot();
  const trip = await convertBudgetToMaxRubPerNight({
    amount: 1200,
    currency: 'EUR',
    scope: 'total_trip',
    nights: 7,
    adults: 2,
    children: 0,
    defaultCurrency: 'EUR',
  });
  assert.equal(trip.ok, true);
  assert.equal(trip.currency_used, 'EUR');
  assert.equal(trip.max_price_night_rub, Math.floor(1200 / (7 * rates.EUR)));

  const perNight = await convertBudgetToMaxRubPerNight({
    amount: 100,
    currency: '€',
    scope: 'per_night',
    nights: 7,
    defaultCurrency: 'MDL',
  });
  assert.equal(perNight.ok, true);
  assert.equal(perNight.max_price_night_rub, Math.floor(700 / (7 * rates.EUR)));

  const perPerson = await convertBudgetToMaxRubPerNight({
    amount: 500,
    currency: 'USD',
    scope: 'per_person_total',
    nights: 7,
    adults: 2,
    children: 0,
    defaultCurrency: 'MDL',
  });
  assert.equal(perPerson.ok, true);
  assert.equal(perPerson.max_price_night_rub, Math.floor(1000 / (7 * rates.USD)));

  const ambiguous = await convertBudgetToMaxRubPerNight({
    amount: 1000,
    scope: 'total_trip',
    nights: 7,
  });
  assert.equal(ambiguous.ok, false);
  assert.equal(ambiguous.ambiguous, true);
  assert.equal(ambiguous.clarification_reason, 'missing_currency');
});

test('Currency normalization handles verbal forms and declensions in RU, RO, EN without false positives', () => {
  // USD (RU / RO / EN)
  for (const v of ['$', 'USD', 'доллар', 'в долларах', 'доларов', 'баксов', 'у.е.', 'dolari', 'în dolari', 'dollars', 'bucks']) {
    assert.equal(normalizeCurrencyCode(v), 'USD', `Expected USD for "${v}"`);
  }
  // EUR (RU / RO / EN)
  for (const v of ['€', 'EUR', 'евро', 'в евро', 'еуро', 'euro', 'în euro', 'euros']) {
    assert.equal(normalizeCurrencyCode(v), 'EUR', `Expected EUR for "${v}"`);
  }
  // MDL (RU / RO / EN)
  for (const v of ['MDL', 'лей', 'леев', 'в леях', 'молдавских леев', 'leu', 'lei', 'în lei', 'moldovan leu']) {
    assert.equal(normalizeCurrencyCode(v), 'MDL', `Expected MDL for "${v}"`);
  }
  // RUB
  for (const v of ['₽', 'RUB', 'руб', 'рублей', 'rubles']) {
    assert.equal(normalizeCurrencyCode(v), 'RUB', `Expected RUB for "${v}"`);
  }
  // Must NOT falsely match non-currency Russian words like "отелей"
  assert.equal(normalizeCurrencyCode('отелей'), null);
});

test('Ambiguous budget fast-path catches currency-less budget amounts without false positives', () => {
  assert.equal(detectAmbiguousBudgetFastPath('хочу отдохнуть за 2000')?.amount, 2000);
  assert.equal(detectAmbiguousBudgetFastPath('до 1500 в Турции')?.amount, 1500);
  assert.equal(detectAmbiguousBudgetFastPath('2000')?.amount, 2000);
  assert.equal(detectAmbiguousBudgetFastPath('vacanță de 1200')?.amount, 1200);
  assert.equal(detectAmbiguousBudgetFastPath('hotel up to 1800')?.amount, 1800);

  // Must NOT trigger when currency is already present or numbers are non-budget metrics
  assert.equal(detectAmbiguousBudgetFastPath('хочу отдохнуть за 2000$'), null);
  assert.equal(detectAmbiguousBudgetFastPath('до 2000 евро на неделю'), null);
  assert.equal(detectAmbiguousBudgetFastPath('в долларах'), null);
  assert.equal(detectAmbiguousBudgetFastPath('$2000 · весь тур'), null);
  assert.equal(detectAmbiguousBudgetFastPath('отель до 150 м от моря, 5 звезд, рейтинг 9.5'), null);
  assert.equal(detectAmbiguousBudgetFastPath('покажи еще 10 вариантов'), null);
  assert.equal(detectAmbiguousBudgetFastPath('сравни 1 и 2'), null);
});

test('Partial filter patch preserves filters across country change and supports explicit null removal', () => {
  const profile = { departure_city: 'Кишинёв (RMO)', adults: 2, children: 0, nights: 7, default_currency: 'EUR' as const, date_from: '2026-12-02', date_to: '2026-12-09' };
  const initial = applyFilterPatch(
    {},
    {
      country: 'Греция',
      min_stars: 5,
      min_score: 9,
      max_sea_distance_m: 150,
      max_price_night_rub: 18000,
    },
    profile
  );

  const switchedCountry = applyFilterPatch(initial, { countries: ['Турция'] }, profile);
  assert.equal(switchedCountry.country, 'Турция');
  assert.equal(switchedCountry.min_stars, 5);
  assert.equal(switchedCountry.min_score, 9);
  assert.equal(switchedCountry.max_sea_distance_m, 150);
  assert.equal(switchedCountry.max_price_night_rub, 18000);

  const droppedBudget = applyFilterPatch(switchedCountry, { max_price_night_rub: null }, profile);
  assert.equal(droppedBudget.country, 'Турция');
  assert.equal(droppedBudget.max_price_night_rub, undefined);
  assert.equal(droppedBudget.min_stars, 5);

  const reset = applyFilterPatch(droppedBudget, { country: 'Кипр' }, profile, { reset: true });
  assert.equal(reset.country, 'Кипр');
  assert.equal(reset.min_stars, undefined);
  assert.equal(reset.min_score, undefined);
  assert.equal(reset.date_from, '2026-12-02');
});

test('Destination and landmark resolution handles multi-country, multi-city, and Rome vs El Jem', async () => {
  const countries = await resolveCountryNames(['Spain', 'Италия', 'Greece']);
  assert.deepEqual(countries.resolved.sort(), ['Греция', 'Испания', 'Италия'].sort());

  const cities = await resolveCities(['Барселона', 'Милан']);
  assert.ok(cities.cities.includes('Barcelona'));
  assert.ok(cities.cities.includes('Milano'));

  const romeColosseum = await resolveLandmarkOrPlace('рядом с Колизеем');
  assert.equal(romeColosseum.found, true);
  assert.equal(romeColosseum.poi?.country, 'Италия');

  const elJem = await resolveLandmarkOrPlace('амфитеатр Эль-Джем', 'Тунис');
  assert.equal(elJem.found, true);
  assert.equal(elJem.poi?.country, 'Тунис');
});

test('Error classification and API key sanitization never leak secrets', () => {
  const dirty = 'Failed with key AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz123456 in header';
  const cleaned = sanitizeSensitiveText(dirty);
  assert.equal(cleaned.includes('AIza'), false);
  assert.equal(cleaned.includes('[REDACTED_KEY]'), true);

  const rateErr = classifyGeminiError({ status: 429, message: 'RESOURCE_EXHAUSTED Retry in 5s' });
  assert.equal(rateErr.code, 'RATE_LIMITED');
  assert.equal(rateErr.retryable, true);
  assert.equal(rateErr.shouldFallbackModel, true);
  assert.equal(rateErr.retryAfterMs, 5000);

  const badReq = classifyGeminiError({ status: 400, message: 'INVALID_ARGUMENT' });
  assert.equal(badReq.code, 'BAD_REQUEST');
  assert.equal(badReq.retryable, false);
  assert.equal(badReq.shouldFallbackModel, false);
});

test('Gemini resilience falls back to backup free-tier model on 404/503 and does not fall back on 400', async () => {
  const cfg = { ...getGeminiConfig(), model: 'gemini-3.8-flash', backupModels: ['gemini-3.1-flash-lite'], maxRetries: 0 };
  const calledModels: string[] = [];

  const runnerFallback: GeminiRunner = {
    async generateWithTools(p) {
      calledModels.push(p.model);
      if (p.model === 'gemini-3.8-flash') {
        throw new GeminiAgentError('MODEL_NOT_FOUND', '404 model unavailable', {
          httpStatus: 503,
          shouldFallbackModel: true,
        });
      }
      return { text: 'OK from fallback' };
    },
  };

  const res = await callGeminiWithResilience(runnerFallback, cfg, {
    systemInstruction: 'sys',
    contents: [],
  });
  assert.equal(res.modelUsed, 'gemini-3.1-flash-lite');
  assert.equal(res.fallbackUsed, true);
  assert.deepEqual(calledModels, ['gemini-3.8-flash', 'gemini-3.1-flash-lite']);

  clearModelCooldowns();
  const badRunnerCalls: string[] = [];
  const badRunner: GeminiRunner = {
    async generateWithTools(p) {
      badRunnerCalls.push(p.model);
      throw new GeminiAgentError('BAD_REQUEST', '400 invalid argument', {
        httpStatus: 400,
        shouldFallbackModel: false,
      });
    },
  };
  await assert.rejects(
    () => callGeminiWithResilience(badRunner, cfg, { systemInstruction: 'sys', contents: [] }),
    (err: GeminiAgentError) => err.code === 'BAD_REQUEST'
  );
  assert.deepEqual(badRunnerCalls, ['gemini-3.8-flash']);
});

test('Regression: repositories support multi-country, multi-city, exclude_ids, and multi-category events', async () => {
  const multiCountry = await searchHotels({ countries: ['Испания', 'Италия'], limit: 10 });
  assert.ok(multiCountry.length > 0);
  assert.ok(multiCountry.every((h) => h.country === 'Испания' || h.country === 'Италия'));

  const firstId = multiCountry[0].id;
  const withoutFirst = await searchHotels({ countries: ['Испания', 'Италия'], exclude_ids: [firstId], limit: 10 });
  assert.equal(withoutFirst.some((h) => h.id === firstId), false);

  const multiCity = await searchHotels({ cities: ['Barcelona', 'Milano'], limit: 10 });
  assert.ok(multiCity.length > 0);

  const events = await searchCityEvents({ categories: ['concert', 'festival'], cities: ['Barcelona'], limit: 10 });
  assert.ok(events.length > 0);
  assert.ok(events.every((e) => e.category === 'concert' || e.category === 'festival'));
});

test('Reply sanitizer removes duplicate numbered hotel lists for search results but preserves compare/details', async () => {
  const sampleHotels = await searchHotels({ limit: 2 });
  const noisy = `Вот 2 варианта:\n\n1. ${sampleHotels[0].name} — $1500\n2. ${sampleHotels[1].name} — $1700\n\nКакой из вариантов вас заинтересовал?`;

  const cleanedSearch = stripDuplicateHotelListFromReply(noisy, sampleHotels, new Set(['search_hotels']), 'ru');
  assert.equal(cleanedSearch, 'Вот 2 варианта:');

  const keptCompare = stripDuplicateHotelListFromReply(noisy, sampleHotels, new Set(['compare_hotels']), 'ru');
  assert.equal(keptCompare, noisy);
});
