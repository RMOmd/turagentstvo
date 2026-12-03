import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import { getDb } from '@/lib/db';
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

  ensureSeeded();
  const body = (await req.json()) as {
    country_code: string;
    hotels: ImportHotelItem[];
  };

  const code = body.country_code?.toUpperCase();
  const target = DISCOVER_COUNTRIES[code];
  if (!target) {
    return NextResponse.json({ error: `Unsupported country_code: ${code}` }, { status: 400 });
  }

  const db = getDb();
  const insertHotel = db.prepare(`
    INSERT OR IGNORE INTO hotels (
      slug, name, country, country_code, region, city, stars, price_tier,
      base_price_night_rub, lat, lng, beach_surface, vibe_tags,
      food_score, beach_score, sea_distance_m, history_distance_km,
      kids_score, quiet_score, overall_score, agent_summary, needs_rescore, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);

  const now = new Date().toISOString();
  let inserted = 0;

  for (const h of body.hotels ?? []) {
    if (!h.name || h.lat === undefined || h.lon === undefined) continue;
    const stars = h.stars && h.stars >= 1 && h.stars <= 5 ? h.stars : 4;
    const city = h.city || target.capital;
    const slug = `${code.toLowerCase()}-${slugify(h.name)}-${h.id}`;
    const priceTier = stars >= 5 ? 'luxury' : stars === 4 ? 'premium' : 'mid';
    const basePrice = stars >= 5 ? 38000 : stars === 4 ? 21000 : 12000;

    const summary = {
      pitch: `${h.name} (${stars}*) — отель в ${city}, ${target.name} (OpenStreetMap).`,
      food_note: 'Ожидает синхронизации отзывов по питанию.',
      beach_note: 'Ожидает уточнения типа пляжа и захода в воду.',
      surroundings_note: `Координаты: ${h.lat.toFixed(4)}, ${h.lon.toFixed(4)}.`,
      honest_cons: 'Карточка импортирована из OSM; детали уточняются при синхронизации отзывов.',
    };

    const r = insertHotel.run(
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
      'sand',
      JSON.stringify(['beach']),
      8.0,
      8.0,
      250,
      5.0,
      7.5,
      8.0,
      8.0,
      JSON.stringify(summary),
      now
    );
    if (r.changes > 0) inserted++;
  }

  return NextResponse.json({ country: target.name, received: body.hotels?.length ?? 0, inserted });
}
