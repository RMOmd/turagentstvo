import { getDb } from './db';
import { CountryInfo, Hotel, ReviewSource } from '@/types/travel';
import crypto from 'node:crypto';

const COUNTRIES_SEED: CountryInfo[] = [
  {
    code: 'TR',
    name: 'Турция',
    region: 'Europe',
    capital: 'Анкара',
    best_season: 'Май – Октябрь',
    visa_info: 'Без визы до 60 дней',
    avg_flight_hours: 4.5,
    avg_price_per_week_rub: 135000,
    vibe_tags: ['family', 'gastronomy', 'quiet', 'beach'],
    description: 'От уединенных бухт Эгейского побережья до премиальных семейных курортов Белека и гастрономии Стамбула.',
    monthly_prices: [
      { month: 'Янв', price: 85000 }, { month: 'Фев', price: 82000 }, { month: 'Мар', price: 95000 },
      { month: 'Апр', price: 115000 }, { month: 'Май', price: 145000 }, { month: 'Июн', price: 175000 },
      { month: 'Июл', price: 210000 }, { month: 'Авг', price: 220000 }, { month: 'Сен', price: 165000 },
      { month: 'Окт', price: 135000 }, { month: 'Ноя', price: 98000 }, { month: 'Дек', price: 90000 },
    ],
  },
  {
    code: 'IT',
    name: 'Италия',
    region: 'Europe',
    capital: 'Рим',
    best_season: 'Апрель – Июнь, Сентябрь – Октябрь',
    visa_info: 'Шенгенская виза',
    avg_flight_hours: 5.5,
    avg_price_per_week_rub: 210000,
    vibe_tags: ['gastronomy', 'sightseeing', 'quiet'],
    description: 'Тосканские виллы, Амальфитанское побережье, камерные бутик-отели Рима и винные маршруты.',
    monthly_prices: [
      { month: 'Янв', price: 150000 }, { month: 'Фев', price: 155000 }, { month: 'Мар', price: 170000 },
      { month: 'Апр', price: 195000 }, { month: 'Май', price: 215000 }, { month: 'Июн', price: 245000 },
      { month: 'Июл', price: 270000 }, { month: 'Авг', price: 285000 }, { month: 'Сен', price: 225000 },
      { month: 'Окт', price: 190000 }, { month: 'Ноя', price: 160000 }, { month: 'Дек', price: 175000 },
    ],
  },
  {
    code: 'AE',
    name: 'ОАЭ',
    region: 'Middle East',
    capital: 'Абу-Даби',
    best_season: 'Октябрь – Апрель',
    visa_info: 'Без визы до 90 дней',
    avg_flight_hours: 5.5,
    avg_price_per_week_rub: 190000,
    vibe_tags: ['family', 'luxury', 'quiet'],
    description: 'Безупречный сервис, теплый Персидский залив зимой, архитектура будущего и уединенные курорты Саадията.',
    monthly_prices: [
      { month: 'Янв', price: 210000 }, { month: 'Фев', price: 205000 }, { month: 'Мар', price: 215000 },
      { month: 'Апр', price: 195000 }, { month: 'Май', price: 155000 }, { month: 'Июн', price: 125000 },
      { month: 'Июл', price: 115000 }, { month: 'Авг', price: 115000 }, { month: 'Сен', price: 145000 },
      { month: 'Окт', price: 190000 }, { month: 'Ноя', price: 220000 }, { month: 'Дек', price: 240000 },
    ],
  },
  {
    code: 'TH',
    name: 'Таиланд',
    region: 'Asia',
    capital: 'Бангкок',
    best_season: 'Ноябрь – Март',
    visa_info: 'Без визы до 60 дней',
    avg_flight_hours: 9.5,
    avg_price_per_week_rub: 175000,
    vibe_tags: ['quiet', 'gastronomy', 'nature', 'adults_only'],
    description: 'Тропические острова, тихие бухты Самуи и Пхукета, уединенные виллы в джунглях и яркая уличная гастрономия.',
    monthly_prices: [
      { month: 'Янв', price: 220000 }, { month: 'Фев', price: 210000 }, { month: 'Мар', price: 185000 },
      { month: 'Апр', price: 165000 }, { month: 'Май', price: 140000 }, { month: 'Июн', price: 135000 },
      { month: 'Июл', price: 145000 }, { month: 'Авг', price: 150000 }, { month: 'Сен', price: 135000 },
      { month: 'Окт', price: 155000 }, { month: 'Ноя', price: 195000 }, { month: 'Дек', price: 235000 },
    ],
  },
  {
    code: 'MV',
    name: 'Мальдивы',
    region: 'Asia',
    capital: 'Мале',
    best_season: 'Декабрь – Апрель',
    visa_info: 'Без визы до 30 дней',
    avg_flight_hours: 9.0,
    avg_price_per_week_rub: 380000,
    vibe_tags: ['quiet', 'adults_only', 'luxury'],
    description: 'Абсолютная тишина, домашние коралловые рифы и виллы прямо над водой для полной перезагрузки.',
    monthly_prices: [
      { month: 'Янв', price: 460000 }, { month: 'Фев', price: 450000 }, { month: 'Мар', price: 410000 },
      { month: 'Апр', price: 370000 }, { month: 'Май', price: 290000 }, { month: 'Июн', price: 270000 },
      { month: 'Июл', price: 280000 }, { month: 'Авг', price: 295000 }, { month: 'Сен', price: 285000 },
      { month: 'Окт', price: 330000 }, { month: 'Ноя', price: 390000 }, { month: 'Дек', price: 480000 },
    ],
  },
  {
    code: 'JP',
    name: 'Япония',
    region: 'Asia',
    capital: 'Токио',
    best_season: 'Март – Май, Октябрь – Ноябрь',
    visa_info: 'Виза (оформляется бесплатно за 4–5 дней)',
    avg_flight_hours: 10.5,
    avg_price_per_week_rub: 260000,
    vibe_tags: ['gastronomy', 'sightseeing', 'quiet'],
    description: 'Сочетание древних храмов Киото, гастрономии уровня Мишлен и горячих источников рёканов.',
    monthly_prices: [
      { month: 'Янв', price: 210000 }, { month: 'Фев', price: 215000 }, { month: 'Мар', price: 290000 },
      { month: 'Апр', price: 310000 }, { month: 'Май', price: 250000 }, { month: 'Июн', price: 220000 },
      { month: 'Июл', price: 235000 }, { month: 'Авг', price: 245000 }, { month: 'Сен', price: 240000 },
      { month: 'Окт', price: 275000 }, { month: 'Ноя', price: 285000 }, { month: 'Дек', price: 230000 },
    ],
  },
  {
    code: 'MA',
    name: 'Марокко',
    region: 'Africa',
    capital: 'Рабат',
    best_season: 'Март – Май, Сентябрь – Ноябрь',
    visa_info: 'Без визы до 90 дней',
    avg_flight_hours: 6.5,
    avg_price_per_week_rub: 165000,
    vibe_tags: ['sightseeing', 'gastronomy', 'nature'],
    description: 'Аутентичные риады Марракеша, Атласские горы, океанский бриз Эс-Сувейры и пустыня Сахара.',
    monthly_prices: [
      { month: 'Янв', price: 140000 }, { month: 'Фев', price: 145000 }, { month: 'Мар', price: 165000 },
      { month: 'Апр', price: 180000 }, { month: 'Май', price: 175000 }, { month: 'Июн', price: 155000 },
      { month: 'Июл', price: 145000 }, { month: 'Авг', price: 145000 }, { month: 'Сен', price: 165000 },
      { month: 'Окт', price: 180000 }, { month: 'Ноя', price: 165000 }, { month: 'Дек', price: 155000 },
    ],
  },
  {
    code: 'PE',
    name: 'Перу',
    region: 'Americas',
    capital: 'Лима',
    best_season: 'Май – Сентябрь',
    visa_info: 'Без визы до 90 дней',
    avg_flight_hours: 16.0,
    avg_price_per_week_rub: 310000,
    vibe_tags: ['nature', 'sightseeing', 'gastronomy'],
    description: 'Треккинг в Андах, древний Мачу-Пикчу, Священная долина и лучшая гастрономия Южной Америки в Лиме.',
    monthly_prices: [
      { month: 'Янв', price: 280000 }, { month: 'Фев', price: 275000 }, { month: 'Мар', price: 285000 },
      { month: 'Апр', price: 300000 }, { month: 'Май', price: 320000 }, { month: 'Июн', price: 335000 },
      { month: 'Июл', price: 345000 }, { month: 'Авг', price: 340000 }, { month: 'Сен', price: 315000 },
      { month: 'Окт', price: 300000 }, { month: 'Ноя', price: 290000 }, { month: 'Дек', price: 295000 },
    ],
  },
  {
    code: 'AU',
    name: 'Австралия',
    region: 'Oceania',
    capital: 'Канберра',
    best_season: 'Октябрь – Апрель',
    visa_info: 'Электронная виза (eVisitor / Subclass 600)',
    avg_flight_hours: 18.5,
    avg_price_per_week_rub: 390000,
    vibe_tags: ['nature', 'gastronomy', 'active'],
    description: 'Большой Барьерный риф, дикая природа Тасмании, винодельни долины Баросса и океанские пляжи.',
    monthly_prices: [
      { month: 'Янв', price: 420000 }, { month: 'Фев', price: 410000 }, { month: 'Мар', price: 390000 },
      { month: 'Апр', price: 375000 }, { month: 'Май', price: 350000 }, { month: 'Июн', price: 340000 },
      { month: 'Июл', price: 345000 }, { month: 'Авг', price: 355000 }, { month: 'Сен', price: 370000 },
      { month: 'Окт', price: 395000 }, { month: 'Ноя', price: 410000 }, { month: 'Дек', price: 435000 },
    ],
  },
];

