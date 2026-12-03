import { getDb } from '@/lib/db';

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS_PER_IP = 10;
const MAX_ATTEMPTS_PER_EMAIL = 5;
const STALE_CUTOFF_MS = 24 * 60 * 60 * 1000;

export interface LoginRateLimitStatus {
  blocked: boolean;
  retryAfterSec: number;
}

export function checkLoginRateLimit(ip: string, email: string, nowMs = Date.now()): LoginRateLimitStatus {
  const db = getDb();
  const windowStartIso = new Date(nowMs - LOGIN_WINDOW_MS).toISOString();
  const staleIso = new Date(nowMs - STALE_CUTOFF_MS).toISOString();

  db.prepare('DELETE FROM admin_login_attempts WHERE attempted_at < ?').run(staleIso);

  const ipKey = `ip:${ip}`;
  const emailKey = `email:${email.trim().toLowerCase()}`;

  const ipStats = db
    .prepare(
      'SELECT COUNT(*) as cnt, MIN(attempted_at) as oldest FROM admin_login_attempts WHERE key = ? AND attempted_at >= ?'
    )
    .get(ipKey, windowStartIso) as { cnt: number; oldest: string | null };

  const emailStats = db
    .prepare(
      'SELECT COUNT(*) as cnt, MIN(attempted_at) as oldest FROM admin_login_attempts WHERE key = ? AND attempted_at >= ?'
    )
    .get(emailKey, windowStartIso) as { cnt: number; oldest: string | null };

  const ipBlocked = Number(ipStats?.cnt ?? 0) >= MAX_ATTEMPTS_PER_IP;
  const emailBlocked = Number(emailStats?.cnt ?? 0) >= MAX_ATTEMPTS_PER_EMAIL;

  if (!ipBlocked && !emailBlocked) {
    return { blocked: false, retryAfterSec: 0 };
  }

  let retryAfterSec = 60;
  const candidates: number[] = [];
  if (ipBlocked && ipStats?.oldest) {
    candidates.push(Date.parse(ipStats.oldest) + LOGIN_WINDOW_MS - nowMs);
  }
  if (emailBlocked && emailStats?.oldest) {
    candidates.push(Date.parse(emailStats.oldest) + LOGIN_WINDOW_MS - nowMs);
  }
  if (candidates.length > 0) {
    retryAfterSec = Math.max(1, Math.ceil(Math.min(...candidates) / 1000));
  }

  return { blocked: true, retryAfterSec };
}

export function recordFailedLoginAttempt(ip: string, email: string, nowMs = Date.now()): void {
  const db = getDb();
  const attemptedAt = new Date(nowMs).toISOString();
  const stmt = db.prepare('INSERT INTO admin_login_attempts (key, attempted_at) VALUES (?, ?)');
  stmt.run(`ip:${ip}`, attemptedAt);
  stmt.run(`email:${email.trim().toLowerCase()}`, attemptedAt);
}

export function clearEmailLoginAttempts(email: string): void {
  const db = getDb();
  db.prepare('DELETE FROM admin_login_attempts WHERE key = ?').run(`email:${email.trim().toLowerCase()}`);
}
