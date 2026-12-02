import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    hotel_id?: number;
    hotel_name?: string;
    departure_city?: string;
    date_from?: string;
    date_to?: string;
    guests?: number;
    nights?: number;
    total_display?: string;
    client_name?: string;
    client_contact?: string;
  };

  if (!body.client_name?.trim() || !body.client_contact?.trim() || !body.hotel_id) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }

  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO bookings (
        hotel_id, hotel_name, departure_city, date_from, date_to,
        guests, nights, total_display, client_name, client_contact, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      body.hotel_id,
      body.hotel_name || '',
      body.departure_city || 'Кишинёв (RMO)',
      body.date_from || '',
      body.date_to || '',
      body.guests || 2,
      body.nights || 7,
      body.total_display || '',
      body.client_name.trim(),
      body.client_contact.trim(),
      new Date().toISOString()
    );

  return NextResponse.json({ ok: true, booking_id: Number(res.lastInsertRowid) });
}

