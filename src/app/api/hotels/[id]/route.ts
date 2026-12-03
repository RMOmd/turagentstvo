import { NextRequest, NextResponse } from 'next/server';
import { getAppDb } from '@/lib/db';
import { getHotelById } from '@/lib/hotels-repo';
import { ensureSeeded } from '@/lib/seed';
import type { HotelReview } from '@/types/travel';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await ensureSeeded();
  const { id } = await context.params;
  const hotelId = Number(id);
  if (!Number.isInteger(hotelId) || hotelId <= 0) {
    return NextResponse.json({ error: 'Invalid hotel id' }, { status: 400 });
  }

  const hotel = await getHotelById(hotelId);
  if (!hotel) {
    return NextResponse.json({ error: 'Hotel not found' }, { status: 404 });
  }

  const db = await getAppDb();
  const rawReviews = await db.query<Record<string, unknown>>(
    `SELECT * FROM hotel_reviews
     WHERE hotel_id = ?
     ORDER BY review_date DESC, id DESC
     LIMIT 80`,
    [hotelId]
  );

  const seenText = new Set<string>();
  const reviews: HotelReview[] = [];
  for (const r of rawReviews) {
    const txt = String(r.text || '');
    if (seenText.has(txt)) continue;
    seenText.add(txt);
    reviews.push(r as unknown as HotelReview);
    if (reviews.length >= 30) break;
  }

  return NextResponse.json({ reviews });
}
