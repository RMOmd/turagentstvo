import crypto from 'node:crypto';
import { getDb } from '../db';

export function computeContentHash(text: string, author: string, reviewDate: string): string {
  const normalized = `${text.trim().replace(/\s+/g, ' ').toLowerCase()}|${author.trim().toLowerCase()}|${reviewDate}`;
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/**
 * Пересчитывает сводные метрики отеля на основе всех накопленных отзывов
 * и сбрасывает флаг needs_rescore = 0.
 */
export function rescoreFlaggedHotels(): number {
  const db = getDb();
  const flagged = db
    .prepare('SELECT id FROM hotels WHERE needs_rescore = 1')
    .all() as { id: number }[];

  if (flagged.length === 0) return 0;

  const statsStmt = db.prepare(`
    SELECT
      AVG(rating) as avg_overall,
      AVG(COALESCE(food_rating, rating)) as avg_food,
      AVG(COALESCE(beach_rating, rating)) as avg_beach,
      AVG(COALESCE(quiet_rating, rating)) as avg_quiet,
      AVG(COALESCE(kids_rating, rating)) as avg_kids
    FROM hotel_reviews
    WHERE hotel_id = ?
  `);

  const updateHotelStmt = db.prepare(`
    UPDATE hotels
    SET
      overall_score = ROUND(?, 1),
      food_score = ROUND(?, 1),
      beach_score = ROUND(?, 1),
      quiet_score = ROUND(?, 1),
      kids_score = ROUND(?, 1),
      needs_rescore = 0,
      updated_at = ?
    WHERE id = ?
  `);

  const now = new Date().toISOString();

  for (const { id } of flagged) {
    const s = statsStmt.get(id) as Record<string, number | null> | undefined;
    if (!s || s.avg_overall === null) {
      db.prepare('UPDATE hotels SET needs_rescore = 0 WHERE id = ?').run(id);
      continue;
    }

    updateHotelStmt.run(
      s.avg_overall,
      s.avg_food ?? s.avg_overall,
      s.avg_beach ?? s.avg_overall,
      s.avg_quiet ?? s.avg_overall,
      s.avg_kids ?? s.avg_overall,
      now,
      id
    );
  }

  return flagged.length;
}

