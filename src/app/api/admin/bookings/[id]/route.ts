import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import { getAppDb } from '@/lib/db';

const ALLOWED_STATUSES = new Set(['new', 'in_progress', 'done', 'cancelled']);

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const bookingId = Number(id);
  if (!Number.isInteger(bookingId) || bookingId <= 0) {
    return NextResponse.json({ error: 'Invalid booking id' }, { status: 400 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    status?: string;
    manager_note?: string | null;
  };

  const db = await getAppDb();
  const existing = await db.get<{ id: number; status: string; manager_note: string | null }>(
    'SELECT id, status, manager_note FROM bookings WHERE id = ?',
    [bookingId]
  );
  if (!existing) {
    return NextResponse.json({ error: 'Заявка не найдена' }, { status: 404 });
  }

  const nextStatus =
    body.status !== undefined
      ? ALLOWED_STATUSES.has(body.status)
        ? body.status
        : null
      : existing.status;

  if (!nextStatus) {
    return NextResponse.json({ error: 'Некорректный статус заявки' }, { status: 400 });
  }

  const nextNote =
    body.manager_note !== undefined
      ? body.manager_note === null
        ? null
        : String(body.manager_note).trim().slice(0, 1000)
      : existing.manager_note;

  await db.run('UPDATE bookings SET status = ?, manager_note = ? WHERE id = ?', [
    nextStatus,
    nextNote,
    bookingId,
  ]);

  const updated = await db.get<Record<string, unknown>>(
    `SELECT id, hotel_id, hotel_name, departure_city, date_from, date_to,
            guests, children, nights, total_display, client_total_display,
            client_name, client_contact, status, manager_note, consent_at, created_at
     FROM bookings WHERE id = ?`,
    [bookingId]
  );

  return NextResponse.json({ booking: updated }, { headers: { 'Cache-Control': 'no-store' } });
}
