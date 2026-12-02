# AERO // ROUTE

Монолитное туристическое веб-приложение с вылетами из Кишинёва (RMO), каталогом проверенных отелей, афишей событий Европы, админ-панелью Stories и AI-консультантом на базе Google Gemini (`@google/genai`).

## Стек
- **Frontend / Fullstack:** Next.js 16.4.6 (App Router, `cacheComponents`, Turbopack), React 19.3, TypeScript 5 (`strict`), Tailwind CSS 4.3, `lucide-react`
- **Database:** SQLite (`node:sqlite`, режим WAL) — `data/aeroroute.db`
- **AI Agent:** Google Gemini (`@google/genai`) с Function Calling, серверными сессиями и пагинацией (см. [docs/AI_AGENT_ARCHITECTURE.md](docs/AI_AGENT_ARCHITECTURE.md))

## Быстрый старт

1. Установите зависимости:
   ```bash
   npm install
   ```
2. Скопируйте `.env.example` в `.env.local` и задайте `GEMINI_API_KEY`:
   ```bash
   cp .env.example .env.local
   ```
3. Запустите в режиме разработки:
   ```bash
   npm run dev
   ```
4. Откройте [http://localhost:3000](http://localhost:3000) (админ-панель: `/admin/login`).

## Скрипты
- `npm run dev` — запуск Next.js dev-сервера
- `npm run build` / `npm start` — production-сборка и запуск
- `npm test` — unit, integration и regression тесты AI-агента и репозиториев
- `npx tsc --noEmit` — строгая проверка TypeScript

## Перенос каталога на удалённый сервер / БД
База `data/aeroroute.db` не хранится в Git (в ней находятся сессии, заявки и админ-учётки).

Для переноса чистого каталога отелей, отзывов, стран, событий и Stories:
```bash
npm run catalog:export
```
Скрипт создаст в игнорируемой папке `exports/` два очищенных (без `admin_users`, `admin_sessions`, `ai_chat_sessions`, `bookings`) файла:
- `exports/aeroroute-catalog.db` — готовый SQLite-снэпшот для копирования на удалённый VPS в `data/aeroroute.db`;
- `exports/aeroroute-catalog.json` — JSON-дамп таблиц для импорта на целевом сервере командой `npm run catalog:import` или миграции в PostgreSQL / Supabase / Turso.
