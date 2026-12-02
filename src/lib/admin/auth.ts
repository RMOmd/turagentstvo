import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { connection, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { AdminRole, AdminUser } from '@/types/admin';

export const ADMIN_SESSION_COOKIE = 'aeroroute_admin_session';
const SESSION_TTL_DAYS = 7;

let adminSeedChecked = false;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;

  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(hashHex, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function ensureAdminSeeded(): void {
  if (adminSeedChecked) return;
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) as cnt FROM admin_users').get() as { cnt: number };
  if ((row?.cnt ?? 0) === 0) {
    const email = (process.env.INITIAL_ADMIN_EMAIL || 'admin@aeroroute.md').trim().toLowerCase();
    const password = process.env.INITIAL_ADMIN_PASSWORD || 'AeroRoute2026!';
    const name = process.env.INITIAL_ADMIN_NAME || 'Главный администратор';
    const now = new Date().toISOString();

    db.prepare(
      `INSERT OR IGNORE INTO admin_users (email, name, password_hash, role, is_active, created_at)
       VALUES (?, ?, ?, 'superadmin', 1, ?)`
    ).run(email, name, hashPassword(password), now);
  }
  adminSeedChecked = true;
}

export function mapAdminUser(row: Record<string, unknown>): AdminUser {
  return {
    id: Number(row.id),
    email: String(row.email),
    name: String(row.name),
    role: String(row.role) as AdminRole,
    is_active: Number(row.is_active),
    last_login_at: row.last_login_at ? String(row.last_login_at) : null,
    created_at: String(row.created_at),
  };
}

export function listAdminUsers(): AdminUser[] {
  ensureAdminSeeded();
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, email, name, role, is_active, last_login_at, created_at
       FROM admin_users
       ORDER BY id ASC`
    )
    .all() as Record<string, unknown>[];
  return rows.map(mapAdminUser);
}

export function createAdminSession(adminId: number): { token: string; expiresAt: string } {
  const db = getDb();
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 86_400_000);
  const nowIso = now.toISOString();
  const expiresAt = expires.toISOString();

  db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(nowIso);
  db.prepare(
    `INSERT INTO admin_sessions (id, admin_id, expires_at, created_at)
     VALUES (?, ?, ?, ?)`
  ).run(token, adminId, expiresAt, nowIso);
  db.prepare('UPDATE admin_users SET last_login_at = ? WHERE id = ?').run(nowIso, adminId);

  return { token, expiresAt };
}

export function deleteAdminSession(token: string | undefined): void {
  if (!token) return;
  const db = getDb();
  db.prepare('DELETE FROM admin_sessions WHERE id = ?').run(token);
}

export async function getAdminFromCookies(): Promise<AdminUser | null> {
  ensureAdminSeeded();
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token || token.length < 32) return null;

  const db = getDb();
  const nowIso = new Date().toISOString();
  db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(nowIso);

  const row = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, u.is_active, u.last_login_at, u.created_at
       FROM admin_sessions s
       JOIN admin_users u ON u.id = s.admin_id
       WHERE s.id = ? AND s.expires_at > ? AND u.is_active = 1
       LIMIT 1`
    )
    .get(token, nowIso) as Record<string, unknown> | undefined;

  return row ? mapAdminUser(row) : null;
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
  const admin = await getAdminFromCookies();
  if (!admin) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  if (opts?.requireSuperadmin && admin.role !== 'superadmin') {
    return { error: NextResponse.json({ error: 'Forbidden: superadmin required' }, { status: 403 }) };
  }
  return { admin };
}
