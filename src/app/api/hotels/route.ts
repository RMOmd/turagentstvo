import { NextRequest, NextResponse } from 'next/server';
import { searchHotels } from '@/lib/hotels-repo';
import { BeachSurface, HotelSearchParams, PriceTier } from '@/types/travel';

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;

  const params: HotelSearchParams = {
    q: sp.get('q') || undefined,
    country: sp.get('country') || undefined,
    city: sp.get('city') || undefined,
    region: sp.get('region') || undefined,
    vibe: sp.get('vibe') || undefined,
    beach_surface: (sp.get('beach_surface') as BeachSurface) || undefined,
    price_tier: (sp.get('price_tier') as PriceTier) || undefined,
    max_sea_distance_m: sp.get('max_sea_distance_m') ? Number(sp.get('max_sea_distance_m')) : undefined,
    max_history_distance_km: sp.get('max_history_distance_km') ? Number(sp.get('max_history_distance_km')) : undefined,
    min_food_score: sp.get('min_food_score') ? Number(sp.get('min_food_score')) : undefined,
    min_quiet_score: sp.get('min_quiet_score') ? Number(sp.get('min_quiet_score')) : undefined,
    min_score: sp.get('min_score') ? Number(sp.get('min_score')) : undefined,
    min_stars: sp.get('min_stars') ? Number(sp.get('min_stars')) : undefined,
    no_visa: sp.get('no_visa') === 'true',
    near_events: sp.get('near_events') === 'true',
    has_heated_pool: sp.get('has_heated_pool') === 'true',
    date_from: sp.get('date_from') || undefined,
    date_to: sp.get('date_to') || undefined,
    only_verified: sp.get('only_verified') === 'true',
    only_unrated: sp.get('only_unrated') === 'true',
    sort_by: (sp.get('sort_by') as HotelSearchParams['sort_by']) || 'overall_score',
    sort_dir: (sp.get('sort_dir') as 'asc' | 'desc') || undefined,
    limit: sp.get('limit') ? Number(sp.get('limit')) : 5000,
  };

  const hotels = await searchHotels(params);
  return NextResponse.json(
    { hotels, count: hotels.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
