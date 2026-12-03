import { NextRequest, NextResponse } from 'next/server';
import { getAppDb } from '@/lib/db';
import { hashPassword, listAdminUsers, mapAdminUser, MIN_ADMIN_PASSWORD_LENGTH, requireAdminApi } from '@/lib/admin/auth';
import type { AdminRole } from '@/types/admin';

export async function GET() {
  const auth = await requireAdminApi({ requireSuperadmin: true });
  if (auth.error) return auth.error;

  const users = await listAdminUsers();
  return NextResponse.json({ users }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi({ requireSuperadmin: true });
  if (auth.error) return auth.error;

  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    name?: string;
    password?: string;
    role?: AdminRole;
  };

  const email = body.email?.trim().toLowerCase();
  const name = body.name?.trim();
  const password = body.password || '';
  const role: AdminRole = body.role === 'superadmin' ? 'superadmin' : 'editor';

  if (!email || !name || password.length < MIN_ADMIN_PASSWORD_LENGTH) {
    return NextResponse.json(
      { error: `Укажите email, имя и пароль (минимум ${MIN_ADMIN_PASSWORD_LENGTH} символов)` },
      { status: 400 }
    );
  }

  const db = await getAppDb();
  const existing = await db.get('SELECT id FROM admin_users WHERE email = ?', [email]);
  if (existing) {
    return NextResponse.json({ error: 'Пользователь с таким email уже существует' }, { status: 409 });
  }

  const now = new Date().toISOString();
  const res = await db.run(
    `INSERT INTO admin_users (email, name, password_hash, role, is_active, created_at)
     VALUES (?, ?, ?, ?, 1, ?)`,
    [email, name, hashPassword(password), role, now]
  );

  const row = await db.get<Record<string, unknown>>(
    'SELECT id, email, name, role, is_active, last_login_at, created_at FROM admin_users WHERE id = ?',
    [Number(res.lastInsertRowid)]
  );

  return NextResponse.json({ user: mapAdminUser(row!) }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}
