import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');

const retentionMonthsRaw = Number(process.env.BOOKINGS_RETENTION_MONTHS || 12);
const retentionMonths = Number.isFinite(retentionMonthsRaw) && retentionMonthsRaw > 0 ? Math.floor(retentionMonthsRaw) : 12;

const configuredDbPath = (process.env.DB_PATH || '').trim();
const dbPath = configuredDbPath
  ? path.isAbsolute(configuredDbPath)
    ? configuredDbPath
    : path.resolve(process.cwd(), configuredDbPath)
  : path.join(process.cwd(), 'data', 'aeroroute.db');

if (!fs.existsSync(dbPath)) {
  console.error(`[purge-old-bookings] DB not found: ${dbPath}`);
  process.exit(1);
}

const cutoffDate = new Date();
cutoffDate.setUTCMonth(cutoffDate.getUTCMonth() - retentionMonths);
const cutoffIso = cutoffDate.toISOString();

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 5000;');

const targets = db
  .prepare(
    `SELECT COUNT(*) as c
     FROM bookings
     WHERE created_at < ?
       AND (client_name != '—' OR client_contact != '—')`
  )
  .get(cutoffIso);

const matchedCount = Number(targets?.c ?? 0);
let anonymizedCount = 0;

if (!dryRun && matchedCount > 0) {
  const res = db
    .prepare(
      `UPDATE bookings
       SET client_name = '—',
           client_contact = '—'
       WHERE created_at < ?
         AND (client_name != '—' OR client_contact != '—')`
    )
    .run(cutoffIso);
  anonymizedCount = Number(res.changes || 0);
}

console.log(
  JSON.stringify(
    {
      mode: dryRun ? 'dry-run' : 'apply',
      retention_months: retentionMonths,
      cutoff_iso: cutoffIso,
      matched_count: matchedCount,
      anonymized_count: anonymizedCount,
    },
    null,
    2
  )
);
