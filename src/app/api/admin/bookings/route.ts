import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import { getDb } from '@/lib/db';

const ALLOWED_STATUSES = new Set(['new', 'in_progress', 'done', 'cancelled']);

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const db = getDb();
  const sp = req.nextUrl.searchParams;
  const statusFilter = sp.get('status')?.trim() || '';
  const limit = Math.min(Math.max(Number(sp.get('limit') || 30), 1), 100);
  const offset = Math.max(Number(sp.get('offset') || 0), 0);

  const where: string[] = [];
  const params: (string | number)[] = [];

  if (statusFilter && statusFilter !== 'all' && ALLOWED_STATUSES.has(statusFilter)) {
    where.push('status = ?');
    params.push(statusFilter);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = db
    .prepare(`SELECT COUNT(*) as c FROM bookings ${whereSql}`)
    .get(...params) as { c: number };

  const bookings = db
    .prepare(
      `SELECT id, hotel_id, hotel_name, departure_city, date_from, date_to,
              guests, children, nights, total_display, client_total_display,
              client_name, client_contact, status, manager_note, consent_at, created_at
       FROM bookings
       ${whereSql}
       ORDER BY CASE WHEN status = 'new' THEN 0 ELSE 1 END ASC, id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  const countsRow = db
    .prepare(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) as new_count,
         SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) as in_progress_count,
         SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) as done_count,
         SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) as cancelled_count
       FROM bookings`
    )
    .get() as Record<string, number>;

  return NextResponse.json(
    {
      bookings,
      total: Number(totalRow?.c ?? 0),
      counts: {
        all: Number(countsRow?.total ?? 0),
        new: Number(countsRow?.new_count ?? 0),
        in_progress: Number(countsRow?.in_progress_count ?? 0),
        done: Number(countsRow?.done_count ?? 0),
        cancelled: Number(countsRow?.cancelled_count ?? 0),
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
