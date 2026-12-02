import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  fetchGoogleRating,
  fetchTripAdvisorRating,
  fetchTopHotelsRating,
  computeWeightedScore10,
} from './adapters/ratings.mjs';

function loadEnv() {
  const env = { ...process.env };
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
      const idx = trimmed.indexOf('=');
      const k = trimmed.slice(0, idx).trim();
      const v = trimmed.slice(idx + 1).trim();
      if (!env[k]) env[k] = v;
    }
  }
  return env;
}

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = { country: 'EG', city: '', limit: 10, staleDays: 7, dryRun: false };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--country' && args[i + 1]) opts.country = args[++i].toUpperCase();
    else if (args[i] === '--city' && args[i + 1]) opts.city = args[++i];
    else if (args[i] === '--limit' && args[i + 1]) opts.limit = Number(args[++i]) || 10;
    else if (args[i] === '--stale-days' && args[i + 1]) opts.staleDays = Number(args[++i]) || 7;
    else if (args[i] === '--dry-run') opts.dryRun = true;
  }
  return opts;
}

const COUNTRY_RU = {
  EG: { name: 'Египет', region: 'Africa' },
  TR: { name: 'Турция', region: 'Europe' },
  GR: { name: 'Греция', region: 'Europe' },
  CY: { name: 'Кипр', region: 'Europe' },
  TN: { name: 'Тунис', region: 'Africa' },
  AE: { name: 'ОАЭ', region: 'Middle East' },
  TH: { name: 'Таиланд', region: 'Asia' },
  TZ: { name: 'Танзания', region: 'Africa' },
  IT: { name: 'Италия', region: 'Europe' },
  ES: { name: 'Испания', region: 'Europe' },
  FR: { name: 'Франция', region: 'Europe' },
  BG: { name: 'Болгария', region: 'Europe' },
  HR: { name: 'Хорватия', region: 'Europe' },
  ME: { name: 'Черногория', region: 'Europe' },
  MV: { name: 'Мальдивы', region: 'Asia' },
};

async function checkNuiteeMcp(mcpUrl) {
  if (!mcpUrl) return { ok: false, reason: 'NUITEE_MCP_URL not configured' };
  try {
    const res = await fetch(mcpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'aeroroute-sync', version: '1.0' } } }),
      signal: AbortSignal.timeout(8_000),
    });
    return { ok: res.ok, status: res.status };
  } catch (e) {
    return { ok: false, reason: e.message };
  }
}

