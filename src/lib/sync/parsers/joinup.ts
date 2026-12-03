import { getAppDb } from '@/lib/db';

interface JoinUpResolvedHotel {
  id: number;
  name?: string;
  category?: { name?: string };
  descriptions?: { description?: string; short_description?: string } | Array<{ text?: string; description?: string }>;
  advantages?: Array<{ name?: string; title?: string; description?: string }>;
  apartments?: Array<{ name?: string; description?: string }>;
  meal_concept?: Array<{ name?: string; description?: string }>;
  meal_services?: Array<{ name?: string; value?: string; description?: string }>;
  services?: Array<{ name?: string; group?: string; items?: Array<{ name?: string; value?: string }> }>;
  additional_info?: Array<{ name?: string; value?: string }>;
  special_info?: Array<{ name?: string; value?: string; text?: string }>;
  media?: Array<{ url?: string; type?: string }>;
  location?: {
    city?: string;
    country?: string;
    full_address?: string;
    latitude?: string | number;
    longitude?: string | number;
  };
}

const COUNTRY_RU_MAP: Record<string, { name: string; code: string; region: string }> = {
  Egypt: { name: 'Египет', code: 'EG', region: 'Africa' },
  Turkey: { name: 'Турция', code: 'TR', region: 'Europe' },
  'Türkiye': { name: 'Турция', code: 'TR', region: 'Europe' },
  Greece: { name: 'Греция', code: 'GR', region: 'Europe' },
  Cyprus: { name: 'Кипр', code: 'CY', region: 'Europe' },
  Tunisia: { name: 'Тунис', code: 'TN', region: 'Africa' },
  UAE: { name: 'ОАЭ', code: 'AE', region: 'Middle East' },
  'United Arab Emirates': { name: 'ОАЭ', code: 'AE', region: 'Middle East' },
  Tanzania: { name: 'Танзания', code: 'TZ', region: 'Africa' },
  Thailand: { name: 'Таиланд', code: 'TH', region: 'Asia' },
  Maldives: { name: 'Мальдивы', code: 'MV', region: 'Asia' },
  Italy: { name: 'Италия', code: 'IT', region: 'Europe' },
  Spain: { name: 'Испания', code: 'ES', region: 'Europe' },
  Bulgaria: { name: 'Болгария', code: 'BG', region: 'Europe' },
  Montenegro: { name: 'Черногория', code: 'ME', region: 'Europe' },
  France: { name: 'Франция', code: 'FR', region: 'Europe' },
  Japan: { name: 'Япония', code: 'JP', region: 'Asia' },
  Mexico: { name: 'Мексика', code: 'MX', region: 'America' },
  Morocco: { name: 'Марокко', code: 'MA', region: 'Africa' },
  Georgia: { name: 'Грузия', code: 'GE', region: 'Europe' },
  'Sri Lanka': { name: 'Шри-Ланка', code: 'LK', region: 'Asia' },
  Indonesia: { name: 'Индонезия', code: 'ID', region: 'Asia' },
  Vietnam: { name: 'Вьетнам', code: 'VN', region: 'Asia' },
  Albania: { name: 'Албания', code: 'AL', region: 'Europe' },
  Croatia: { name: 'Хорватия', code: 'HR', region: 'Europe' },
  Jordan: { name: 'Иордания', code: 'JO', region: 'Middle East' },
  'Dominican Republic': { name: 'Доминикана', code: 'DO', region: 'America' },
  Dominicana: { name: 'Доминикана', code: 'DO', region: 'America' },
  Cuba: { name: 'Куба', code: 'CU', region: 'America' },
  Portugal: { name: 'Португалия', code: 'PT', region: 'Europe' },
  Seychelles: { name: 'Сейшелы', code: 'SC', region: 'Africa' },
  Mauritius: { name: 'Маврикий', code: 'MU', region: 'Africa' },
  Slovenia: { name: 'Словения', code: 'SI', region: 'Europe' },
  India: { name: 'Индия', code: 'IN', region: 'Asia' },
  Singapore: { name: 'Сингапур', code: 'SG', region: 'Asia' },
};

function decodeNuxtArray(arr: unknown[]): JoinUpResolvedHotel | null {
  const resolve = (val: unknown, depth = 0): unknown => {
    if (depth > 6) return val;
    if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val < arr.length) {
      return resolve(arr[val], depth + 1);
    }
    if (Array.isArray(val)) return val.map((v) => resolve(v, depth + 1));
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val)) {
        out[k] = resolve(v, depth + 1);
      }
      return out;
    }
    return val;
  };

  const rawHotel = arr.find(
    (x) => x && typeof x === 'object' && 'media' in (x as object) && 'location' in (x as object)
  );
  if (!rawHotel) return null;
  return resolve(rawHotel) as JoinUpResolvedHotel;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&laquo;/gi, '«')
    .replace(/&raquo;/gi, '»')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/gi, "'")
    .replace(/&deg;/gi, '°')
    .replace(/&sup2;/gi, '²')
    .replace(/&hellip;/gi, '...');
}

