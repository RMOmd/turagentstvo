# План парсинга базы отелей и отзывов (AERO // ROUTE)

## 1. Текущий статус базы (`data/aeroroute.db`)

### Текущее покрытие внешними рейтингами:
- **Всего отелей в базе:** 1597 (1524 активных, 73 скрытых OSM/непакетных записей)
- **С подтверждёнными внешними оценками:** 1590 по всей БД (100%) / 1519 (99.7%) среди активных
- **Google Maps:** 1459 по всей БД (1389 активных)
- **TopHotels:** 1041 по всей БД (1007 активных)
- **TripAdvisor:** 90 по всей БД (53 активных)
- **На перепроверку (без оценок):** 5 среди активных (0.3%)
- **Сверка с JoinUP:** 1447 из 1524 (95%) привязаны напрямую к `joinup.md` (`hotel_source_sync`), остальные 77 — проверенные отели 4★–5★ (Египет TopHotels и люкс-флагманы)
- **Дата последнего обновления:** 01.12.2026, 21:52 (Кишинёв)

### Текущее покрытие и каталог:
- **Всего активных отелей в базе:** 1524 (все 25 пакетных направлений JoinUP)
- **Турция:** 354 | **Египет:** 287 | **Греция:** 127 | **Испания:** 111 | **Таиланд:** 92 | **Болгария:** 76 | **Италия:** 63
- **Черногория:** 58 | **Индонезия:** 46 | **Хорватия:** 40 | **Танзания:** 35 | **Вьетнам:** 33 | **Мальдивы:** 31 | **Грузия:** 30
- **Шри-Ланка:** 23 | **Доминикана:** 22 | **ОАЭ:** 20 | **Франция:** 19 | **Тунис:** 18 | **Кипр:** 12 | **Словения:** 10 | **Индия / Иордания / Мексика / Сингапур:** 17
- **Качество данных:** 100% активных отелей (1524/1524) имеют фото, RU-описания и чистые питчи без обрывов, а также `0` нераскодированных HTML-сущностей.
- **Дата последнего обновления:** 01.12.2026, 20:17 (Кишинёв)

---

