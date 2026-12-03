# AERO // ROUTE

Монолитное туристическое веб-приложение с вылетами из Кишинёва (RMO), каталогом проверенных отелей, афишей событий Европы, админ-панелью (`Stories`, `Подборки`, `Рейтинги`, `Заявки`) и AI-консультантом на базе Google Gemini (`@google/genai`).

## Стек
- **Frontend / Fullstack:** Next.js 16.4.6 (App Router, `cacheComponents`, Turbopack), React 19.3, TypeScript 5 (`strict`), Tailwind CSS 4.3, `lucide-react`
- **Database:** SQLite (`node:sqlite`, режим WAL) — `data/aeroroute.db` (переопределяется через `DB_PATH`)
- **AI Agent:** Google Gemini (`@google/genai`) с Function Calling, серверными UUID-сессиями и суточным бюджетом (см. [docs/AI_AGENT_ARCHITECTURE.md](docs/AI_AGENT_ARCHITECTURE.md))

## Быстрый старт

1. Установите зависимости:
   ```bash
   npm install
   ```
2. Скопируйте `.env.example` в `.env.local` и задайте `GEMINI_API_KEY` (а также параметры первого админа или создайте его скриптом ниже):
   ```bash
   cp .env.example .env.local
   ```
3. Запустите в режиме разработки:
   ```bash
   npm run dev
   ```