function formatJoinUpDescription(h: JoinUpResolvedHotel): string {
  const sections: string[] = [];

  // 1. Общее описание
  const descTexts: string[] = [];
  if (Array.isArray(h.descriptions)) {
    for (const d of h.descriptions) {
      const t = (d.text || d.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (t) descTexts.push(t);
    }
  } else if (h.descriptions && typeof h.descriptions === 'object') {
    const t = (h.descriptions.description || h.descriptions.short_description || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (t) descTexts.push(t);
  }
  if (descTexts.length > 0) {
    sections.push(`Об отеле:\n${descTexts.join('\n\n')}`);
  }

  // 2. Преимущества
  if (Array.isArray(h.advantages) && h.advantages.length > 0) {
    const items = h.advantages
      .map((a) => (a.name || a.title || a.description || '').trim())
      .filter(Boolean);
    if (items.length > 0) {
      sections.push(`Преимущества:\n${items.map((i) => `• ${i}`).join('\n')}`);
    }
  }

  // 3. Номера
  if (Array.isArray(h.apartments) && h.apartments.length > 0) {
    const rooms = h.apartments
      .map((r) => {
        const nm = r.name?.trim();
        const ds = r.description?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        return nm ? (ds ? `• ${nm}: ${ds}` : `• ${nm}`) : '';
      })
      .filter(Boolean);
    if (rooms.length > 0) {
      sections.push(`Номера:\n${rooms.join('\n')}`);
    }
  }

  // 4. Питание
  const mealItems: string[] = [];
  if (Array.isArray(h.meal_concept)) {
    for (const m of h.meal_concept) {
      if (m.name) mealItems.push(`• ${m.name}${m.description ? ': ' + m.description.replace(/<[^>]+>/g, ' ').trim() : ''}`);
    }
  }
  if (Array.isArray(h.meal_services)) {
    for (const m of h.meal_services) {
      if (m.name) mealItems.push(`• ${m.name}${m.value ? ': ' + m.value : ''}`);
    }
  }
  if (mealItems.length > 0) {
    sections.push(`Питание и рестораны:\n${mealItems.join('\n')}`);
  }

  // 5. Услуги и инфраструктура
  if (Array.isArray(h.services) && h.services.length > 0) {
    const srv: string[] = [];
    for (const s of h.services) {
      if (Array.isArray(s.items) && s.items.length > 0) {
        for (const it of s.items) {
          if (it.name) srv.push(`• ${it.name}${it.value ? ': ' + it.value : ''}`);
        }
      } else if (s.name) {
        srv.push(`• ${s.name}`);
      }
    }
    if (srv.length > 0) {
      sections.push(`Инфраструктура и услуги:\n${srv.slice(0, 35).join('\n')}`);
    }
  }

  // 6. Дополнительно
  if (Array.isArray(h.additional_info) && h.additional_info.length > 0) {
    const info = h.additional_info
      .map((i) => (i.name && i.value ? `• ${i.name}: ${i.value}` : ''))
      .filter(Boolean);
    if (info.length > 0) {
      sections.push(`Дополнительно:\n${info.join('\n')}`);
    }
  }

  return decodeHtmlEntities(sections.join('\n\n').trim());
}

export async function scrapeAndUpsertJoinUpHotel(joinUpId: string): Promise<{
  action: 'updated' | 'inserted' | 'skipped';
  name: string;
  country: string;
}> {
  const url = `https://joinup.md/ru/hotel/${joinUpId}`;
  const html = await (await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15_000) })).text();

  const nuxtMatch = html.match(/<script type="application\/json"[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!nuxtMatch) throw new Error(`No __NUXT_DATA__ on ${url}`);

  const arr = JSON.parse(nuxtMatch[1]) as unknown[];
  const hotel = decodeNuxtArray(arr);
  if (!hotel || !hotel.name) throw new Error(`Cannot decode hotel ${joinUpId}`);

  const name = decodeHtmlEntities(hotel.name.trim());
  // Правило 5: не импортировать отели с нечитаемыми арабскими названиями без латиницы или кириллицы
  if (!/[a-zA-Zа-яА-ЯёЁ]/.test(name)) {
    return { action: 'skipped', name, country: 'Unknown' };
  }
  const rawCountry = hotel.location?.country || 'Egypt';
  const mappedCountry = COUNTRY_RU_MAP[rawCountry] || { name: rawCountry, code: 'XX', region: 'Africa' };
  const city = decodeHtmlEntities(hotel.location?.city || mappedCountry.name);
  const starsMatch = hotel.category?.name?.match(/(\d)/);
  const stars = starsMatch ? Number(starsMatch[1]) : 5;
  const lat = Number(hotel.location?.latitude || 0) || 27.2;
  const lng = Number(hotel.location?.longitude || 0) || 33.8;

  const ogImg = (html.match(/property="og:image" content="([^"]+)"/i) || [])[1];
  const mediaImg = hotel.media?.find((m) => m.url)?.url;
  const imageUrl = mediaImg || ogImg || null;

  const fullDesc = formatJoinUpDescription(hotel);
  const narrativeLines = fullDesc.split('\n').map((l) => l.trim()).filter((l) => l && !l.endsWith(':') && !l.startsWith('•'));
  const firstBlock = narrativeLines[0] || `${name} (${stars}★) — отель в ${city}, ${mappedCountry.name}.`;
  const sentences = firstBlock.split(/(?<=[.!?])\s+/);
  const pickedSentences: string[] = [];
  let curLen = 0;
  for (const s of sentences) {
    if (!s) continue;
    if (curLen + s.length + 1 <= 320 || pickedSentences.length === 0) {
      pickedSentences.push(s);
      curLen += s.length + 1;
      if (curLen >= 140) break;
    } else {
      break;
    }
  }
  let pitch = pickedSentences.join(' ').trim();
  if (!/[.!?]$/.test(pitch)) {
    if (pitch.length > 280) {
      const lastSp = pitch.slice(0, 280).lastIndexOf(' ');
      pitch = (lastSp > 60 ? pitch.slice(0, lastSp) : pitch.slice(0, 280)).replace(/[,;:\s-]+$/, '') + '.';
    } else {
      pitch += '.';
    }
  }
  pitch = pitch.replace(/\.{2,}$/, '.');

  const db = await getAppDb();
  const now = new Date().toISOString();

  // Entity Resolution: ищем совпадение в базе по названию и стране, чтобы не плодить дубли
  const cleanName = name.toLowerCase().replace(/\s*(hotel|resort|spa|&|beach|club|\d\*)/g, '').trim().slice(0, 18);
  const existing = await db.get<{ id: number; agent_summary: string }>(
    'SELECT id, agent_summary FROM hotels WHERE country = ? AND LOWER(name) LIKE LOWER(?) LIMIT 1',
    [mappedCountry.name, `%${cleanName}%`]
  );

  if (existing) {
    const prevSum = JSON.parse(existing.agent_summary);
    prevSum.pitch = pitch;
    prevSum.surroundings_note = `Расположение: ${city}, ${mappedCountry.name}.`;
    await db.run(
      `UPDATE hotels SET
        image_url = COALESCE(?, image_url),
        full_description = COALESCE(?, full_description),
        full_description_ru = COALESCE(?, full_description_ru),
        pitch_ru = COALESCE(?, pitch_ru),
        lat = ?, lng = ?, agent_summary = ?, updated_at = ?
       WHERE id = ?`,
      [imageUrl, fullDesc || null, fullDesc || null, pitch, lat, lng, JSON.stringify(prevSum), now, existing.id]
    );

    await db.run(
      'INSERT INTO hotel_source_sync (hotel_id, source, hotel_external_id, last_synced_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
      [existing.id, 'joinup', joinUpId, now]
    );

    return { action: 'updated', name, country: mappedCountry.name };
  }

  const slug = `${mappedCountry.code.toLowerCase()}-ju-${joinUpId}`;
  const summary = {
    pitch,
    food_note: `Питание по стандарту ${stars}★.`,
    beach_note: `Курортная зона ${city}.`,
    surroundings_note: `Расположение: ${city}, ${mappedCountry.name}.`,
    honest_cons: 'Уточняйте детали номеров перед бронью.',
  };

  const res = await db.run(
    `INSERT INTO hotels (
      slug, name, country, country_code, region, city, stars, price_tier,
      base_price_night_rub, lat, lng, beach_surface, vibe_tags,
      food_score, beach_score, sea_distance_m, history_distance_km,
      kids_score, quiet_score, overall_score, agent_summary, image_url, full_description, full_description_ru, pitch_ru, needs_rescore, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    ON CONFLICT DO NOTHING`,
    [
      slug,
      name,
      mappedCountry.name,
      mappedCountry.code,
      mappedCountry.region,
      city,
      stars,
      stars >= 5 ? 'luxury' : 'premium',
      stars >= 5 ? 34000 : 21000,
      lat,
      lng,
      'sand',
      JSON.stringify(['beach', 'family']),
      8.8,
      8.8,
      150,
      5.0,
      8.5,
      8.5,
      8.8,
      JSON.stringify(summary),
      imageUrl,
      fullDesc || null,
      fullDesc || null,
      pitch,
      now,
    ]
  );

  if (res.changes > 0) {
    await db.run(
      'INSERT INTO hotel_source_sync (hotel_id, source, hotel_external_id, last_synced_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
      [Number(res.lastInsertRowid), 'joinup', joinUpId, now]
    );
    return { action: 'inserted', name, country: mappedCountry.name };
  }

  return { action: 'skipped', name, country: mappedCountry.name };
}
