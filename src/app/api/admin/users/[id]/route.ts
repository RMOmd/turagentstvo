import { NextRequest, NextResponse } from 'next/server';
import { getAppDb } from '@/lib/db';
import { hashPassword, mapAdminUser, MIN_ADMIN_PASSWORD_LENGTH, requireAdminApi } from '@/lib/admin/auth';
import type { AdminRole } from '@/types/admin';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi({ requireSuperadmin: true });
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const userId = Number(id);
  if (!Number.isFinite(userId)) {
    return NextResponse.json({ error: 'Invalid user id' }, { status: 400 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    role?: AdminRole;
    is_active?: boolean | number;
    password?: string;
  };

  if (userId === auth.admin.id && (body.is_active === false || body.is_active === 0)) {
    return NextResponse.json({ error: 'Нельзя деактивировать собственный аккаунт' }, { status: 400 });
  }

  const db = await getAppDb();
  const target = await db.get<{ id: number; name: string; role: AdminRole; is_active: number }>(
    'SELECT id, name, role, is_active FROM admin_users WHERE id = ?',
    [userId]
  );
  if (!target) {
    return NextResponse.json({ error: 'Пользователь не найден' }, { status: 404 });
  }

  const nextName = body.name?.trim() || target.name;
  const nextRole: AdminRole =
    body.role === 'superadmin' || body.role === 'editor' ? body.role : target.role;
  const nextActive =
    body.is_active !== undefined ? (body.is_active === false || body.is_active === 0 ? 0 : 1) : target.is_active;

  await db.run('UPDATE admin_users SET name = ?, role = ?, is_active = ? WHERE id = ?', [
    nextName,
    nextRole,
    nextActive,
    userId,
  ]);

  if (body.password !== undefined && body.password.trim() !== '') {
    const trimmedPassword = body.password.trim();
    if (trimmedPassword.length < MIN_ADMIN_PASSWORD_LENGTH) {
      return NextResponse.json(
        { error: `Пароль должен содержать минимум ${MIN_ADMIN_PASSWORD_LENGTH} символов` },
        { status: 400 }
      );
    }
    await db.run('UPDATE admin_users SET password_hash = ? WHERE id = ?', [
      hashPassword(trimmedPassword),
      userId,
    ]);
  }

  if (nextActive === 0) {
    await db.run('DELETE FROM admin_sessions WHERE admin_id = ?', [userId]);
  }

  const row = await db.get<Record<string, unknown>>(
    'SELECT id, email, name, role, is_active, last_login_at, created_at FROM admin_users WHERE id = ?',
    [userId]
  );

  return NextResponse.json({ user: mapAdminUser(row!) }, { headers: { 'Cache-Control': 'no-store' } });
}
