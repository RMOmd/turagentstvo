import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const { Client } = pg;

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const rawPgUrl = process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim();
if (!rawPgUrl) {
  console.error('Missing DIRECT_URL / DATABASE_URL in environment or .env.local');
  process.exit(1);
}

const pgParsed = new URL(rawPgUrl);
pgParsed.searchParams.delete('pgbouncer');
const isLocalPg = ['localhost', '127.0.0.1', '::1'].includes(pgParsed.hostname.toLowerCase());

const sqlitePath = process.env.DB_PATH?.trim()
  ? path.resolve(process.cwd(), process.env.DB_PATH.trim())
  : path.join(process.cwd(), 'data', 'aeroroute.db');

if (!fs.existsSync(sqlitePath)) {
  console.error(`SQLite database not found at ${sqlitePath}`);
  process.exit(1);
}

const TABLES_IN_ORDER = [
  { name: 'countries', conflict: 'code', hasId: false },
  { name: 'admin_users', conflict: 'id', hasId: true },
  { name: 'admin_sessions', conflict: 'id', hasId: false },
  { name: 'hotels', conflict: 'id', hasId: true },
  { name: 'hotel_ratings_history', conflict: 'id', hasId: true },
  { name: 'hotel_reviews', conflict: 'id', hasId: true },
  { name: 'hotel_source_sync', conflict: 'id', hasId: true },
  { name: 'bookings', conflict: 'id', hasId: true },
  { name: 'city_events', conflict: 'id', hasId: true },
  { name: 'fx_rates', conflict: 'currency', hasId: false },
  { name: 'ai_usage', conflict: 'day', hasId: false },
  { name: 'ai_chat_sessions', conflict: 'session_id', hasId: false },
  { name: 'story_media', conflict: 'id', hasId: true },
  { name: 'stories', conflict: 'id', hasId: true },
  { name: 'highlights', conflict: 'id', hasId: true },
  { name: 'highlight_stories', conflict: 'id', hasId: true },
  { name: 'collections', conflict: 'id', hasId: true },
  { name: 'collection_stories', conflict: 'id', hasId: true },
  { name: 'story_destinations', conflict: 'id', hasId: true },
  { name: 'story_views', conflict: 'id', hasId: true },
  { name: 'highlight_views', conflict: 'id', hasId: true },
  { name: 'story_events', conflict: 'id', hasId: true },
  { name: 'stories_module_settings', conflict: 'key', hasId: false },
];

async function main() {
  // Гарантируем создание PG-схемы через db-postgres.ts
  const { getPostgresAppDb } = await import('../src/lib/db-postgres.ts');
  await getPostgresAppDb();

  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
  const pgClient = new Client({
    connectionString: pgParsed.toString(),
    ssl: isLocalPg ? undefined : { rejectUnauthorized: false },
  });
  await pgClient.connect();

  try {
    const pgColsCache = new Map();
    const getPgColumns = async (table) => {
      if (pgColsCache.has(table)) return pgColsCache.get(table);
      const res = await pgClient.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
        [table]
      );
      const cols = new Set(res.rows.map((r) => r.column_name));
      pgColsCache.set(table, cols);
      return cols;
    };

    const report = [];

    for (const tbl of TABLES_IN_ORDER) {
      const existsSqlite = sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?")
        .get(tbl.name);
      if (!existsSqlite) {
        report.push({ table: tbl.name, sqlite: 0, postgres: 0, note: 'not in sqlite' });
        continue;
      }

      const pgCols = await getPgColumns(tbl.name);
      const rows = sqlite.prepare(`SELECT * FROM ${tbl.name}`).all();

      if (rows.length > 0) {
        const sqliteCols = Object.keys(rows[0]).filter((c) => pgCols.has(c));
        const colListSql = sqliteCols.map((c) => `"${c}"`).join(', ');
        const updateSetSql = sqliteCols
          .filter((c) => c !== tbl.conflict)
          .map((c) => `"${c}" = EXCLUDED."${c}"`)
          .join(', ');
        const conflictSql = updateSetSql
          ? `ON CONFLICT ("${tbl.conflict}") DO UPDATE SET ${updateSetSql}`
          : `ON CONFLICT ("${tbl.conflict}") DO NOTHING`;

        await pgClient.query('BEGIN');
        try {
          const BATCH = 100;
          for (let i = 0; i < rows.length; i += BATCH) {
            const slice = rows.slice(i, i + BATCH);
            const params = [];
            const tuples = [];
            for (const row of slice) {
              const ph = [];
              for (const col of sqliteCols) {
                params.push(row[col] === undefined ? null : row[col]);
                ph.push(`$${params.length}`);
              }
              tuples.push(`(${ph.join(', ')})`);
            }
            const sql = `INSERT INTO ${tbl.name} (${colListSql}) VALUES ${tuples.join(', ')} ${conflictSql}`;
            await pgClient.query(sql, params);
          }

          if (tbl.hasId) {
            await pgClient.query(
              `SELECT setval(pg_get_serial_sequence('${tbl.name}', 'id'), COALESCE((SELECT MAX(id) FROM ${tbl.name}), 1), (SELECT COUNT(*) > 0 FROM ${tbl.name}))`
            );
          }
          await pgClient.query('COMMIT');
        } catch (err) {
          await pgClient.query('ROLLBACK');
          throw new Error(`Failed migrating table ${tbl.name}: ${err.message}`);
        }
      }

      const pgCountRes = await pgClient.query(`SELECT COUNT(*)::int as cnt FROM ${tbl.name}`);
      report.push({
        table: tbl.name,
        sqlite: rows.length,
        postgres: Number(pgCountRes.rows[0]?.cnt ?? 0),
      });
    }

    console.table(report);
  } finally {
    sqlite.close();
    await pgClient.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
