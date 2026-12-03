import crypto from 'node:crypto';
import { getAppDb, isPostgresDriver, resolveDbPath } from '@/lib/db';
import type { AdminRole, AdminUser } from '@/types/admin';

export const ADMIN_SESSION_COOKIE = 'aeroroute_admin_session';
export const MIN_ADMIN_PASSWORD_LENGTH = 12;
const SESSION_TTL_DAYS = 7;

let adminSeedCheckedTarget: string | null = null;
let missingSeedWarnedTarget: string | null = null;

function currentTargetKey(): string {
  return isPostgresDriver() ? 'postgres' : resolveDbPath();
}

export function resetAdminSeedCheckForTests(): void {
  adminSeedCheckedTarget = null;
  missingSeedWarnedTarget = null;
}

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

export async function ensureAdminSeeded(): Promise<void> {
  const target = currentTargetKey();
  if (adminSeedCheckedTarget === target) return;

  const db = await getAppDb();
  const row = await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM admin_users');
  if ((row?.cnt ?? 0) > 0) {
    adminSeedCheckedTarget = target;
    return;
  }

  const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase() || '';
  const password = process.env.INITIAL_ADMIN_PASSWORD?.trim() || '';
  const name = process.env.INITIAL_ADMIN_NAME?.trim() || 'Главный администратор';

  if (!email || !password) {
    if (missingSeedWarnedTarget !== target) {
      missingSeedWarnedTarget = target;
      console.warn(
        '[admin/auth] Таблица admin_users пуста, а INITIAL_ADMIN_EMAIL / INITIAL_ADMIN_PASSWORD не заданы. ' +
          'Первый суперадмин не создан. Задайте эти переменные окружения или выполните: ' +
          'node scripts/create-admin.mjs --email admin@example.com --password "<минимум-12-символов>"'
      );
    }
    return;
  }

  if (password.length < MIN_ADMIN_PASSWORD_LENGTH) {
    if (missingSeedWarnedTarget !== target) {
      missingSeedWarnedTarget = target;
      console.warn(
        `[admin/auth] INITIAL_ADMIN_PASSWORD слишком короткий (требуется минимум ${MIN_ADMIN_PASSWORD_LENGTH} символов). Суперадмин не создан.`
      );
    }
    return;
  }

  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO admin_users (email, name, password_hash, role, is_active, created_at)
     VALUES (?, ?, ?, 'superadmin', 1, ?)
     ON CONFLICT (email) DO NOTHING`,
    [email, name, hashPassword(password), now]
  );

  adminSeedCheckedTarget = target;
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

export async function listAdminUsers(): Promise<AdminUser[]> {
  await ensureAdminSeeded();
  const db = await getAppDb();
  const rows = await db.query<Record<string, unknown>>(
    `SELECT id, email, name, role, is_active, last_login_at, created_at
     FROM admin_users
     ORDER BY id ASC`
  );
  return rows.map(mapAdminUser);
}

export async function createAdminSession(adminId: number): Promise<{ token: string; expiresAt: string }> {
  const db = await getAppDb();
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 86_400_000);
  const nowIso = now.toISOString();
  const expiresAt = expires.toISOString();

  await db.run('DELETE FROM admin_sessions WHERE expires_at <= ?', [nowIso]);
  await db.run(
    `INSERT INTO admin_sessions (id, admin_id, expires_at, created_at)
     VALUES (?, ?, ?, ?)`,
    [token, adminId, expiresAt, nowIso]
  );
  await db.run('UPDATE admin_users SET last_login_at = ? WHERE id = ?', [nowIso, adminId]);

  return { token, expiresAt };
}

export async function deleteAdminSession(token: string | undefined): Promise<void> {
  if (!token) return;
  const db = await getAppDb();
  await db.run('DELETE FROM admin_sessions WHERE id = ?', [token]);
}

export async function getAdminBySessionToken(token: string | undefined): Promise<AdminUser | null> {
  await ensureAdminSeeded();
  if (!token || token.length < 32) return null;

  const db = await getAppDb();
  const nowIso = new Date().toISOString();
  await db.run('DELETE FROM admin_sessions WHERE expires_at <= ?', [nowIso]);

  const row = await db.get<Record<string, unknown>>(
    `SELECT u.id, u.email, u.name, u.role, u.is_active, u.last_login_at, u.created_at
     FROM admin_sessions s
     JOIN admin_users u ON u.id = s.admin_id
     WHERE s.id = ? AND s.expires_at > ? AND u.is_active = 1
     LIMIT 1`,
    [token, nowIso]
  );

  return row ? mapAdminUser(row) : null;
}

export async function checkAdminAccessByToken(
  token: string | undefined,
  opts?: { requireSuperadmin?: boolean }
): Promise<{ ok: true; admin: AdminUser } | { ok: false; status: 401 | 403; error: string }> {
  const admin = await getAdminBySessionToken(token);
  if (!admin) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }
  if (opts?.requireSuperadmin && admin.role !== 'superadmin') {
    return { ok: false, status: 403, error: 'Forbidden: superadmin required' };
  }
  return { ok: true, admin };
}
