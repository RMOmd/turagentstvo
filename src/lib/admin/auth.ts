import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { connection, NextResponse } from 'next/server';
import type { AdminUser } from '@/types/admin';
import {
  ADMIN_SESSION_COOKIE,
  MIN_ADMIN_PASSWORD_LENGTH,
  checkAdminAccessByToken,
  createAdminSession,
  deleteAdminSession,
  ensureAdminSeeded,
  getAdminBySessionToken,
  hashPassword,
  listAdminUsers,
  mapAdminUser,
  resetAdminSeedCheckForTests,
  verifyPassword,
} from './session-core';

export {
  ADMIN_SESSION_COOKIE,
  MIN_ADMIN_PASSWORD_LENGTH,
  checkAdminAccessByToken,
  createAdminSession,
  deleteAdminSession,
  ensureAdminSeeded,
  getAdminBySessionToken,
  hashPassword,
  listAdminUsers,
  mapAdminUser,
  resetAdminSeedCheckForTests,
  verifyPassword,
};

export async function getAdminFromCookies(): Promise<AdminUser | null> {
  await ensureAdminSeeded();
  const cookieStore = await cookies();
  return getAdminBySessionToken(cookieStore.get(ADMIN_SESSION_COOKIE)?.value);
}

/**
 * Защита Server Components и Layouts админки.
 * Вызывает connection(), чтобы Next.js 16 (cacheComponents) не кэшировал приватные данные.
 */
export async function requireAdminPage(opts?: { requireSuperadmin?: boolean }): Promise<AdminUser> {
  await connection();
  const admin = await getAdminFromCookies();
  if (!admin) {
    redirect('/admin/login');
  }
  if (opts?.requireSuperadmin && admin.role !== 'superadmin') {
    redirect('/admin/stories');
  }
  return admin;
}

/**
 * Защита API Route Handlers админки.
 */
export async function requireAdminApi(opts?: {
  requireSuperadmin?: boolean;
}): Promise<{ admin: AdminUser; error?: never } | { admin?: never; error: NextResponse }> {
  const cookieStore = await cookies();
  const check = await checkAdminAccessByToken(cookieStore.get(ADMIN_SESSION_COOKIE)?.value, opts);
  if (!check.ok) {
    return { error: NextResponse.json({ error: check.error }, { status: check.status }) };
  }
  return { admin: check.admin };
}