## 2. Уже спарсено с TopHotels (не повторять!)
### Спарсены полностью (`full_description` + `image_url` + привязка в `hotel_source_sync`):
| Статус | Название отеля | Страна / Курорт | TopHotels ID |
|---|---|---|---:|
| [x] | Sunny Days Palma De Mirette Resort | Египет / Хургада | `al1166` |
| [x] | JAZ Mirabel Park & Club | Египет / Набк Бей | `al27448` |
| [x] | Jaz Elite Asteria | Египет / Сахль-Хашиш | `al334272` |
| [x] | Jaz Makadi Oasis Resort | Египет / Макади Бэй | `al5673` |
| [x] | Jaz Makadina | Египет / Макади Бэй | `al2094` |
| [x] | Jaz Makadi Saraya Resort | Египет / Макади Бэй | `al5916` |
| [x] | SUNRISE Alora Aqua Park Resort | Египет / Хургада | `al171357` |
| [x] | SUNRISE Remal Beach Resort | Египет / Рас Насрани | `al13627` |
| [x] | Movenpick Resort & Spa El Gouna | Египет / Эль Гуна | `al1152` |
| [x] | Sunrise White Hills Resort | Египет / Шаркс Бей | `al330089` |
| [x] | SUNRISE Royal Makadi Resort-Select- | Египет / Макади Бэй | `al21246` |
| [x] | Desert Rose | Египет / Хургада | `al4018` |
| [x] | V Grand Resort Sahl Hasheesh | Египет / Сахль-Хашиш | `al28484` |
| [x] | SUNRISE Diamond Beach Resort -Grand Select- | Египет / Рас Ум Эль Сид | `al29940` |
| [x] | Pickalbatros Royal Moderna Resort - Sharm El Sheikh | Египет / Набк Бей | `al13925` |
| [x] | Island View Resort | Египет / Шаркс Бей | `al5422` |
| [x] | Pickalbatros Aqua Blu Resort - Sharm El Sheikh | Египет / Рас Ум Эль Сид | `al28783` |
| [x] | Mirage Bay Resort & Aqua Park | Египет / Хургада | `al1182` |
| [x] | Sea Beach Edge by Rotana | Египет / Набк Бей | `al30354` |
| [x] | SUNRISE Garden Beach Resort Select | Египет / Хургада | `al5051` |
| [x] | Sunny Days El Palacio Resort | Египет / Хургада | `al5324` |
| [x] | Marlin Inn Azur Resort | Египет / Хургада | `al1177` |
| [x] | Seagull Beach Resort | Египет / Хургада | `al1813` |
| [x] | Long Beach Resort | Египет / Хургада | `al4893` |
| [x] | SUNRISE Holidays Resort - Adults Only | Египет / Хургада | `al5185` |
| [x] | Sunrise Serano Aqua Park Resort | Египет / Хургада | `al38667` |
| [x] | Gravity Hotel & Aquapark Sahl Hasheesh | Египет / Сахль-Хашиш | `al319921` |
| [x] | SUNRISE Aqua Joy Resort | Египет / Хургада | `al95036` |
| [x] | The Grand Hotel Sharm El Sheikh | Египет / Рас Ум Эль Сид | `al32923` |
| [x] | SUNRISE Arabian Beach Resort -Grand Select- | Египет / Шаркс Бей | `al90673` |
| [x] | Beach Albatros Resort - Hurghada | Египет / Хургада | `al107` |
| [x] | Sentido Caribbean World Soma Bay | Египет / Сома-Бей | `al30420` |
| [x] | Pickalbatros Dana Beach Resort - Hurghada | Египет / Хургада | `al12012` |
| [x] | SUNRISE Remal Resort | Египет / Шарм-эш-Шейх | `al42199` |
| [x] | Nubian Village | Египет / Набк Бей | `al5239` |
| [x] | The Seti Sharm Palm Beach Resort | Египет / Шарм Эль Майя | `al2632` |
| [x] | Meraki Resort Hurghada (Adults Only) | Египет / Хургада | `al316587` |
| [x] | Pickalbatros Jungle Aqua Park Resort - Neverland Hurghada | Египет / Хургада | `al41190` |
| [x] | AMC Royal Hotel & Spa | Египет / Хургада | `al52643` |
| [x] | Grand Oasis Resort | Египет / Шаркс Бей | `al5054` |
| [x] | Charmillion Club Resort | Египет / Набк Бей | `al4113` |
| [x] | Pickalbatros Alf Leila Wa Leila Resort - Neverland Hurghada | Египет / Хургада | `al663` |
| [x] | Pickalbatros Citadel Resort - Sahl Hasheesh | Египет / Сахль-Хашиш | `al34188` |
| [x] | Sheraton Sharm Hotel, Resort, Villas & Spa | Египет / Эль Монтаза | `al10260` |
| [x] | Sharming Inn Hotel | Египет / Рас Ум Эль Сид | `al127359` |
| [x] | Dreams Beach Resort Sharm El Sheikh | Египет / Рас Ум Эль Сид | `al230` |
| [x] | King Tut Aqua Park Beach Resort | Египет / Хургада | `al11636` |
| [x] | Aladdin Beach Resort | Египет / Хургада | `al106` |
| [x] | Island Garden Resort | Египет / Шаркс Бей | `al13623` |
| [x] | Il Mercato Splash Aqua park | Египет / Хадаба | `al53112` |
| [x] | Pickalbatros Palace Resort - Hurghada | Египет / Хургада | `al35037` |
| [x] | JAZ Elite Makadi | Египет / Макади Бэй | `al2097` |
| [x] | Sindbad Club | Египет / Хургада | `al6135` |
| [x] | Stella Beach Resort & SPA Makadi Bay | Египет / Макади Бэй | `al34247` |
| [x] | Reef Oasis Blue Bay Resort & Spa | Египет / Эль-Баша-Бей | `al28335` |
| [x] | Amwaj Oyoun Resort & Casino | Египет / Набк Бей | `al28122` |
| [x] | Nubian Island | Египет / Набк Бей | `al20120` |
| [x] | Stella Gardens Resort & SPA Makadi Bay | Египет / Макади Бэй | `al86945` |
| [x] | Blend Club Aqua Resort | Египет / Хургада | `al301` |
| [x] | Palm Beach Resort | Египет / Хургада | `al4162` |
| [x] | Reef Oasis Beach Resort | Египет / Хадаба | `al1803` |
| [x] | DoubleTree by Hilton Sharm El Sheikh - Sharm Bay | Египет / Шарм-эш-Шейх | `al5053` |
| [x] | Naama Bay Hotel & Resort | Египет / Наама Бей | `al21826` |
| [x] | The Grand Waterworld Makadi | Египет / Макади Бэй | `al82903` |
| [x] | Pickalbatros Aqua Blu Resort - Hurghada | Египет / Хургада | `al22259` |
| [x] | Continental Plaza Beach Resort | Египет / Шаркс Бей | `al29816` |
| [x] | Jaz Fanara Resort & Residence | Египет / Рас Ум Эль Сид | `al4116` |
| [x] | Pharaoh Azur Resort | Египет / Хургада | `al30008` |
| [x] | SRNTY Sea Reef | Египет / Хургада | `al26638` |
| [x] | Club El Faraana Reef | Египет / Рас Ум Эль Сид | `al2103` |
| [x] | Jolie Ville Resort & Casino Sharm El Sheikh | Египет / Шарм-эш-Шейх | `al1801` |
| [x] | Grand Rotana Resort & Spa | Египет / Шаркс Бей | `al20859` |
| [x] | Sharm Plaza Hotel | Египет / Шарм-эш-Шейх | `al1796` |
| [x] | Xperience Kiroseiz Parkland | Египет / Наама Бей | `al12495` |
| [x] | Monte Carlo Sharm Resort & Spa | Египет / Рас Ум Эль Сид | `al1804` |
| [x] | Tropitel Sahl Hasheesh | Египет / Сахль-Хашиш | `al70144` |
| [x] | Siva Golden Bay Makadi | Египет / Макади Бэй | `al29299` |
| [x] | Safir Sharm Waterfalls Resort | Египет / Рас Ум Эль Сид | `al231` |
| [x] | Sharm Grand Plaza Resort | Египет / Набк Бей | `al27358` |
| [x] | Novotel Sharm el Sheikh (Palm) | Египет / Наама Бей | `al29432` |
| [x] | Ivy Cyrene Sharm Resort Adults Friendly Plus 13 | Египет / Эль Монтаза | `al28874` |
| [x] | SUNRISE Montemare Resort - Grand Select - | Египет / Хадаба | `al73245` |
| [x] | Le Pacha Resort | Египет / Хургада | `al1170` |
| [x] | Pickalbatros White Beach Resort - Hurghada | Египет / Хургада | `al305003` |
| [x] | Parrotel Beach Resort | Египет / Набк Бей | `al1802` |
| [x] | New Eagles Downtown Zahabia Resort & Aqua Park | Египет / Хургада | `al5242` |
| [x] | Domina Coral Bay Oasis | Египет / Корал Бей | `al8609` |
| [x] | Pickalbatros Blu Spa Resort - Adults Friendly 16 Years Plus | Египет / Хургада | `al327114` |
| [x] | Jaz Belvedere | Египет / Эль Монтаза | `al13546` |
| [x] | Meraki Resort Sharm El Sheikh | Египет / Рас Насрани | `al328943` |
| [x] | Jaz Mirabel Beach | Египет / Южный Синай Мухафаза | `al26076` |
| [x] | Xperience Sea Breeze Resort | Египет / Шаркс Бей | `al70320` |
| [x] | Premier Le Reve Hotel & Spa (Adults Only) | Египет / Сахль-Хашиш | `al35803` |
| [x] | Pickalbatros Laguna Vista Beach Resort & Aqua Park | Египет / Набк Бей | `al1185` |
| [x] | Royal Holiday Beach Resort & Casino Sharm El-Sheikh | Египет / Наама Бей | `al1808` |
| [x] | Titanic Beach Spa & Aqua Park | Египет / Хургада | `al29677` |
| [x] | Coral Beach Resort Montazah | Египет / Рас Насрани | `al6432` |
| [x] | Nesco Waves | Египет / Шаркс Бей | `al46440` |
| [x] | SRNTY Sun Ray | Египет / Макади Бэй | `al69660` |
| [x] | Cleopatra Luxury Resort Makadi Bay | Египет / Макади Бэй | `al103332` |
| [x] | Diamond Beach Hotel by White Valley Hotels & Resorts | Египет / Хургада | `al4017` |
| [x] | Jasmine Palace Resort & Spa | Египет / Хургада | `al144526` |
| [x] | Sharm Holiday | Египет / Наама Бей | `al1806` |
| [x] | Queen Sharm Resort | Египет / Рас Ум Эль Сид | `al21945` |
| [x] | TUI Magic Life Redsina Sharm El Sheikh | Египет / Набк Бей | `al6122` |
| [x] | Faraana Heights | Египет / Набк Бей | `al51395` |
| [x] | Palm Royale Resort Soma Bay | Египет / Сома-Бей | `al10887` |
| [x] | Domina Coral Bay Aquamarine | Египет / Корал Бей | `al8610` |
| [x] | Cataract Resort & Aqua Park Naama Bay | Египет / Наама Бей | `al13544` |
| [x] | Sentido Reef Oasis Senses Aqua Park Resort | Египет / Хадаба | `al69067` |
| [x] | Jaz Neo Naama Bay | Египет / Наама Бей | `al42921` |
| [x] | Movenpick Resort Sharm El Sheikh Naama Bay | Египет / Наама Бей | `al1807` |
| [x] | Menaville Safaga | Египет / Сафага | `al2100` |
| [x] | Eagles Paradise Abu Soma Resort | Египет / Сома-Бей | `al322382` |
| [x] | Cataract Layalina Resort | Египет / Шарм-эш-Шейх | `al6125` |
| [x] | Dessole Holiday Taba Resort | Египет / Таба | `al13581` |
| [ ] | *(ошибка таймаута, допарсить)* | Египет | `al28548` |
| [ ] | *(ошибка таймаута, допарсить)* | Египет | `al90338` |
| [ ] | *(ошибка таймаута, допарсить)* | Египет | `al189422` |