async function fetchNuiteeHotels(apiKey, opts) {
  const url = new URL('https://api.liteapi.travel/v3.0/data/hotels');
  url.searchParams.set('countryCode', opts.country);
  if (opts.city) url.searchParams.set('cityName', opts.city);
  url.searchParams.set('limit', String(opts.limit));

  const res = await fetch(url.toString(), {
    headers: { 'X-API-Key': apiKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Nuitée API HTTP ${res.status}`);
  const data = await res.json();
  return data.data || [];
}

function stripHtml(html) {
  let txt = (html || '').replace(/<[^>]+>/g, ' ');
  const entities = { amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', ndash: '–', mdash: '—', laquo: '«', raquo: '»' };
  for (let i = 0; i < 2; i++) {
    txt = txt
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&([a-z]+);/gi, (m, n) => entities[n.toLowerCase()] ?? m);
  }
  return txt.replace(/\s+/g, ' ').trim();
}

async function main() {
  const env = loadEnv();
  const opts = parseArgs();
  const apiKey = env.NUITEE_API_KEY || env['nuitee.com_api_key'];
  const mcpUrl = env.NUITEE_MCP_URL || env['nuitee.com_mcp'];

  if (!apiKey) {
    console.error('Error: NUITEE_API_KEY / nuitee.com_api_key not set in .env.local');
    process.exit(1);
  }

  console.log(`[Nuitée Sync] Starting (country=${opts.country}, city=${opts.city || '*'}, limit=${opts.limit}, staleDays=${opts.staleDays}, dryRun=${opts.dryRun})`);

  const mcpCheck = await checkNuiteeMcp(mcpUrl);
  console.log(`[Nuitée MCP] ${mcpUrl} ->`, mcpCheck);

  const nuiteeHotels = await fetchNuiteeHotels(apiKey, opts);
  console.log(`[Nuitée API] Fetched ${nuiteeHotels.length} hotels`);

  const db = new DatabaseSync(path.join(process.cwd(), 'data', 'aeroroute.db'));
  for (const col of [
    'tophotels_score REAL',
    'tripadvisor_score REAL',
    'google_score REAL',
    'final_score_10 REAL',
    'nuitee_hotel_id TEXT',
    'total_reviews INTEGER DEFAULT 0',
    'google_reviews_count INTEGER DEFAULT 0',
    'tripadvisor_reviews_count INTEGER DEFAULT 0',
    'tophotels_reviews_count INTEGER DEFAULT 0',
  ]) {
    try { db.exec(`ALTER TABLE hotels ADD COLUMN ${col};`); } catch {}
  }
  try { db.exec("ALTER TABLE hotel_source_sync ADD COLUMN sync_status TEXT DEFAULT 'ok';"); } catch {}
  db.exec(`
    CREATE TABLE IF NOT EXISTS hotel_ratings_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hotel_id INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
      source TEXT NOT NULL,
      score REAL,
      reviews_count INTEGER NOT NULL DEFAULT 0,
      source_url TEXT,
      status TEXT NOT NULL,
      error_message TEXT,
      checked_at TEXT NOT NULL
    );
  `);

  const staleCutoff = new Date(Date.now() - opts.staleDays * 86400_000).toISOString();
  const now = new Date().toISOString();
  const cMeta = COUNTRY_RU[opts.country] || { name: opts.country, region: 'Europe' };

  let processed = 0, skippedFresh = 0, inserted = 0, updated = 0;

  for (const nh of nuiteeHotels) {
    const syncRow = db
      .prepare('SELECT hotel_id, last_synced_at FROM hotel_source_sync WHERE source = ? AND hotel_external_id = ?')
      .get('nuitee', nh.id);

    if (syncRow?.last_synced_at && syncRow.last_synced_at > staleCutoff) {
      skippedFresh++;
      console.log(`  [SKIP] ${nh.name} (${nh.id}) — synced recently (${syncRow.last_synced_at.slice(0, 10)})`);
      continue;
    }

    const hotelInput = {
      name: nh.name,
      city: nh.city || opts.city || cMeta.name,
      country: cMeta.name,
      lat: nh.latitude || 27.2,
      lng: nh.longitude || 33.8,
    };

    const [googleR, taR, thR] = await Promise.all([
      fetchGoogleRating(hotelInput, env),
      fetchTripAdvisorRating(hotelInput, env),
      fetchTopHotelsRating(hotelInput, env, db),
    ]);

    const { final_score_10, total_reviews } = computeWeightedScore10([googleR, taR, thR]);
    const th10 = thR.score ? Math.round((thR.score <= 5 ? thR.score * 2 : thR.score) * 10) / 10 : null;
    const ta10 = taR.score ? Math.round((taR.score <= 5 ? taR.score * 2 : taR.score) * 10) / 10 : null;
    const gg10 = googleR.score ? Math.round((googleR.score <= 5 ? googleR.score * 2 : googleR.score) * 10) / 10 : null;

    console.log(
      `  [${opts.dryRun ? 'DRY' : 'SYNC'}] ${nh.name} (${nh.id}) | TH:${th10 ?? '-'} TA:${ta10 ?? '-'} GG:${gg10 ?? '-'} -> Weighted10:${final_score_10 ?? '-'} (reviews:${total_reviews})`
    );

    if (opts.dryRun) {
      processed++;
      continue;
    }

    const cleanDesc = stripHtml(nh.hotelDescription);
    let pitch = `${nh.name} (${nh.stars || 5}★) — ${hotelInput.city}, ${cMeta.name}.`;
    if (cleanDesc) {
      const sentences = cleanDesc.split(/(?<=[.!?])\s+/);
      const picked = [];
      let cLen = 0;
      for (const s of sentences) {
        if (!s) continue;
        if (cLen + s.length + 1 <= 320 || picked.length === 0) {
          picked.push(s);
          cLen += s.length + 1;
          if (cLen >= 140) break;
        } else {
          break;
        }
      }
      pitch = picked.join(' ').trim();
      if (!/[.!?]$/.test(pitch)) pitch += '.';
      pitch = pitch.replace(/\.{2,}$/, '.');
    }
    const fullDesc = cleanDesc ? `Об отеле:\n${cleanDesc}` : null;

    let hotelId = syncRow?.hotel_id;
    if (!hotelId) {
      const cleanName = nh.name.toLowerCase().replace(/\s*(hotel|resort|spa|&|beach|club|\d\*)/g, '').trim().slice(0, 18);
      const byName = db.prepare('SELECT id FROM hotels WHERE country_code = ? AND LOWER(name) LIKE ? LIMIT 1').get(opts.country, `%${cleanName}%`);
      hotelId = byName?.id;
    }

    if (hotelId) {
      db.prepare(`
        UPDATE hotels SET
          nuitee_hotel_id = COALESCE(nuitee_hotel_id, ?),
          lat = COALESCE(?, lat),
          lng = COALESCE(?, lng),
          image_url = COALESCE(?, image_url),
          tophotels_score = COALESCE(?, tophotels_score),
          tripadvisor_score = COALESCE(?, tripadvisor_score),
          google_score = COALESCE(?, google_score),
          tophotels_reviews_count = CASE WHEN ? > 0 THEN ? ELSE tophotels_reviews_count END,
          tripadvisor_reviews_count = CASE WHEN ? > 0 THEN ? ELSE tripadvisor_reviews_count END,
          google_reviews_count = CASE WHEN ? > 0 THEN ? ELSE google_reviews_count END,
          final_score_10 = COALESCE(?, final_score_10, overall_score),
          overall_score = COALESCE(?, overall_score),
          total_reviews = CASE WHEN ? > 0 THEN ? ELSE total_reviews END,
          updated_at = ?
        WHERE id = ?
      `).run(
        nh.id, nh.latitude, nh.longitude, nh.main_photo || null,
        th10, ta10, gg10,
        thR.reviews_count || 0, thR.reviews_count || 0,
        taR.reviews_count || 0, taR.reviews_count || 0,
        googleR.reviews_count || 0, googleR.reviews_count || 0,
        final_score_10, final_score_10, total_reviews, total_reviews, now, hotelId
      );
      updated++;
    } else {
      const stars = Number(nh.stars || 5);
      const summary = {
        pitch,
        food_note: `Питание по стандарту ${stars}★.`,
        beach_note: `Курорт ${hotelInput.city}.`,
        surroundings_note: `Расположение: ${hotelInput.city}, ${cMeta.name}.`,
        honest_cons: 'Уточняйте детали номеров перед бронью.',
      };
      const res = db.prepare(`
        INSERT OR IGNORE INTO hotels (
          slug, nuitee_hotel_id, name, country, country_code, region, city, stars, price_tier,
          base_price_night_rub, lat, lng, beach_surface, vibe_tags,
          food_score, beach_score, sea_distance_m, history_distance_km,
          kids_score, quiet_score, overall_score, final_score_10,
          tophotels_score, tripadvisor_score, google_score,
          tophotels_reviews_count, tripadvisor_reviews_count, google_reviews_count, total_reviews,
          agent_summary, image_url, full_description, needs_rescore, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        `${opts.country.toLowerCase()}-nu-${nh.id}`, nh.id, nh.name, cMeta.name, opts.country, cMeta.region,
        hotelInput.city, stars, stars >= 5 ? 'luxury' : 'premium', stars >= 5 ? 35000 : 21000,
        hotelInput.lat, hotelInput.lng, 'sand', JSON.stringify(['beach', 'family']),
        8.5, 8.5, 150, 5.0, 8.2, 8.2, final_score_10 ?? 8.5, final_score_10 ?? 8.5,
        th10, ta10, gg10,
        thR.reviews_count || 0, taR.reviews_count || 0, googleR.reviews_count || 0, total_reviews,
        JSON.stringify(summary), nh.main_photo || null, fullDesc, now
      );
      hotelId = Number(res.lastInsertRowid);
      inserted++;
    }

    db.prepare(`
      INSERT INTO hotel_source_sync (hotel_id, source, hotel_external_id, last_synced_at, sync_status)
      VALUES (?, 'nuitee', ?, ?, 'ok')
      ON CONFLICT(hotel_id, source) DO UPDATE SET
        hotel_external_id = excluded.hotel_external_id,
        last_synced_at = excluded.last_synced_at,
        sync_status = 'ok'
    `).run(hotelId, nh.id, now);

    const histIns = db.prepare('INSERT INTO hotel_ratings_history (hotel_id, source, score, reviews_count, source_url, status, error_message, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const r of [googleR, taR, thR]) {
      histIns.run(hotelId, r.source, r.score, r.reviews_count, r.source_url, r.status, r.error, now);
    }
    processed++;
  }

  console.log(`[Nuitée Sync] Finished -> processed: ${processed}, inserted: ${inserted}, updated: ${updated}, skippedFresh: ${skippedFresh}`);
}

main().catch((err) => {
  console.error('[Nuitée Sync] Fatal:', err);
  process.exit(1);
});

