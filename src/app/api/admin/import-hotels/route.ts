import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import { getAppDb } from '@/lib/db';
import { ensureSeeded } from '@/lib/seed';
import { DISCOVER_COUNTRIES } from '@/lib/sync/discover-hotels';

interface ImportHotelItem {
  id: number;
  name: string;
  lat: number;
  lon: number;
  city?: string;
  stars?: number;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi({ requireSuperadmin: true });
  if (auth.error) return auth.error;

  await ensureSeeded();
  const body = (await req.json()) as {
    country_code: string;
    hotels: ImportHotelItem[];
  };

  const code = body.country_code?.toUpperCase();
  const target = DISCOVER_COUNTRIES[code];
  if (!target) {
    return NextResponse.json({ error: `Unsupported country_code: ${code}` }, { status: 400 });
  }

  const db = await getAppDb();
  const insertHotelSql = `
    INSERT INTO hotels (
      slug, name, country, country_code, region, city, stars, price_tier,
      base_price_night_rub, lat, lng, beach_surface, vibe_tags,
      food_score, beach_score, sea_distance_m, history_distance_km,
      kids_score, quiet_score, overall_score, agent_summary, needs_rescore,
      status, data_quality, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'draft', 'needs_verification', ?)
    ON CONFLICT DO NOTHING
  `;

  const now = new Date().toISOString();
  let inserted = 0;

  for (const h of body.hotels ?? []) {
    if (!h.name || h.lat === undefined || h.lon === undefined) continue;
    const stars = h.stars && h.stars >= 1 && h.stars <= 5 ? h.stars : 0;
    const city = h.city || target.capital;
    const slug = `${code.toLowerCase()}-${slugify(h.name)}-${h.id}`;
    const priceTier = stars >= 5 ? 'luxury' : stars === 4 ? 'premium' : 'mid';
    // Базовая ориентировочная ставка остаётся 0 до проверки тарифа; статус draft скрывает отель от посетителей
    const basePrice = 0;

    const summary = {
      pitch: `${h.name} — черновик отеля (${city}, ${target.name}, OpenStreetMap). Требует проверки перед публикацией.`,
      food_note: 'Нет данных (ожидает проверки менеджером и синхронизации отзывов).',
      beach_note: 'Нет данных (ожидает проверки пляжа и расстояния до моря).',
      surroundings_note: `Координаты: ${h.lat.toFixed(4)}, ${h.lon.toFixed(4)}.`,
      honest_cons: 'Черновик из OSM: оценки, пляж и цены не заполнены.',
    };

    const r = await db.run(insertHotelSql, [
      slug,
      h.name,
      target.name,
      target.code,
      target.region,
      city,
      stars,
      priceTier,
      basePrice,
      h.lat,
      h.lon,
      'none',
      JSON.stringify([]),
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      JSON.stringify(summary),
      now,
    ]);
    if (r.changes > 0) inserted++;
  }

  return NextResponse.json({
    country: target.name,
    received: body.hotels?.length ?? 0,
    inserted,
    status: 'draft',
  });
}
