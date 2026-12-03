import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function formatBnmDate(date) {
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = date.getUTCFullYear();
  return { bnm: `${dd}.${mm}.${yyyy}`, iso: `${yyyy}-${mm}-${dd}` };
}

function parseValutes(xml) {
  const map = new Map();
  const blocks = xml.matchAll(/<Valute[^>]*>([\s\S]*?)<\/Valute>/g);
  for (const m of blocks) {
    const block = m[1];
    const codeMatch = block.match(/<CharCode>([A-Z]{3})<\/CharCode>/);
    const nomMatch = block.match(/<Nominal>([0-9.,]+)<\/Nominal>/);
    const valMatch = block.match(/<Value>([0-9.,]+)<\/Value>/);
    if (!codeMatch || !nomMatch || !valMatch) continue;
    const code = codeMatch[1];
    const nominal = parseFloat(nomMatch[1].replace(',', '.'));
    const value = parseFloat(valMatch[1].replace(',', '.'));
    if (Number.isFinite(nominal) && nominal > 0 && Number.isFinite(value) && value > 0) {
      map.set(code, value / nominal); // MDL за 1 единицу валюты
    }
  }
  return map;
}

const configuredDbPath = (process.env.DB_PATH || '').trim();
const dbPath = configuredDbPath
  ? path.isAbsolute(configuredDbPath)
    ? configuredDbPath
    : path.resolve(process.cwd(), configuredDbPath)
  : path.join(process.cwd(), 'data', 'aeroroute.db');

if (!fs.existsSync(dbPath)) {
  console.error(`[update-fx] DB not found: ${dbPath}`);
  process.exit(1);
}

const { bnm, iso } = formatBnmDate(new Date());
const url = `https://www.bnm.md/en/official_exchange_rates?get_xml=1&date=${bnm}`;

try {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    throw new Error(`BNM HTTP ${res.status}`);
  }
  const xml = await res.text();
  const mdlPerUnit = parseValutes(xml);

  const rubMdl = mdlPerUnit.get('RUB');
  const usdMdl = mdlPerUnit.get('USD');
  const eurMdl = mdlPerUnit.get('EUR');

  if (!rubMdl || !usdMdl || !eurMdl) {
    throw new Error('Missing RUB, USD, or EUR in BNM response');
  }

  const nextRates = {
    MDL: Number(rubMdl.toFixed(6)),
    USD: Number((rubMdl / usdMdl).toFixed(6)),
    EUR: Number((rubMdl / eurMdl).toFixed(6)),
  };

  for (const [k, v] of Object.entries(nextRates)) {
    if (!Number.isFinite(v) || v <= 0) {
      throw new Error(`Invalid calculated rate for ${k}: ${v}`);
    }
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS fx_rates (
      currency TEXT PRIMARY KEY,
      rate_from_base REAL NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  db.exec('BEGIN IMMEDIATE;');
  try {
    const stmt = db.prepare(`
      INSERT INTO fx_rates (currency, rate_from_base, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(currency) DO UPDATE SET
        rate_from_base = excluded.rate_from_base,
        updated_at = excluded.updated_at
    `);
    stmt.run('MDL', nextRates.MDL, iso);
    stmt.run('USD', nextRates.USD, iso);
    stmt.run('EUR', nextRates.EUR, iso);
    db.exec('COMMIT;');
  } catch (dbErr) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore
    }
    throw dbErr;
  }

  console.log(JSON.stringify({ ok: true, source: 'BNM', updated_at: iso, rates: nextRates }, null, 2));
} catch (err) {
  console.error('[update-fx] Failed to refresh FX rates, keeping previous cached values:', err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
}
