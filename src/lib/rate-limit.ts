import { getDb } from '@/lib/db';

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
  remaining: number;
}

/**
 * Проверяет и фиксирует запрос в скользящем окне в таблице rate_limits SQLite.
 * Устойчиво к перезапускам процесса и общим воркерам.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  options?: { consume?: boolean; now?: number }
): RateLimitResult {
  const db = getDb();
  const now = options?.now ?? Date.now();
  const cutoff = now - windowMs;
  const consume = options?.consume !== false;

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('DELETE FROM rate_limits WHERE key = ? AND ts <= ?').run(key, cutoff);

    // Периодическая очистка просроченных записей для других ключей
    if (now % 50 === 0) {
      const globalStaleCutoff = now - 24 * 60 * 60 * 1000;
      db.prepare('DELETE FROM rate_limits WHERE ts <= ?').run(globalStaleCutoff);
    }

    const stats = db
      .prepare('SELECT COUNT(*) as cnt, MIN(ts) as oldest_ts FROM rate_limits WHERE key = ? AND ts > ?')
      .get(key, cutoff) as { cnt: number; oldest_ts: number | null };

    const count = Number(stats?.cnt ?? 0);
    if (count >= limit) {
      const oldest = stats?.oldest_ts ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      db.exec('COMMIT;');
      return {
        allowed: false,
        retryAfterSec,
        remaining: 0,
      };
    }

    if (consume) {
      db.prepare('INSERT INTO rate_limits (key, ts) VALUES (?, ?)').run(key, now);
    }

    db.exec('COMMIT;');
    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: Math.max(0, limit - count - (consume ? 1 : 0)),
    };
  } catch (error) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback error
    }
    throw error;
  }
}
