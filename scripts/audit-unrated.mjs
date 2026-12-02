import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(path.join(process.cwd(), 'data', 'aeroroute.db'));

const unrated = db
  .prepare(
    `SELECT id, name, city, country, stars
     FROM hotels
     WHERE needs_rescore = 1
        OR (tophotels_score IS NULL AND tripadvisor_score IS NULL AND google_score IS NULL)
     ORDER BY country ASC, stars DESC, id ASC`,
  )
  .all();

console.log('\n======================================================');
console.log(`   СПИСОК ОТОБРАННЫХ НА ПЕРЕПРОВЕРКУ: ${unrated.length} отелей`);
console.log('======================================================\n');

if (unrated.length === 0) {
  console.log('Поздравляем! Отелей без рейтинга не осталось.\n');
  process.exit(0);
}

const byCountry = new Map();
for (const h of unrated) {
  if (!byCountry.has(h.country)) byCountry.set(h.country, []);
  byCountry.get(h.country).push(h);
}

for (const [country, list] of byCountry.entries()) {
  console.log(`\n📍 ${country.toUpperCase()} (${list.length} отелей):`);
  console.log('------------------------------------------------------');
  for (const h of list) {
    const q = `${h.name} ${h.city}`.trim();
    const gUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
    const taUrl = `https://www.google.com/search?q=${encodeURIComponent(`tripadvisor ${q}`)}`;
    console.log(`• [ID ${h.id}] ${h.name} (${h.stars}★, ${h.city})`);
    console.log(`    Google:      ${gUrl}`);
    console.log(`    TripAdvisor: ${taUrl}`);
  }
}

console.log('\n======================================================');
console.log(`Всего на перепроверку: ${unrated.length} отелей.`);
console.log('Чтобы автоматически спарсить следующую пачку:');
console.log('  node scripts/enrich-google-maps.mjs 50\n');
