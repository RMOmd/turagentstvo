# Скрипты `scripts/`

Ниже перечислены все скрипты каталога `scripts/`, их назначение и актуальность. Перед любым массовым запуском парсеров сверяйте `docs/PARSING_PLAN.md` и таблицу `hotel_source_sync`.

## Актуальные эксплуатационные и security-скрипты

| Скрипт | Назначение | Как запускать |
|---|---|---|
| `create-admin.mjs` | Создаёт или обновляет администратора (пароль от 12 символов, учитывает `DB_PATH`) | `node scripts/create-admin.mjs --email admin@example.com --password "..."` |
| `update-fx.mjs` | Обновляет курсы `MDL / USD / EUR` в таблице `fx_rates` по официальному XML НБМ (BNM); при сбое сохраняет старые курсы | `node scripts/update-fx.mjs` (рекомендуется cron раз в сутки) |
| `translate-catalog.mjs` | Переводит недостающие `pitch_*` и `full_description_*` через Gemini API батчами с приоритетом `needs_translation = 1` | `node scripts/translate-catalog.mjs --limit=20 --delay=1000` |
| `purge-old-bookings.mjs` | Обезличивает старые заявки (`client_name = '—'`, `client_contact = '—'`) старше `BOOKINGS_RETENTION_MONTHS` (по умолчанию 12 мес.) | `node scripts/purge-old-bookings.mjs --dry-run` / без флага для применения |
| `audit-source-urls.mjs` | Проверяет `hotel_source_sync` на не-HTTPS и неразрешённые домены (без автоудаления) | `node scripts/audit-source-urls.mjs` |
| `mark-osm-drafts.mjs` | Находит OSM/неверифицированные карточки и переводит их в `status = 'draft'` | `node scripts/mark-osm-drafts.mjs` (`--dry-run` по умолчанию) или `--apply` |
| `report-image-sources.mjs` | Отчёт по доменам `image_url` в каталоге отелей (контроль авторских прав и внешних фото) | `node scripts/report-image-sources.mjs` |
| `migrate-uploads.mjs` | Копирует загруженные файлы из `public/uploads/` в `UPLOADS_DIR` (`data/uploads/`) без удаления исходников | `node scripts/migrate-uploads.mjs` |
| `parse_google_maps_url.py` | Headless Playwright-парсер оценки Google Maps; вызывается из `/api/admin/ratings` через `PYTHON_BIN` | `python3 scripts/parse_google_maps_url.py "https://..."` |

## Обслуживание каталога, экспорта и рейтингов (актуально)

| Скрипт | Назначение | Как запускать |
|---|---|---|
| `export-catalog.mjs` | Выгружает чистый каталог (без `admin_users`, `admin_sessions`, `ai_chat_sessions`, `bookings`) в `exports/` | `npm run catalog:export` |
| `import-catalog.mjs` | Импортирует `exports/aeroroute-catalog.json` в SQLite | `npm run catalog:import` |
| `status-ratings.mjs` | Показывает сводку покрытия каталога оценками и отзывами | `npm run status:ratings` |
| `audit-unrated.mjs` | Выводит список отелей без рейтингов или с `needs_rescore = 1` | `npm run audit:unrated` |
| `sync-all-ratings.mjs` | Сводная синхронизация рейтингов (использовать с учётом ограничений внешних площадок) | `npm run sync:ratings` |
| `nuitee-sync.mjs` | Синхронизация отелей через официальный Nuitee API (`NUITEE_API_KEY`) | `node scripts/nuitee-sync.mjs` |
| `cleanup-duplicates.mjs` | Поиск и очистка дубликатов отелей | `node scripts/cleanup-duplicates.mjs` |
| `merge-hotel-duplicates.mjs` | Объединение дублирующих записей отелей с переносом истории и связей | `node scripts/merge-hotel-duplicates.mjs` |

## Устаревшие / одноразовые скрипты (Historical)

Следующие скрипты использовались на этапе первичного наполнения и восстановления данных. Их логика частично пересекается, поэтому для регулярной работы они **не рекомендуются**:

- **Рейтинги и карты:** `enrich-db-ratings.mjs`, `enrich-google-maps.mjs`, `sync-tophotels-all.mjs`, `sync-tripadvisor-all.mjs` — *устарели* (перекрываются админ-панелью `/admin/ratings` и `sync-all-ratings.mjs`; в проме предпочтителен переход на официальные API).
- **Скрапинг JoinUP и тексты:** `import-joinup-sitemaps.mjs`, `import_joinup_global.py`, `import_tr_eg_joinup.py`, `import_turkey_joinup.py`, `inspect_ju_search.py`, `sync_all_joinup_hotels.py`, `sync_joinup_descriptions.py`, `repair_all_pitches.py` — *одноразовые / устарели* (для партнёрских каталогов требуется официальная выгрузка/API).
