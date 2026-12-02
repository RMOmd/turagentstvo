import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { ensureSeeded } from '@/lib/seed';
import type { HotelReview } from '@/types/travel';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  ensureSeeded();
  const { id } = await context.params;
  const hotelId = Number(id);
  if (!Number.isFinite(hotelId)) {
    return NextResponse.json({ error: 'Invalid hotel id' }, { status: 400 });
  }

  const db = getDb();
  const reviews = db
    .prepare(
      `SELECT * FROM hotel_reviews
       WHERE hotel_id = ?
       GROUP BY text
       ORDER BY review_date DESC, id DESC
       LIMIT 30`
    )
    .all(hotelId) as unknown as HotelReview[];

  return NextResponse.json({ reviews });
}

