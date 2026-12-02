import { NextRequest, NextResponse } from 'next/server';
import { CityEventInput, upsertCityEvents } from '@/lib/events-repo';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as
    | { events?: CityEventInput[] }
    | CityEventInput[]
    | null;

  const list = Array.isArray(body) ? body : body?.events;
  if (!Array.isArray(list) || list.length === 0) {
    return NextResponse.json(
      { error: 'Expected non-empty JSON array or { events: [...] }' },
      { status: 400 }
    );
  }

  for (const item of list) {
    if (!item.event_id || !item.country || !item.city || !item.title || !item.start_date || !item.end_date) {
      return NextResponse.json(
        { error: 'Each event requires event_id, country, city, title, start_date, end_date' },
        { status: 400 }
      );
    }
  }

  const upserted = upsertCityEvents(list);
  return NextResponse.json({ ok: true, received: list.length, upserted });
}
