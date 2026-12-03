import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  ADMIN_SESSION_COOKIE,
  createAdminSession,
  ensureAdminSeeded,
  verifyPassword,
} from '@/lib/admin/auth';
import {
  checkLoginRateLimit,
  clearEmailLoginAttempts,
  recordFailedLoginAttempt,
} from '@/lib/admin/login-rate-limit';
import { getClientIp } from '@/lib/client-ip';
import type { AdminRole } from '@/types/admin';

export async function POST(req: NextRequest) {
  ensureAdminSeeded();
  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
  };

  const email = body.email?.trim().toLowerCase();
  const password = body.password || '';

  if (!email || !password) {
    return NextResponse.json({ error: 'Введите email и пароль' }, { status: 400 });
  }

  const clientIp = getClientIp(req);
  const limitStatus = checkLoginRateLimit(clientIp, email);
  if (limitStatus.blocked) {
    return NextResponse.json(
      { error: 'Слишком много попыток входа. Попробуйте позже.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(limitStatus.retryAfterSec),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const db = getDb();
  const userRow = db
    .prepare('SELECT id, email, name, password_hash, role, is_active FROM admin_users WHERE email = ?')
    .get(email) as
    | {
        id: number;
        email: string;
        name: string;
        password_hash: string;
        role: AdminRole;
        is_active: number;
      }
    | undefined;

  if (!userRow || userRow.is_active !== 1 || !verifyPassword(password, userRow.password_hash)) {
    recordFailedLoginAttempt(clientIp, email);
    return NextResponse.json({ error: 'Неверный email или пароль' }, { status: 401 });
  }

  clearEmailLoginAttempts(email);
  const { token, expiresAt } = createAdminSession(userRow.id);
  const res = NextResponse.json(
    {
      admin: {
        id: userRow.id,
        email: userRow.email,
        name: userRow.name,
        role: userRow.role,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );

  res.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    expires: new Date(expiresAt),
  });

  return res;
}
