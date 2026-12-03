import { getAllCountries, getAvailableCities } from '@/lib/hotels-repo';
import { searchCityEvents } from '@/lib/events-repo';
import type { CountryInfo, WorldRegion } from '@/types/travel';

export interface LandmarkPoi {
  id: string;
  stems: string[];
  country: string;
  city?: string;
  label: string;
  lat: number;
  lng: number;
}

export const LANDMARKS: LandmarkPoi[] = [
  { id: 'rome-colosseum', stems: ['колизей', 'колизе', 'colosseum', 'colosse'], country: 'Италия', city: 'Rome', label: 'Колизею (Рим)', lat: 41.8902, lng: 12.4922 },
  {
    id: 'el-jem',
    stems: ['эль-джем', 'el jem', 'амфитеатр эль-джем'],
    country: 'Тунис',
    label: 'Амфитеатру в Эль-Джеме (Тунис)',
    lat: 35.2964,
    lng: 10.7069,
  },
  { id: 'carthage', stems: ['карфаген', 'сиди-бу-саид', 'сиди бу саид', 'carthage'], country: 'Тунис', label: 'Карфагену и Сиди-Бу-Саиду', lat: 36.8529, lng: 10.3233 },
  { id: 'giza-pyramids', stems: ['пирамид', 'гиз', 'сфинкс', 'pyramids', 'giza'], country: 'Египет', label: 'Пирамидам Гизы', lat: 29.9792, lng: 31.1342 },
  { id: 'luxor', stems: ['луксор', 'карнак', 'luxor', 'karnak'], country: 'Египет', label: 'Луксорскому храму', lat: 25.6995, lng: 32.6391 },
  { id: 'side-antique', stems: ['античный сиде', 'старый сиде', 'antique side'], country: 'Турция', city: 'Side', label: 'античному Сиде', lat: 36.7667, lng: 31.3889 },
  { id: 'pamukkale', stems: ['памуккале', 'pamukkale'], country: 'Турция', label: 'Памуккале', lat: 37.9204, lng: 29.1211 },
  { id: 'acropolis', stems: ['акрополь', 'акропол', 'парфенон', 'acropolis', 'parthenon'], country: 'Греция', city: 'Athens', label: 'Акрополю (Афины)', lat: 37.9715, lng: 23.7257 },
  { id: 'knossos', stems: ['кносск', 'knossos'], country: 'Греция', city: 'Крит', label: 'Кносскому дворцу (Крит)', lat: 35.2979, lng: 25.1632 },
  { id: 'burj-khalifa', stems: ['бурдж', 'burj', 'khalifa', 'халифа'], country: 'ОАЭ', city: 'Dubai', label: 'Бурдж-Халифа (Дубай)', lat: 25.1972, lng: 55.2744 },
  { id: 'sagrada-familia', stems: ['саграда', 'sagrada'], country: 'Испания', city: 'Barcelona', label: 'Саграда Фамилия (Барселона)', lat: 41.4036, lng: 2.1744 },
  { id: 'eiffel-tower', stems: ['эйфел', 'eiffel', 'лувр', 'louvre'], country: 'Франция', city: 'Paris', label: 'Эйфелевой башне (Париж)', lat: 48.8584, lng: 2.2945 },
  { id: 'vatican', stems: ['ватикан', 'пантеон', 'vatican', 'pantheon'], country: 'Италия', city: 'Rome', label: 'Ватикану (Рим)', lat: 41.9029, lng: 12.4534 },
  { id: 'petra', stems: ['петра', 'petra'], country: 'Иордания', label: 'Петре (Иордания)', lat: 30.3285, lng: 35.4444 },
  { id: 'stone-town', stems: ['стоун-таун', 'стоун таун', 'stone town'], country: 'Танзания', label: 'Стоун-Тауну (Занзибар)', lat: -6.1622, lng: 39.1875 },
];