const HOTELS_SEED: Omit<Hotel, 'id' | 'needs_rescore' | 'updated_at'>[] = [
  {
    slug: 'd-maris-bay-marmaris',
    name: 'D Maris Bay',
    country: 'Турция',
    country_code: 'TR',
    region: 'Europe',
    city: 'Мармарис (п-ов Датча)',
    stars: 5,
    price_tier: 'luxury',
    base_price_night_rub: 68000,
    lat: 36.7745,
    lng: 28.0532,
    beach_surface: 'sand',
    vibe_tags: ['quiet', 'gastronomy', 'adults_only'],
    food_score: 9.6,
    beach_score: 9.5,
    sea_distance_m: 80,
    history_distance_km: 35.0,
    kids_score: 6.5,
    quiet_score: 9.7,
    overall_score: 9.6,
    agent_summary: {
      pitch: 'Уединенный курорт в заповедной бухте с 5 частными пляжами и ресторанами высокой кухни.',
      food_note: 'Рестораны Zuma, Nusr-Et и La Guérite; безупречные завтраки и свежие морепродукты.',
      beach_note: 'Привозной белый песок, пологий вход в воду, нет волн благодаря закрытой бухте.',
      surroundings_note: 'До моря 80 м на панорамном лифте; вокруг только сосны и море, до центра Мармариса 35 км.',
      honest_cons: 'Высокий чек на ужины a la carte, много лестниц и перепадов высот (есть багги).',
    },
  },
  {
    slug: 'maxx-royal-belek',
    name: 'Maxx Royal Belek Golf Resort',
    country: 'Турция',
    country_code: 'TR',
    region: 'Europe',
    city: 'Белек',
    stars: 5,
    price_tier: 'luxury',
    base_price_night_rub: 75000,
    lat: 36.8468,
    lng: 31.0785,
    beach_surface: 'sand',
    vibe_tags: ['family', 'gastronomy'],
    food_score: 9.8,
    beach_score: 9.2,
    sea_distance_m: 100,
    history_distance_km: 42.0,
    kids_score: 9.9,
    quiet_score: 7.4,
    overall_score: 9.5,
    agent_summary: {
      pitch: 'Эталонный семейный отель Турции с огромными сьютами и круглосуточным гастрономическим сервисом.',
      food_note: 'Собственная кондитерская, премиальный алкоголь, 7 ресторанов a la carte, детское меню.',
      beach_note: 'Широкий песчаный пляж 300 м с павильонами, пологий заход, но у кромки бывает мелкая галька.',
      surroundings_note: '100 м до моря; до исторического центра Антальи (Калеичи) 42 км.',
      honest_cons: 'В высокий сезон много семей с детьми, у главного бассейна шумно.',
    },
  },
  {
    slug: 'barut-hemera-side',
    name: 'Barut Hemera',
    country: 'Турция',
    country_code: 'TR',
    region: 'Europe',
    city: 'Сиде',
    stars: 5,
    price_tier: 'premium',
    base_price_night_rub: 32000,
    lat: 36.7834,
    lng: 31.3721,
    beach_surface: 'sand',
    vibe_tags: ['family', 'quiet', 'gastronomy', 'sightseeing'],
    food_score: 9.1,
    beach_score: 9.3,
    sea_distance_m: 120,
    history_distance_km: 2.5,
    kids_score: 8.6,
    quiet_score: 8.4,
    overall_score: 9.0,
    agent_summary: {
      pitch: 'Зеленый камерный отель в пешей доступности от античного Сиде с отличным питанием.',
      food_note: 'Сильный основной ресторан, тематические ужины, свежие фрукты и хороший кофе.',
      beach_note: 'Чистый золотистый песок и очень плавный заход в море — идеально для детей.',
      surroundings_note: '120 м до моря по ухоженному саду; до храма Аполлона и старого города всего 2.5 км по променаду.',
      honest_cons: 'Компактная территория, номера в основном здании чуть проще, чем в корпусах у сада.',
    },
  },
  {
    slug: 'hotel-de-russie-rome',
    name: 'Hotel de Russie, a Rocco Forte Hotel',
    country: 'Италия',
    country_code: 'IT',
    region: 'Europe',
    city: 'Рим',
    stars: 5,
    price_tier: 'luxury',
    base_price_night_rub: 89000,
    lat: 41.9089,
    lng: 12.4773,
    beach_surface: 'none',
    vibe_tags: ['sightseeing', 'gastronomy', 'quiet'],
    food_score: 9.4,
    beach_score: 1.0,
    sea_distance_m: 28000,
    history_distance_km: 0.3,
    kids_score: 7.0,
    quiet_score: 8.9,
    overall_score: 9.4,
    agent_summary: {
      pitch: 'Легендарный отель с секретным террасным садом между Пьяцца-дель-Пополо и Испанской лестницей.',
      food_note: 'Ресторан Le Jardin de Russie во внутреннем саду — одни из лучших завтраков в Риме.',
      beach_note: 'Городской отель, пляжа нет.',
      surroundings_note: '300 м до Испанской лестницы, все ключевые памятники Рима в пешей доступности.',
      honest_cons: 'Очень высокий прайс в весенне-осенний сезон; номера с видом на улицу могут быть чуть шумнее садовых.',
    },
  },
  {
    slug: 'st-regis-saadiyat-abu-dhabi',
    name: 'The St. Regis Saadiyat Island Resort',
    country: 'ОАЭ',
    country_code: 'AE',
    region: 'Middle East',
    city: 'Абу-Даби',
    stars: 5,
    price_tier: 'luxury',
    base_price_night_rub: 62000,
    lat: 24.5396,
    lng: 54.4267,
    beach_surface: 'sand',
    vibe_tags: ['quiet', 'family', 'gastronomy'],
    food_score: 9.3,
    beach_score: 9.8,
    sea_distance_m: 50,
    history_distance_km: 8.5,
    kids_score: 8.8,
    quiet_score: 9.1,
    overall_score: 9.4,
    agent_summary: {
      pitch: 'Белоснежный природный пляж с черепахами и дельфинами в 10 минутах от Лувра Абу-Даби.',
      food_note: 'Отличный шведский стол на завтрак, греческий и азиатский рестораны высокой кухни.',
      beach_note: 'Один из лучших природных песчаных пляжей ОАЭ с бирюзовой водой и пологим входом.',
      surroundings_note: 'Первая линия (50 м до воды); до музея Лувр Абу-Даби 8.5 км.',
      honest_cons: 'Зимой в январе-феврале вода в заливе бодрящая (+21°C), бассейны подогреваются.',
    },
  },
  {
    slug: 'six-senses-samui',
    name: 'Six Senses Samui',
    country: 'Таиланд',
    country_code: 'TH',
    region: 'Asia',
    city: 'Самуи',
    stars: 5,
    price_tier: 'luxury',
    base_price_night_rub: 54000,
    lat: 9.5752,
    lng: 100.0728,
    beach_surface: 'sand_pebble',
    vibe_tags: ['quiet', 'adults_only', 'nature', 'gastronomy'],
    food_score: 9.2,
    beach_score: 7.6,
    sea_distance_m: 140,
    history_distance_km: 12.0,
    kids_score: 5.5,
    quiet_score: 9.8,
    overall_score: 9.2,
    agent_summary: {
      pitch: 'Эко-виллы из тикового дерева на мысе с панорамным видом на Сиамский залив.',
      food_note: 'Собственная органическая ферма, ресторан Dining on the Rocks с видом на закат.',
      beach_note: 'Уединенная бухта с песком и камнями на дне, в отлив купаться сложно — лучше в панорамном бассейне.',
      surroundings_note: 'Полная приватность в джунглях на севере острова, 140 м спуск к воде.',
      honest_cons: 'Сильные отливы и неидеальный заход в море; много ступенек на территории.',
    },
  },
  {
    slug: 'soneva-fushi-maldives',
    name: 'Soneva Fushi',
    country: 'Мальдивы',
    country_code: 'MV',
    region: 'Asia',
    city: 'Атолл Баа',
    stars: 5,
    price_tier: 'luxury',
    base_price_night_rub: 145000,
    lat: 5.1119,
    lng: 73.0778,
    beach_surface: 'coral',
    vibe_tags: ['quiet', 'adults_only', 'nature', 'gastronomy'],
    food_score: 9.7,
    beach_score: 9.6,
    sea_distance_m: 20,
    history_distance_km: 120.0,
    kids_score: 8.5,
    quiet_score: 9.9,
    overall_score: 9.8,
    agent_summary: {
      pitch: 'Философия "No news, no shoes" — эталонная босоногая роскошь в биосферном заповеднике ЮНЕСКО.',
      food_note: 'Шоколадная и сырная комнаты, ресторан на деревьях, свежайшие органические продукты.',
      beach_note: 'Белоснежный коралловый песок, живой домашний риф в 20 метрах от вилл.',
      surroundings_note: 'Частный остров, передвижение на велосипедах; трансфер гидросамолетом 35 мин от Мале.',
      honest_cons: 'Очень высокая стоимость; влажность в джунглях внутри острова.',
    },
  },
  {
    slug: 'hoshinoya-kyoto',
    name: 'HOSHINOYA Kyoto',
    country: 'Япония',
    country_code: 'JP',
    region: 'Asia',
    city: 'Киото (Арасияма)',
    stars: 5,
    price_tier: 'luxury',
    base_price_night_rub: 78000,
    lat: 35.0125,
    lng: 135.6704,
    beach_surface: 'none',
    vibe_tags: ['quiet', 'gastronomy', 'sightseeing'],
    food_score: 9.6,
    beach_score: 1.0,
    sea_distance_m: 45000,
    history_distance_km: 1.2,
    kids_score: 4.0,
    quiet_score: 9.9,
    overall_score: 9.5,
    agent_summary: {
      pitch: 'Камерный рёкан XVII века, куда гостей доставляют на деревянной лодке по реке Ои.',
      food_note: 'Высокая кухня кайсэки из сезонных продуктов Киото.',
      beach_note: 'Горный речной курорт, пляжа нет.',
      surroundings_note: 'В 1.2 км от бамбуковой рощи и храма Тэнрю-дзи, но в полной тишине.',
      honest_cons: 'Не подходит для маленьких детей; бронировать нужно за 4–6 месяцев.',
    },
  },
  {
    slug: 'la-mamounia-marrakech',
    name: 'La Mamounia',
    country: 'Марокко',
    country_code: 'MA',
    region: 'Africa',
    city: 'Марракеш',
    stars: 5,
    price_tier: 'luxury',
    base_price_night_rub: 65000,
    lat: 31.6214,
    lng: -7.9975,
    beach_surface: 'none',
    vibe_tags: ['sightseeing', 'gastronomy', 'quiet'],
    food_score: 9.4,
    beach_score: 1.0,
    sea_distance_m: 170000,
    history_distance_km: 0.8,
    kids_score: 7.2,
    quiet_score: 8.8,
    overall_score: 9.3,
    agent_summary: {
      pitch: 'Дворец с вековыми садами цитрусовых и оливковых деревьев у стен старой Медины.',
      food_note: 'Легендарный марокканский ресторан и кондитерская Пьера Эрме.',
      beach_note: 'Городской дворец-оазис, пляжа нет.',
      surroundings_note: '800 м до площади Джемаа-эль-Фна и мечети Кутубия.',
      honest_cons: 'Строгий дресс-код вечером в ресторанах; в садах павлины могут шуметь утром.',
    },
  },
];