4. Откройте [http://localhost:3000](http://localhost:3000) (админ-панель: `/admin/login`).

## Первый вход в админку

Пароль по умолчанию **удалён** из кода. Если таблица `admin_users` пуста, создайте первого суперадмина (минимум 12 символов пароля) одним из способов:

1. Через CLI-скрипт (рекомендуется):
   ```bash
   node scripts/create-admin.mjs --email admin@yourdomain.md --password "StrongPassword123!" --name "Администратор"
   ```
2. Либо временно задав `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD` (>= 12 символов) и `INITIAL_ADMIN_NAME` в `.env.local` до первого обращения к `/admin/login`, после чего очистите эти переменные.

> **Важно:** если приложение уже было развёрнуто ранее со старым паролем по умолчанию — немедленно смените пароль `admin@aeroroute.md`.

## Переменные окружения (`.env.example`)

| Переменная | Назначение | По умолчанию |
|---|---|---|
| `GEMINI_API_KEY` | Серверный ключ Google Gemini API (**не** `NEXT_PUBLIC_`) | — |
| `GEMINI_MODEL` / `GEMINI_BACKUP_MODELS` | Основная и резервные модели Gemini | `gemini-3.8-flash` |
| `GEMINI_MAX_OUTPUT_TOKENS`, `GEMINI_MAX_TOOL_CALLS`, `GEMINI_MAX_RETRIES`, `GEMINI_TIMEOUT_MS`, `GEMINI_TEMPERATURE`, `GEMINI_MAX_HISTORY_*`, `GEMINI_DEBUG` | Ограничения и диагностика AI-агента | см. `.env.example` |
| `AI_DAILY_REQUEST_LIMIT` / `AI_DAILY_MODEL_CALL_LIMIT` | Суточный лимит запросов и вызовов модели в `ai_usage` | `2000` / `8000` |
| `TRUST_PROXY` | Доверять `X-Real-IP` (`1` только за nginx, перезаписывающим заголовок) | `0` |
| `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` / `INITIAL_ADMIN_NAME` | Одноразовая инициализация первого суперадмина | — |
| `UPLOADS_DIR` | Директория хранения загруженных медиа (вне `public/`) | `data/uploads` |
| `DB_PATH` | Путь к SQLite БД | `data/aeroroute.db` |
| `PYTHON_BIN` | Имя/путь Python-интерпретатора для парсера Google Maps | `python3` |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Уведомления менеджерам о новых заявках из формы бронирования | — |
| `BOOKINGS_RETENTION_MONTHS` | Срок хранения ПДн в заявках до обезличивания | `12` |
| `TURNSTILE_SECRET_KEY` / `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Опциональная защита формы заявок Cloudflare Turnstile | — |
| `NUITEE_API_KEY` / `NUITEE_MCP_URL` / `USE_LIVE_PARSERS` / `SCRAPFLY_API_KEY` / `GOOGLE_PLACES_API_KEY` / `TRIPADVISOR_API_KEY` | Внешние интеграции синхронизации | `false` / — |

## Развёртывание за nginx

Чтобы rate limiter чата/логина/заявок видел реальные IP клиентов и не мог быть обойдён подделкой заголовков, установите `TRUST_PROXY=1` только при следующей конфигурации nginx:

```nginx
limit_req_zone $binary_remote_addr zone=chat:10m rate=10r/m;

server {
  location /api/chat {
    limit_req zone=chat burst=5 nodelay;
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr; # перезапись, не $proxy_add_x_forwarded_for
  }

  # Опциональная быстрая раздача загрузок напрямую nginx (вместо Next.js route /uploads/[...path])
  location /uploads/ {
    alias /path/to/turagentstvo/data/uploads/;
    expires 30d;
    add_header X-Content-Type-Options "nosniff";
  }

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
  }
}
```

Дополнительно обязательно установите жёсткие лимиты расходов и квот на ключ `GEMINI_API_KEY` в Google Cloud / Google AI Studio.

## Cron-задачи

Рекомендуемое расписание на production VPS:
- **Ежедневное обновление курсов валют (BNM -> `fx_rates`):**
  ```cron
  0 8 * * * cd /path/to/turagentstvo && node scripts/update-fx.mjs >> /var/log/aeroroute-fx.log 2>&1
  ```
- **Пакетный перевод новых/помеченных отелей (`needs_translation = 1`) через Gemini:**
  ```cron
  30 3 * * * cd /path/to/turagentstvo && node scripts/translate-catalog.mjs --limit=40 --delay=1200 >> /var/log/aeroroute-tx.log 2>&1
  ```
- **Обезличивание ПДн в старых заявках (старше `BOOKINGS_RETENTION_MONTHS`):**
  ```cron
  0 4 1 * * cd /path/to/turagentstvo && node scripts/purge-old-bookings.mjs >> /var/log/aeroroute-purge.log 2>&1
  ```

## Опциональные зависимости для парсинга рейтингов

Кнопка ручного парсинга Google Maps в `/admin/ratings` вызывает `scripts/parse_google_maps_url.py` через `PYTHON_BIN` (по умолчанию `python3`, не более 1 параллельного браузера):
```bash
python3 -m pip install playwright
python3 -m playwright install chromium
```
Если на сервере эти зависимости не требуются, оценки Google можно вводить вручную в `/admin/ratings` (или перейти на Google Places API (New)).

## Бэкап `data/` (БД и загрузки)

Поскольку база работает в режиме SQLite WAL (`aeroroute.db` + `-wal`/`-shm`), не копируйте файл обычным `cp` под нагрузкой — используйте штатный `.backup` или API SQLite + копию загрузок:
```bash
sqlite3 /path/to/data/aeroroute.db ".backup '/backups/aeroroute-$(date +%F).db'"
tar -czf "/backups/uploads-$(date +%F).tar.gz" -C /path/to/data uploads
```

## Примечание по масштабированию SQLite (`node:sqlite`)

Текущая архитектура использует синхронный драйвер `node:sqlite`. Для текущего масштаба (~1600 отелей, один VPS) это быстро и надёжно. При росте нагрузки и горизонтальном масштабировании на несколько инстансов потребуется переход на внешнюю БД (PostgreSQL / Turso) — базовый экспорт каталога уже подготовлен (`npm run catalog:export`).

## Скрипты
- `npm run dev` — запуск Next.js dev-сервера
- `npm run build` / `npm start` — production-сборка и запуск
- `npm test` — автотесты (включая `api-auth-guard` и `security-hardening`)
- `npm run lint` — проверка ESLint
- `npx tsc --noEmit` — строгая проверка TypeScript
- Подробный справочник всех служебных скриптов: [scripts/README.md](scripts/README.md)
