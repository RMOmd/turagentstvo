import crypto from 'node:crypto';
import { getAppDb } from '../db';

export function computeContentHash(text: string, author: string, reviewDate: string): string {
  const normalized = `${text.trim().replace(/\s+/g, ' ').toLowerCase()}|${author.trim().toLowerCase()}|${reviewDate}`;
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Пересчитывает сводные метрики отеля на основе всех накопленных отзывов
 * и сбрасывает флаг needs_rescore = 0.
 */
export async function rescoreFlaggedHotels(): Promise<number> {
  const db = await getAppDb();
  const flagged = await db.query<{ id: number }>('SELECT id FROM hotels WHERE needs_rescore = 1');

  if (flagged.length === 0) return 0;

  const now = new Date().toISOString();

  for (const { id } of flagged) {
    const s = await db.get<Record<string, number | null>>(
      `SELECT
        AVG(rating) as avg_overall,
        AVG(COALESCE(food_rating, rating)) as avg_food,
        AVG(COALESCE(beach_rating, rating)) as avg_beach,
        AVG(COALESCE(quiet_rating, rating)) as avg_quiet,
        AVG(COALESCE(kids_rating, rating)) as avg_kids
      FROM hotel_reviews
      WHERE hotel_id = ?`,
      [id]
    );
    if (!s || s.avg_overall === null || s.avg_overall === undefined) {
      await db.run('UPDATE hotels SET needs_rescore = 0 WHERE id = ?', [id]);
      continue;
    }

    const overall = Number(s.avg_overall);
    await db.run(
      `UPDATE hotels
      SET
        overall_score = ?,
        food_score = ?,
        beach_score = ?,
        quiet_score = ?,
        kids_score = ?,
        needs_rescore = 0,
        updated_at = ?
      WHERE id = ?`,
      [
        round1(overall),
        round1(Number(s.avg_food ?? overall)),
        round1(Number(s.avg_beach ?? overall)),
        round1(Number(s.avg_quiet ?? overall)),
        round1(Number(s.avg_kids ?? overall)),
        now,
        id,
      ]
    );
  }

  return flagged.length;
}
