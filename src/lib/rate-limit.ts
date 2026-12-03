import { getAppDb } from '@/lib/db';

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
  remaining: number;
}

/**
 * Проверяет и фиксирует запрос в скользящем окне в таблице rate_limits (PostgreSQL / SQLite).
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  options?: { consume?: boolean; now?: number }
): Promise<RateLimitResult> {
  const db = await getAppDb();
  const now = options?.now ?? Date.now();
  const cutoff = now - windowMs;
  const consume = options?.consume !== false;

  return db.transaction(async (tx) => {
    await tx.run('DELETE FROM rate_limits WHERE key = ? AND ts <= ?', [key, cutoff]);

    if (now % 50 === 0) {
      const globalStaleCutoff = now - 24 * 60 * 60 * 1000;
      await tx.run('DELETE FROM rate_limits WHERE ts <= ?', [globalStaleCutoff]);
    }

    const stats = await tx.get<{ cnt: number; oldest_ts: number | null }>(
      'SELECT COUNT(*) as cnt, MIN(ts) as oldest_ts FROM rate_limits WHERE key = ? AND ts > ?',
      [key, cutoff]
    );

    const count = Number(stats?.cnt ?? 0);
    if (count >= limit) {
      const oldest = stats?.oldest_ts ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      return {
        allowed: false,
        retryAfterSec,
        remaining: 0,
      };
    }

    if (consume) {
      await tx.run('INSERT INTO rate_limits (key, ts) VALUES (?, ?)', [key, now]);
    }

    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: Math.max(0, limit - count - (consume ? 1 : 0)),
    };
  });
}
