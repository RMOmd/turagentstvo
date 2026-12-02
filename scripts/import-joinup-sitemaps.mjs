import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { scrapeAndUpsertJoinUpHotel } from '../src/lib/sync/parsers/joinup.js';

const SITEMAPS = [
  'https://joinup.md/generated/sitemaps/md/sitemap-hotels_1.xml',
  'https://joinup.md/generated/sitemaps/md/sitemap-hotels_2.xml',
  'https://joinup.md/generated/sitemaps/md/sitemap-hotels_3.xml',
  'https://joinup.md/generated/sitemaps/md/sitemap-hotels_4.xml',
];

async function fetchSitemapIds(url) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return [];
    const text = await res.text();
    return [...new Set([...text.matchAll(/\/hotel\/(\d+)/g)].map((m) => m[1]))];
  } catch {
    return [];
  }
}

async function main() {
  const db = new DatabaseSync(path.join(process.cwd(), 'data', 'aeroroute.db'));
  const existingIds = new Set(
    db
      .prepare("SELECT hotel_external_id FROM hotel_source_sync WHERE source = 'joinup'")
      .all()
      .map((r) => String(r.hotel_external_id)),
  );

  console.log(`[JoinUP Importer] Existing JoinUP hotels in DB: ${existingIds.size}`);

  const targetLimit = parseInt(process.argv[2] || '100', 10);
  console.log(`[JoinUP Importer] Target new hotels to import: ${targetLimit}`);

  const candidateIds = [];
  for (const sitemapUrl of SITEMAPS) {
    if (candidateIds.length >= targetLimit) break;
    const ids = await fetchSitemapIds(sitemapUrl);
    for (const id of ids) {
      if (!existingIds.has(id) && !candidateIds.includes(id)) {
        candidateIds.push(id);
        if (candidateIds.length >= targetLimit) break;
      }
    }
  }

  console.log(`[JoinUP Importer] Collected ${candidateIds.length} new hotel candidate IDs`);

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let errors = 0;

  for (let i = 0; i < candidateIds.length; i++) {
    const id = candidateIds[i];
    try {
      const res = await scrapeAndUpsertJoinUpHotel(id);
      if (res.action === 'inserted') {
        inserted++;
        console.log(`[${i + 1}/${candidateIds.length}] [NEW] ${res.name} (${res.country})`);
      } else if (res.action === 'updated') {
        updated++;
        console.log(`[${i + 1}/${candidateIds.length}] [UPDATE] ${res.name} (${res.country})`);
      } else {
        skipped++;
      }
    } catch (err) {
      errors++;
      if (errors <= 10) {
        console.warn(`[${i + 1}/${candidateIds.length}] [ERR] ID ${id}: ${err.message}`);
      }
    }

    await new Promise((r) => setTimeout(r, 250));
  }

  const finalTotal = db.prepare('SELECT count(id) as count FROM hotels').get().count;
  const finalJoinUp = db.prepare("SELECT count(hotel_id) as count FROM hotel_source_sync WHERE source = 'joinup'").get().count;

  console.log(`\n[JoinUP Importer Done] Inserted: ${inserted}, Updated: ${updated}, Skipped: ${skipped}, Errors: ${errors}`);
  console.log(`[Database State] Total hotels now: ${finalTotal}, Total JoinUP synced: ${finalJoinUp}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
