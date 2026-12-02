import { getDb } from '../db';
import { ensureSeeded } from '../seed';
import { MOCK_CONNECTORS } from './connectors';
import { computeContentHash, rescoreFlaggedHotels } from './normalizer';
import { HotelSourceSync, ReviewSource } from '@/types/travel';

export interface SyncRunReport {
  checked_sources: number;
  inserted_reviews: number;
  skipped_duplicates: number;
  early_stopped: number;
  rescored_hotels: number;
  errors: string[];
}

const MAX_REVIEW_AGE_DAYS = 90;

function subtractDays(isoDate: string, days: number): string {
  const d = new Date(isoDate);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/**
 * Инкрементальный обход источников без дубликатов:
 * - проверяет lock и next_retry_at
 * - делает early stop при встрече отзывов старше (last_review_date - 2 дня) или уже известных
 * - вставляет через INSERT OR IGNORE по (source, hotel_external_id, external_review_id) и content_hash
 * - при появлении новых отзывов выставляет needs_rescore = 1 и пересчитывает только затронутые отели
 */
export async function runIncrementalSync(): Promise<SyncRunReport> {
  ensureSeeded();
  const db = getDb();
  const now = new Date();
  const nowIso = now.toISOString();

  const report: SyncRunReport = {
    checked_sources: 0,
    inserted_reviews: 0,
    skipped_duplicates: 0,
    early_stopped: 0,
    rescored_hotels: 0,
    errors: [],
  };

  const sources = db
    .prepare(
      `SELECT * FROM hotel_source_sync
       WHERE (locked_until IS NULL OR locked_until < ?)
         AND (next_retry_at IS NULL OR next_retry_at <= ?)
       ORDER BY priority_tier ASC, last_synced_at ASC`
    )
    .all(nowIso, nowIso) as unknown as HotelSourceSync[];

  const lockStmt = db.prepare('UPDATE hotel_source_sync SET locked_until = ? WHERE id = ?');
  const insertReviewStmt = db.prepare(`
    INSERT OR IGNORE INTO hotel_reviews (
      hotel_id, source, hotel_external_id, external_review_id, content_hash,
      author, rating, food_rating, beach_rating, quiet_rating, kids_rating,
      review_date, text, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const markRescoreStmt = db.prepare('UPDATE hotels SET needs_rescore = 1 WHERE id = ?');
  const updateSyncSuccessStmt = db.prepare(`
    UPDATE hotel_source_sync
    SET last_synced_at = ?, last_review_date = ?, error_count = 0, next_retry_at = NULL, locked_until = NULL
    WHERE id = ?
  `);
  const updateSyncErrorStmt = db.prepare(`
    UPDATE hotel_source_sync
    SET error_count = error_count + 1, next_retry_at = ?, locked_until = NULL
    WHERE id = ?
  `);

  for (const syncRow of sources) {
    report.checked_sources++;
    const lockUntil = new Date(now.getTime() + 60_000).toISOString();
    lockStmt.run(lockUntil, syncRow.id);

    try {
      const connector = MOCK_CONNECTORS[syncRow.source as ReviewSource];
      const rawReviews = await connector.fetchRecentReviews(syncRow.hotel_external_id);

      const minAgeDate = subtractDays(nowIso, MAX_REVIEW_AGE_DAYS);
      const syncCutoff = syncRow.last_review_date ? subtractDays(syncRow.last_review_date, 2) : minAgeDate;
      const cutoffDate = syncCutoff > minAgeDate ? syncCutoff : minAgeDate;
      let newestDate = syncRow.last_review_date;
      let hotelTouched = false;

      for (const rev of rawReviews) {
        if (cutoffDate && rev.review_date < cutoffDate) {
          report.early_stopped++;
          break;
        }

        const hash = computeContentHash(rev.text, rev.author, rev.review_date);
        const res = insertReviewStmt.run(
          syncRow.hotel_id,
          syncRow.source,
          syncRow.hotel_external_id,
          rev.external_review_id,
          hash,
          rev.author,
          rev.rating,
          rev.food_rating,
          rev.beach_rating,
          rev.quiet_rating,
          rev.kids_rating,
          rev.review_date,
          rev.text,
          nowIso
        );

        if (res.changes > 0) {
          report.inserted_reviews++;
          hotelTouched = true;
          if (!newestDate || rev.review_date > newestDate) {
            newestDate = rev.review_date;
          }
        } else {
          report.skipped_duplicates++;
        }
      }

      if (hotelTouched) {
        markRescoreStmt.run(syncRow.hotel_id);
      }

      updateSyncSuccessStmt.run(nowIso, newestDate, syncRow.id);
    } catch (err) {
      const retryAt = new Date(now.getTime() + 5 * 60_000).toISOString();
      updateSyncErrorStmt.run(retryAt, syncRow.id);
      report.errors.push(`${syncRow.source}:${syncRow.hotel_external_id} -> ${String(err)}`);
    }
  }

  report.rescored_hotels = rescoreFlaggedHotels();
  return report;
}

