import { NextRequest, NextResponse } from 'next/server';
import { searchCityEvents } from '@/lib/events-repo';
import { EventCategory } from '@/types/travel';

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const events = await searchCityEvents({
    country: sp.get('country') || undefined,
    city: sp.get('city') || undefined,
    date_from: sp.get('date_from') || undefined,
    date_to: sp.get('date_to') || undefined,
    category: (sp.get('category') as EventCategory) || undefined,
    limit: sp.get('limit') ? Number(sp.get('limit')) : 100,
  });

  return NextResponse.json(
    { events, count: events.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