const COUNTRY_SYNONYMS: Record<string, string[]> = {
  Турция: ['turkey', 'turkiye', 'turcia', 'турция', 'турцию', 'турции', 'турцией', 'tr'],
  Египет: ['egypt', 'egipt', 'египет', 'египта', 'египте', 'египту', 'eg'],
  Греция: ['greece', 'grecia', 'греция', 'грецию', 'греции', 'gr'],
  Испания: ['spain', 'spania', 'espana', 'испания', 'испанию', 'испании', 'es'],
  Италия: ['italy', 'italia', 'италия', 'италию', 'италии', 'it'],
  Кипр: ['cyprus', 'cipru', 'кипр', 'кипре', 'кипра', 'cy'],
  Тунис: ['tunisia', 'tunis', 'тунис', 'тунисе', 'туниса', 'tn'],
  Болгария: ['bulgaria', 'болгария', 'болгарию', 'болгарии', 'bg'],
  Черногория: ['montenegro', 'muntenegru', 'черногория', 'черногорию', 'черногории', 'me'],
  Хорватия: ['croatia', 'croatia', 'хорватия', 'хорватию', 'хорватии', 'hr'],
  Франция: ['france', 'franta', 'франция', 'францию', 'франции', 'fr'],
  Грузия: ['georgia', 'грузия', 'грузию', 'грузии', 'ge'],
  Словения: ['slovenia', 'словения', 'словению', 'словении', 'si'],
  ОАЭ: ['uae', 'emirates', 'dubai', 'abu dhabi', 'оаэ', 'эмираты', 'дубай', 'ae'],
  Таиланд: ['thailand', 'tailanda', 'таиланд', 'таиланде', 'пхукет', 'th'],
  Мальдивы: ['maldives', 'maldive', 'мальдивы', 'мальдивах', 'mv'],
  Вьетнам: ['vietnam', 'вьетнам', 'вьетнаме', 'vn'],
  Индонезия: ['indonesia', 'bali', 'индонезия', 'бали', 'id'],
  'Шри-Ланка': ['sri lanka', 'шри-ланка', 'шри ланка', 'lk'],
  Танзания: ['tanzania', 'zanzibar', 'танзания', 'занзибар', 'tz'],
  Доминикана: ['dominican', 'доминикана', 'доминикане', 'do'],
  Индия: ['india', 'goa', 'индия', 'гоа', 'in'],
  Иордания: ['jordan', 'иордания', 'иордании', 'jo'],
  Мексика: ['mexico', 'мексика', 'мексике', 'mx'],
  Сингапур: ['singapore', 'сингапур', 'сингапуре', 'sg'],
};

const MEDITERRANEAN_COUNTRIES = [
  'Турция',
  'Греция',
  'Испания',
  'Италия',
  'Кипр',
  'Тунис',
  'Франция',
  'Хорватия',
  'Черногория',
  'Египет',
];

const REGION_SYNONYMS: Array<[RegExp, WorldRegion]> = [
  [/европ|europe|europ/i, 'Europe'],
  [/ази|asia/i, 'Asia'],
  [/ближн.*восток|middle east|orientul mijlociu/i, 'Middle East'],
  [/африк|africa/i, 'Africa'],
  [/америк|americas|america/i, 'Americas'],
  [/океан|oceania/i, 'Oceania'],
];

export async function resolveCountryNames(inputs: string[]): Promise<{
  resolved: string[];
  unmatched: string[];
  allCountries: CountryInfo[];
}> {
  const allCountries = await getAllCountries();
  const byLower = new Map<string, string>();
  for (const c of allCountries) {
    byLower.set(c.name.toLowerCase(), c.name);
    byLower.set(c.code.toLowerCase(), c.name);
  }

  const resolvedSet = new Set<string>();
  const unmatched: string[] = [];

  for (const raw of inputs) {
    const q = raw.trim().toLowerCase();
    if (!q) continue;

    if (q.includes('средиземн') || q.includes('mediterran')) {
      for (const mc of MEDITERRANEAN_COUNTRIES) {
        if (byLower.has(mc.toLowerCase())) resolvedSet.add(mc);
      }
      continue;
    }

    const direct = byLower.get(q);
    if (direct) {
      resolvedSet.add(direct);
      continue;
    }

    let matched = false;
    for (const [canonical, aliases] of Object.entries(COUNTRY_SYNONYMS)) {
      if (!byLower.has(canonical.toLowerCase())) continue;
      if (aliases.some((a) => a === q || q.includes(a) || a.includes(q))) {
        resolvedSet.add(canonical);
        matched = true;
        break;
      }
    }

    if (!matched) {
      unmatched.push(raw.trim());
    }
  }

  return {
    resolved: Array.from(resolvedSet),
    unmatched,
    allCountries,
  };
}