### Страницы 1–8 каталога TopHotels Египта завершены (111+ отелей с полным описанием, фото и отзывами). Следующий этап:
- [ ] Спарсить стр. 1 каталога Турции (Анталья, Белек, Сиде, Аланья, Кемер, Бодрум).

---

## 3. Поэтапный план парсинга по странам
### Этап 1. Добор топ-курортов Турции и Египта (приоритет вылетов из Кишинёва RMO)
- [ ] Допарсить оставшиеся 6 отелей со стр. 1 каталога TopHotels (`al330089`, `al21246`, `al4018`, `al28484`, `al29940`, `al13925`).
- [ ] Пройти стр. 2–3 каталога Турции (Анталья, Белек, Сиде, Аланья, Кемер, Бодрум) — 30–50 отелей.
- [ ] Пройти стр. 1–2 каталога Египта (Шарм-эш-Шейх, Хургада, Марса-Алам) — 30–50 отелей.

### Этап 2. Греция, Кипр, Тунис
- [ ] Греция (Крит, Родос, Халкидики, Корфу) — 25–30 отелей с `full_description` и `image_url`.
- [ ] Кипр (Айя-Напа, Протарас, Лимасол, Пафос) — 20–25 отелей.
- [ ] Тунис (Хаммамет, Сусс, Монастир, Джерба) — 20 отелей.

