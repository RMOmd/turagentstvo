import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(path.join(process.cwd(), 'data', 'aeroroute.db'));

const total = db.prepare('SELECT count(id) as c FROM hotels').get().c;
const withTop = db.prepare('SELECT count(id) as c FROM hotels WHERE tophotels_score IS NOT NULL').get().c;
const withTa = db.prepare('SELECT count(id) as c FROM hotels WHERE tripadvisor_score IS NOT NULL').get().c;
const withGoogle = db.prepare('SELECT count(id) as c FROM hotels WHERE google_score IS NOT NULL').get().c;
const withAllThree = db.prepare('SELECT count(id) as c FROM hotels WHERE tophotels_score IS NOT NULL AND tripadvisor_score IS NOT NULL AND google_score IS NOT NULL').get().c;
const withoutAny = db.prepare('SELECT count(id) as c FROM hotels WHERE tophotels_score IS NULL AND tripadvisor_score IS NULL AND google_score IS NULL').get().c;
const withAny = total - withoutAny;
const pct = Math.round((withAny / total) * 100);

console.log('\n======================================================');
console.log(`       СТАТУС ПОКРЫТИЯ РЕЙТИНГАМИ: ${pct}% (${withAny}/${total})`);
console.log('======================================================');
console.log(`• Всего в каталоге:        ${total}`);
console.log(`• С хотя бы 1 оценкой:     ${withAny} (${pct}%)`);
console.log(`• Полностью БЕЗ оценок:    ${withoutAny} (${100 - pct}%)`);
console.log('------------------------------------------------------');
console.log(`  - TopHotels:             ${withTop} отелей`);
console.log(`  - Google Maps:           ${withGoogle} отелей`);
console.log(`  - TripAdvisor:           ${withTa} отелей`);
console.log(`  - Все 3 источника:       ${withAllThree} отелей`);
console.log('======================================================\n');

console.log('1. ПО КАТЕГОРИИ ЗВЁЗД:');
console.log('Категория    Всего   С оценкой   Без оценок   % готовности');
console.log('----------------------------------------------------------');
const byStars = db.prepare(`
  SELECT stars,
         count(id) as total,
         count(CASE WHEN tophotels_score IS NOT NULL OR tripadvisor_score IS NOT NULL OR google_score IS NOT NULL THEN 1 END) as covered,
         count(CASE WHEN tophotels_score IS NULL AND tripadvisor_score IS NULL AND google_score IS NULL THEN 1 END) as missing
  FROM hotels
  GROUP BY stars
  ORDER BY stars DESC
`).all();
for (const s of byStars) {
  const readyPct = Math.round((s.covered / s.total) * 100);
  console.log(`${(`${s.stars} ★`).padEnd(12, ' ')} ${String(s.total).padStart(5, ' ')} ${String(s.covered).padStart(9, ' ')} ${String(s.missing).padStart(11, ' ')}  ${`${readyPct}%`.padStart(11, ' ')}`);
}

console.log('\n2. ПО ЦЕНОВОМУ СЕГМЕНТУ (Типу отдыха):');
console.log('Сегмент      Всего   С оценкой   Без оценок   % готовности');
console.log('----------------------------------------------------------');
const byTier = db.prepare(`
  SELECT price_tier,
         count(id) as total,
         count(CASE WHEN tophotels_score IS NOT NULL OR tripadvisor_score IS NOT NULL OR google_score IS NOT NULL THEN 1 END) as covered,
         count(CASE WHEN tophotels_score IS NULL AND tripadvisor_score IS NULL AND google_score IS NULL THEN 1 END) as missing
  FROM hotels
  GROUP BY price_tier
  ORDER BY total DESC
`).all();
for (const t of byTier) {
  const readyPct = Math.round((t.covered / t.total) * 100);
  const name = t.price_tier === 'luxury' ? 'Luxury (5★)' : t.price_tier === 'premium' ? 'Premium (4★)' : 'Standard (3★)';
  console.log(`${name.padEnd(12, ' ')} ${String(t.total).padStart(5, ' ')} ${String(t.covered).padStart(9, ' ')} ${String(t.missing).padStart(11, ' ')}  ${`${readyPct}%`.padStart(11, ' ')}`);
}

console.log('\n3. ПО РЕГИОНАМ:');
console.log('Регион       Всего   С оценкой   Без оценок   % готовности');
console.log('----------------------------------------------------------');
const byRegion = db.prepare(`
  SELECT region,
         count(id) as total,
         count(CASE WHEN tophotels_score IS NOT NULL OR tripadvisor_score IS NOT NULL OR google_score IS NOT NULL THEN 1 END) as covered,
         count(CASE WHEN tophotels_score IS NULL AND tripadvisor_score IS NULL AND google_score IS NULL THEN 1 END) as missing
  FROM hotels
  GROUP BY region
  ORDER BY total DESC
`).all();
for (const r of byRegion) {
  const readyPct = Math.round((r.covered / r.total) * 100);
  const name = r.region === 'Africa' ? 'Африка' : r.region === 'Europe' ? 'Европа' : r.region === 'Asia' ? 'Азия' : r.region === 'Middle East' ? 'Бл. Восток' : 'Америка';
  console.log(`${name.padEnd(12, ' ')} ${String(r.total).padStart(5, ' ')} ${String(r.covered).padStart(9, ' ')} ${String(r.missing).padStart(11, ' ')}  ${`${readyPct}%`.padStart(11, ' ')}`);
}

console.log('==========================================================\n');
