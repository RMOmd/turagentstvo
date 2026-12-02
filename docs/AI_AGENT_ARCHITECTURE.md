# AERO // ROUTE — Google Gemini AI Travel Agent Architecture

## 1. Обзор

Чат-агент работает как интеллектуальный управляющий слой на базе официального SDK `@google/genai` поверх локальной базы SQLite (`data/aeroroute.db`). Gemini определяет намерения пользователя, переводит естественный язык в параметры инструментов и формирует ответы на языке пользователя (`RU | RO | EN` и др.), а поиск, гео-вычисления, фильтрация, пагинация, рейтинги и бронирование выполняются строго серверным кодом по реальным таблицам.

## 2. Модульная структура (`src/lib/ai/`)

- `gemini-config.ts` — конфигурация из `process.env` (`GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.8-flash`, `GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite`, `GEMINI_BACKUP_MODELS`, лимиты, тайм-ауты). Фильтрует fallback-список только на бесплатные Flash-модели.
- `gemini-types.ts` — строгие типы (`AgentChannel: 'text' | 'voice'`, `FilterPatch`, `ServerSessionState`, `ToolCallInput`, `GeminiRunner`).
- `gemini-errors.ts` — классификация ошибок `400/401/403/404/429/500/503/timeout/network`, извлечение `Retry-After`, экспоненциальный backoff с jitter, очистка ключей/токенов в логах и сообщениях (`sanitizeSensitiveText`).
- `gemini-budget.ts` — централизованный расчёт бюджета относительно `base_price_night_rub` (`FX_CONFIG`, дата обновления `2026-12-02`), различение `total_trip`, `per_night`, `per_person_total`, `per_person_per_night`, проверка неоднозначной валюты.
- `gemini-destinations.ts` — нормализация стран, городов (включая транслитерацию и мультиязычность), регионов (`Средиземноморье`, `Europe`, `Asia`, ...), ориентиров (`LANDMARKS` с различением Колизея в Риме и амфитеатра Эль-Джема в Тунисе) и площадок событий.
- `gemini-context.ts` — серверный Session & Context Manager (`ai_chat_sessions` в SQLite с TTL 24 ч), частичный патч фильтров `applyFilterPatch` (`undefined` = сохранить, `null` = удалить), сжатие истории с сохранением сводки и санитизация ввода.
- `gemini-schemas.ts` — официальные `FunctionDeclaration` (`Type`) и серверные валидаторы аргументов для всех 9 инструментов.
- `gemini-tools.ts` — Tool Router (`executeToolCall`) поверх `hotels-repo.ts`, `events-repo.ts`, `geo.ts` и `hotel_reviews`.
- `gemini-system-prompt.ts` — системная инструкция консультанта AERO // ROUTE (grounding, защита от prompt injection, правила контекста и уточнений, поддержка текстового и голосового канала).
- `gemini-client.ts` — обёртка над `GoogleGenAI` с ретраями и fallback между бесплатными моделями.
- `gemini-agent.ts` — channel-agnostic Agent Core (`runTravelAgent`), реализующий цикл Function Calling + Response Builder + структурированные логи `[AERO_AI_AGENT]`.

## 3. Доступные инструменты (Function Calling)

1. `search_hotels` — мультистрановой/мультигородской поиск с частичным наследованием фильтров, бюджетом, рейтингом, пляжем, визой и дофильтрацией предыдущей выдачи (`only_from_previous_results`).
2. `search_destinations` — доступные страны, регионы, города, визовый режим и длительность перелёта из Кишинёва (RMO).
3. `search_city_events` — концерты, фестивали, спорт, выставки (включая несколько категорий сразу) и подбор ближайших отелей на выбранные даты.
4. `search_nearby_places` — гео-поиск по `haversineKm()` относительно достопримечательностей, центров городов и площадок событий.
5. `get_hotel_details` — детальные характеристики отеля и фрагменты отзывов из `hotel_reviews`.
6. `compare_hotels` — сравнение 2–3 отелей (по ID или позициям из выдачи) с выявлением лидеров по метрикам базы.
7. `get_more_hotels` — серверная пагинация без дублей с сохранением сортировки, направления, ориентира и опциональным сужением фильтров.
8. `search_by_vibe` — семантический подбор (`quiet`, `family`, `adults_only`, `gastronomy`, `sightseeing`, `beach`, `nature`, `romantic`, `active`, `luxury`, `budget`) поверх реальных метрик БД.
9. `open_booking_builder` — выбор отеля по ID или позиции и передача параметров поездки в конструктор тура (без имитации оплаты/бронирования).

## 4. API и безопасность

- `POST /api/chat` (`src/app/api/chat/route.ts`): лимит тела 32 КБ, проверка длины сообщения (`GEMINI_MAX_MESSAGE_CHARS`), скользящий rate limiter (`25 req / 60s`), `HttpOnly` cookie `aeroroute_chat_session`, `Cache-Control: no-store`.
- Серверные `hotels`, `events`, `applied_filters` и `booking_hotel_id` формируются исключительно инструментами бэкенда; модель генерирует только текстовую интерпретацию.
- Для подключения реального Gemini задайте `GEMINI_API_KEY` в `.env.local` (файл игнорируется Git). Автотесты работают полностью автономно через mock `GeminiRunner`.