### Этап 3. Дальнемагистральные и круглогодичные направления
- [ ] ОАЭ (Дубай, Абу-Даби, Рас-эль-Хайма) — 20 отелей.
- [ ] Мальдивы / Таиланд — по 10–15 отелей.

### Этап 4. Сбор и актуализация отзывов (без дубликатов)
- [ ] Доработать парсер живых отзывов в `src/lib/sync/parsers/tophotels.ts` под актуальную верстку отзывов TopHotels.
- [ ] Запускать `POST /api/sync` для инкрементальной дозагрузки отзывов (дедупликация по `content_hash` + `early stop`).

---

## 4. Правила защиты от повторов и лимитов
1. **Проверка перед запросом к Scrapfly:** всегда проверять наличие `hotel_external_id` в `hotel_source_sync` и `full_description IS NOT NULL` в `hotels` — пропускать уже спарсенные отели.
2. **Ротация ключей Scrapfly:** в `.env.local` указывать `SCRAPFLY_API_KEYS=key1,key2,...` — при `402/429` клиент в `src/lib/sync/scrapfly.ts` автоматически переключится на следующий ключ и продолжит с необработанных отелей.
3. **Форматирование:** при сохранении `full_description` сразу удалять `Общее описание отеля` / `Показать больше информации`, декодировать `&amp;`, разбивать разделы и буллиты `•`.