export function resolveRegion(input?: string): WorldRegion | undefined {
  if (!input?.trim()) return undefined;
  const q = input.trim();
  for (const [re, region] of REGION_SYNONYMS) {
    if (re.test(q)) return region;
  }
  return undefined;
}

const CITY_CANONICAL_ALIASES: Record<string, { city: string; country?: string }> = {
  барселона: { city: 'Barcelona', country: 'Испания' },
  barcelona: { city: 'Barcelona', country: 'Испания' },
  мадрид: { city: 'Madrid', country: 'Испания' },
  madrid: { city: 'Madrid', country: 'Испания' },
  бенидорм: { city: 'Benidorm', country: 'Испания' },
  милан: { city: 'Milano', country: 'Италия' },
  milano: { city: 'Milano', country: 'Италия' },
  milan: { city: 'Milano', country: 'Италия' },
  рим: { city: 'Rome', country: 'Италия' },
  rome: { city: 'Rome', country: 'Италия' },
  roma: { city: 'Rome', country: 'Италия' },
  венеция: { city: 'Venice', country: 'Италия' },
  venice: { city: 'Venice', country: 'Италия' },
  римини: { city: 'Rimini', country: 'Италия' },
  rimini: { city: 'Rimini', country: 'Италия' },
  париж: { city: 'Paris', country: 'Франция' },
  paris: { city: 'Paris', country: 'Франция' },
  афины: { city: 'Athens', country: 'Греция' },
  athens: { city: 'Athens', country: 'Греция' },
  крит: { city: 'Крит', country: 'Греция' },
  crete: { city: 'Крит', country: 'Греция' },
  родос: { city: 'Родос', country: 'Греция' },
  rhodes: { city: 'Родос', country: 'Греция' },
  анталия: { city: 'Анталья', country: 'Турция' },
  анталья: { city: 'Анталья', country: 'Турция' },
  antalya: { city: 'Анталья', country: 'Турция' },
  аланья: { city: 'Alanya', country: 'Турция' },
  алания: { city: 'Alanya', country: 'Турция' },
  alanya: { city: 'Alanya', country: 'Турция' },
  сиде: { city: 'Side', country: 'Турция' },
  side: { city: 'Side', country: 'Турция' },
  белек: { city: 'Belek', country: 'Турция' },
  belek: { city: 'Belek', country: 'Турция' },
  кемер: { city: 'Kemer', country: 'Турция' },
  kemer: { city: 'Kemer', country: 'Турция' },
  мармарис: { city: 'Marmaris', country: 'Турция' },
  marmaris: { city: 'Marmaris', country: 'Турция' },
  бодрум: { city: 'Bodrum', country: 'Турция' },
  bodrum: { city: 'Bodrum', country: 'Турция' },
  шарм: { city: 'Шарм-эш-Шейх', country: 'Египет' },
  'шарм-эш-шейх': { city: 'Шарм-эш-Шейх', country: 'Египет' },
  'sharm el sheikh': { city: 'Шарм-эш-Шейх', country: 'Египет' },
  хургада: { city: 'Хургада', country: 'Египет' },
  hurghada: { city: 'Хургада', country: 'Египет' },
  дубай: { city: 'Dubai', country: 'ОАЭ' },
  dubai: { city: 'Dubai', country: 'ОАЭ' },
  будва: { city: 'Budva', country: 'Черногория' },
  budva: { city: 'Budva', country: 'Черногория' },
  лимасол: { city: 'Лимасол', country: 'Кипр' },
  limassol: { city: 'Лимасол', country: 'Кипр' },
  пафос: { city: 'Пафос', country: 'Кипр' },
  paphos: { city: 'Пафос', country: 'Кипр' },
  пхукет: { city: 'Пхукет', country: 'Таиланд' },
  phuket: { city: 'Пхукет', country: 'Таиланд' },
  самуи: { city: 'Самуи', country: 'Таиланд' },
  хаммамет: { city: 'Hammamet', country: 'Тунис' },
  джерба: { city: 'Djerba', country: 'Тунис' },
  сусс: { city: 'Sousse', country: 'Тунис' },
};