function hashReview(text: string, author: string, date: string): string {
  const normalized = `${text.trim().toLowerCase()}|${author.trim().toLowerCase()}|${date}`;
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function ensureSeeded(): void {
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM countries').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const insertCountry = db.prepare(`
    INSERT INTO countries (
      code, name, region, capital, best_season, visa_info,
      avg_flight_hours, avg_price_per_week_rub, vibe_tags, description, monthly_prices
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const c of COUNTRIES_SEED) {
    insertCountry.run(
      c.code,
      c.name,
      c.region,
      c.capital,
      c.best_season,
      c.visa_info,
      c.avg_flight_hours,
      c.avg_price_per_week_rub,
      JSON.stringify(c.vibe_tags),
      c.description,
      JSON.stringify(c.monthly_prices)
    );
  }

  const insertHotel = db.prepare(`
    INSERT INTO hotels (
      slug, name, country, country_code, region, city, stars, price_tier,
      base_price_night_rub, lat, lng, beach_surface, vibe_tags,
      food_score, beach_score, sea_distance_m, history_distance_km,
      kids_score, quiet_score, overall_score, agent_summary, needs_rescore, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);

  const insertSync = db.prepare(`
    INSERT INTO hotel_source_sync (
      hotel_id, source, hotel_external_id, last_synced_at, last_review_date, priority_tier
    ) VALUES (?, ?, ?, ?, ?, 1)
  `);

  const insertReview = db.prepare(`
    INSERT OR IGNORE INTO hotel_reviews (
      hotel_id, source, hotel_external_id, external_review_id, content_hash,
      author, rating, food_rating, beach_rating, quiet_rating, kids_rating,
      review_date, text, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const now = new Date().toISOString();
  const sources: ReviewSource[] = ['tophotels', 'google', 'tripadvisor'];

  for (const h of HOTELS_SEED) {
    const res = insertHotel.run(
      h.slug,
      h.name,
      h.country,
      h.country_code,
      h.region,
      h.city,
      h.stars,
      h.price_tier,
      h.base_price_night_rub,
      h.lat,
      h.lng,
      h.beach_surface,
      JSON.stringify(h.vibe_tags),
      h.food_score,
      h.beach_score,
      h.sea_distance_m,
      h.history_distance_km,
      h.kids_score,
      h.quiet_score,
      h.overall_score,
      JSON.stringify(h.agent_summary),
      now
    );
    const hotelId = Number(res.lastInsertRowid);

    for (const src of sources) {
      const extId = `${src}_${h.slug}`;
      insertSync.run(hotelId, src, extId, now, '2026-10-15');

      const sampleText = `Отличный опыт проживания в ${h.name}. ${h.agent_summary.food_note}`;
      const author = src === 'tophotels' ? 'Елена К.' : src === 'google' ? 'Marcus V.' : 'Claire D.';
      const date = '2026-10-15';
      insertReview.run(
        hotelId,
        src,
        extId,
        `${extId}_rev_1`,
        hashReview(sampleText, author, date),
        author,
        h.overall_score,
        h.food_score,
        h.beach_score,
        h.quiet_score,
        h.kids_score,
        date,
        sampleText,
        now
      );
    }
  }
}

