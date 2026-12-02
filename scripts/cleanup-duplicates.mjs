import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DB_PATH = path.join(process.cwd(), 'data', 'aeroroute.db');
const BACKUP_PATH = path.join(process.cwd(), 'data', `aeroroute.backup-${Date.now()}.db`);

async function main() {
  const isApply = process.argv.includes('--apply');
  console.log('='.repeat(70));
  console.log('🧹 ОЧИСТКА БАЗЫ ОТ ФАНТОМНЫХ ДУБЛИКАТОВ OSM');
  console.log('='.repeat(70));
  console.log(`Режим: ${isApply ? '🔴 ПРИМЕНЕНИЕ ИЗМЕНЕНИЙ (--apply)' : '🟡 ТЕСТОВЫЙ ПРОГОН (--dry-run)'}\n`);

  const db = new DatabaseSync(DB_PATH);

  // 1. Находим фантомные дубликаты Крита (Греция), ошибочно вставленные в другие страны
  const cretanPhantoms = db.prepare(`
    SELECT id, slug, name, country, city, lat, lng
    FROM hotels
    WHERE country != 'Греция' AND lat BETWEEN 34.5 AND 36.5 AND lng BETWEEN 23.0 AND 27.0
    ORDER BY name ASC, country ASC
  `).all();

  // 2. Находим фантомные дубликаты Хаммамета (Тунис), ошибочно вставленные в Египет и Турцию
  const hammametPhantoms = db.prepare(`
    SELECT id, slug, name, country, city, lat, lng
    FROM hotels
    WHERE country != 'Тунис' AND lat BETWEEN 36.0 AND 37.0 AND lng BETWEEN 10.0 AND 11.5
    ORDER BY name ASC, country ASC
  `).all();

  const allPhantoms = [...cretanPhantoms, ...hammametPhantoms];
  const phantomIds = allPhantoms.map((h) => h.id);

  console.log(`Обнаружено фантомных дублей: ${allPhantoms.length}`);
  console.log(`  - Отелей Крита (Греция), скопированных в Кипр/Египет/Турцию/Тунис: ${cretanPhantoms.length}`);
  console.log(`  - Отелей Хаммамета (Тунис), скопированных в Египет/Турцию:          ${hammametPhantoms.length}`);

  console.log('\nПримеры обнаруженных фантомов:');
  for (const h of allPhantoms.slice(0, 10)) {
    console.log(`  • #${h.id} "${h.name}" -> ${h.country} (${h.city}) [GPS: ${h.lat.toFixed(4)}, ${h.lng.toFixed(4)}]`);
  }
  if (allPhantoms.length > 10) {
    console.log(`  ... и ещё ${allPhantoms.length - 10} отелей`);
  }

  if (!isApply) {
    console.log('\n' + '='.repeat(70));
    console.log('⚠️ Это был тестовый прогон. База данных НЕ изменялась.');
    console.log('Чтобы реально удалить эти фантомы, запустите:');
    console.log('  node scripts/cleanup-duplicates.mjs --apply');
    console.log('='.repeat(70));
    return;
  }

  // Backup DB first
  console.log(`\n📦 Создание резервной копии базы в ${path.basename(BACKUP_PATH)}...`);
  fs.copyFileSync(DB_PATH, BACKUP_PATH);
  console.log('✅ Резервная копия успешно создана.');

  // Delete dependencies and phantoms
  console.log('\n🗑️ Удаление связей и фантомных записей...');
  db.exec('PRAGMA foreign_keys = ON;');

  const idList = phantomIds.join(',');
  db.exec(`DELETE FROM hotel_ratings_history WHERE hotel_id IN (${idList});`);
  db.exec(`DELETE FROM hotel_source_sync WHERE hotel_id IN (${idList});`);
  db.exec(`DELETE FROM hotel_reviews WHERE hotel_id IN (${idList});`);
  db.exec(`DELETE FROM hotels WHERE id IN (${idList});`);

  // Уточняем город для настоящих отелей Крита в Греции
  db.exec(`
    UPDATE hotels
    SET city = 'Крит'
    WHERE country = 'Греция' AND city = 'Афины' AND lat BETWEEN 34.5 AND 36.5 AND lng BETWEEN 23.0 AND 27.0;
  `);

  const remaining = db.prepare('SELECT count(*) as c FROM hotels').get();
  const rated = db.prepare(`
    SELECT count(*) as c FROM hotels
    WHERE google_score IS NOT NULL OR tophotels_score IS NOT NULL OR tripadvisor_score IS NOT NULL
  `).get();

  const pct = Math.round((rated.c / remaining.c) * 100);

  console.log('\n' + '='.repeat(70));
  console.log('🎉 ОЧИСТКА УСПЕШНО ЗАВЕРШЕНА!');
  console.log('='.repeat(70));
  console.log(`Удалено фантомных дубликатов: ${allPhantoms.length}`);
  console.log(`Осталось реальных отелей:    ${remaining.c}`);
  console.log(`Из них с оценками:           ${rated.c} (${pct}%)`);
  console.log(`Осталось без оценок:         ${remaining.c - rated.c}`);
  console.log('='.repeat(70));
}

main().catch((err) => {
  console.error('Ошибка очистки:', err);
  process.exit(1);
});
