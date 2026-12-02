<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Правила проекта AERO // ROUTE

1. **Мультиязычность (`RU | RO | EN`):**
   - Любой новый UI-элемент, кнопка, фильтр, плейсхолдер или текст ошибки сразу переводится на русский, румынский и английский в `src/lib/i18n.ts`.

2. **Локаль, даты и цены:**
   - Вылет по умолчанию — `Кишинёв (RMO)`.
   - Поддерживаемые валюты — `MDL | $ | €`.
   - Стоимость всегда отображается за всё выбранное количество ночей (никогда «за ночь»).
   - Даты вылета не могут быть в прошлом (`min={todayIso}`).

3. **Парсинг без повторов:**
   - Перед запуском любого нового парсинга обязательно проверять `hotel_source_sync` и `docs/PARSING_PLAN.md`.
   - Уже обработанные ID пропускать, а после выполнения сразу обновлять `docs/PARSING_PLAN.md`.

4. **Очистка текста и HTML-сущностей (ОБЯЗАТЕЛЬНО для ВСЕХ текстовых полей):**
   - Декодировать все HTML-сущности (`&amp;`, `&nbsp;`, `&quot;`, `&#39;`, `&lt;`, `&gt;` и др.) и убирать мусорную разметку **во всех входящих строках без исключения**: в **отзывах (`reviews`)**, в `full_description`, в названиях отелей и в заголовках.
   - Ни одна нераскодированная HTML-сущность (`&amp;` и т.п.) не должна попадать в базу данных, JSON или UI. При наличии общей утилиты очистки текста (например, `cleanText()`) пропускать через неё каждый текст при импорте/парсинге.

5. **Отзывы и описания отелей:**
   - **Отзывы:** сохранять только за последние **90 дней** (`MAX_REVIEW_AGE_DAYS = 90`), полностью исключая дубли.
   - **Описания (`full_description`):** после декодирования HTML-сущностей удалять технические заголовки и хвосты, разбивать разделы и перечисления (по `;` и `-`) в отдельные пункты с маркером `•` для отображения чипами.
   - **Фильтр названий:** не импортировать отели с нечитаемыми арабскими названиями без латиницы или кириллицы.