export async function resolveCities(
  inputs: string[],
  activeCountries?: string[]
): Promise<{
  cities: string[];
  inferredCountries: string[];
  unmatched: string[];
}> {
  const dbCities = await getAvailableCities(activeCountries?.length ? activeCountries : undefined);
  const resolvedCities = new Set<string>();
  const inferredCountries = new Set<string>();
  const unmatched: string[] = [];

  for (const raw of inputs) {
    const clean = raw.trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();

    const alias = CITY_CANONICAL_ALIASES[lower];
    if (alias) {
      resolvedCities.add(alias.city);
      if (alias.country) inferredCountries.add(alias.country);
      continue;
    }

    const dbMatch = dbCities.find(
      (c) => c.city.toLowerCase() === lower || c.city.toLowerCase().includes(lower)
    );
    if (dbMatch) {
      resolvedCities.add(dbMatch.city);
      inferredCountries.add(dbMatch.country);
    } else {
      // Allow partial stem fallback from CITY_CANONICAL_ALIASES prefixes (e.g. "Барселону")
      const stemMatch = Object.entries(CITY_CANONICAL_ALIASES).find(
        ([k]) => (k.length >= 4 && lower.startsWith(k.slice(0, -1))) || lower === k
      );
      if (stemMatch) {
        resolvedCities.add(stemMatch[1].city);
        if (stemMatch[1].country) inferredCountries.add(stemMatch[1].country);
      } else {
        unmatched.push(clean);
      }
    }
  }

  return {
    cities: Array.from(resolvedCities),
    inferredCountries: Array.from(inferredCountries),
    unmatched,
  };
}

export async function resolveLandmarkOrPlace(
  query: string,
  countryHint?: string
): Promise<{
  found: boolean;
  ambiguous?: boolean;
  candidates?: LandmarkPoi[];
  poi?: { label: string; country: string; city?: string; lat: number; lng: number; source: 'landmark' | 'city_event' };
}> {
  const lower = query.trim().toLowerCase();
  if (!lower) return { found: false };

  // Special disambiguation rule: Colosseum in Rome vs El Jem in Tunisia
  if (lower.includes('эль-джем') || lower.includes('el jem') || countryHint === 'Тунис') {
    const tunisiaMatch = LANDMARKS.find(
      (p) => p.country === 'Тунис' && p.stems.some((s) => lower.includes(s))
    );
    if (tunisiaMatch) {
      return { found: true, poi: { ...tunisiaMatch, source: 'landmark' } };
    }
  }

  if (lower.includes('колизе') || lower.includes('colosse')) {
    const rome = LANDMARKS.find((p) => p.id === 'rome-colosseum')!;
    if (countryHint === 'Тунис') {
      const elJem = LANDMARKS.find((p) => p.id === 'el-jem')!;
      return { found: true, poi: { ...elJem, source: 'landmark' } };
    }
    return { found: true, poi: { ...rome, source: 'landmark' } };
  }

  const matches = LANDMARKS.filter((poi) =>
    poi.stems.some((s) => lower.includes(s) || s.includes(lower))
  );

  if (matches.length === 1) {
    return { found: true, poi: { ...matches[0], source: 'landmark' } };
  }
  if (matches.length > 1) {
    if (countryHint) {
      const narrowed = matches.find((m) => m.country === countryHint);
      if (narrowed) return { found: true, poi: { ...narrowed, source: 'landmark' } };
    }
    return { found: false, ambiguous: true, candidates: matches };
  }

  // Fallback to city_events venue coordinates in DB
  const events = await searchCityEvents({ country: countryHint, limit: 250 });
  const evMatch = events.find(
    (e) =>
      e.title.toLowerCase().includes(lower) ||
      e.venue_name.toLowerCase().includes(lower) ||
      e.city.toLowerCase().includes(lower)
  );
  if (evMatch && Number.isFinite(evMatch.lat) && Number.isFinite(evMatch.lng)) {
    return {
      found: true,
      poi: {
        label: `${evMatch.venue_name} (${evMatch.city})`,
        country: evMatch.country,
        city: evMatch.city,
        lat: evMatch.lat,
        lng: evMatch.lng,
        source: 'city_event',
      },
    };
  }

  return { found: false };
}
