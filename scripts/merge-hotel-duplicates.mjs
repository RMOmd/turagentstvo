import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DB_PATH = path.join(process.cwd(), 'data', 'aeroroute.db');
const BACKUP_PATH = path.join(process.cwd(), 'data', `aeroroute.backup-merge-${Date.now()}.db`);

// Список точных пар дубликатов (mainId = основной отель, dupId = дубликат для слияния)
const DUPLICATE_PAIRS = [
  // 1. VIP-крылья Posh Club (SUNRISE Resorts)
  { mainId: 442, dupId: 566, cleanName: 'SUNRISE Montemare Resort - Grand Select', isVipWing: 'Posh Club' },
  { mainId: 373, dupId: 561, cleanName: 'SUNRISE Diamond Beach Resort - Grand Select', isVipWing: 'Posh Club' },
  { mainId: 389, dupId: 565, cleanName: 'SUNRISE Arabian Beach Resort - Grand Select', isVipWing: 'Posh Club' },
  { mainId: 367, dupId: 567, cleanName: 'SUNRISE Remal Beach Resort', isVipWing: 'Posh Club' },
  { mainId: 369, dupId: 568, cleanName: 'Sunrise White Hills Resort', isVipWing: 'Posh Club' },

  // 2. VIP-крылья других сетей
  { mainId: 433, dupId: 558, cleanName: 'Monte Carlo Sharm Resort & Spa', isVipWing: 'Royal Monte Carlo' },

  // 3. Дубликаты с постфиксами Adults Only / возрастными ограничениями
  { mainId: 450, dupId: 564, cleanName: 'Meraki Resort Sharm El Sheikh' },
  { mainId: 441, dupId: 513, cleanName: 'Ivy Cyrene Sharm Resort' },

  // 4. Повторные карточки JoinUP с суффиксами старых названий (ex. ...)
  { mainId: 400, dupId: 534, cleanName: 'Charmillion Club Resort' },
  { mainId: 445, dupId: 516, cleanName: 'Parrotel Beach Resort' },
  { mainId: 464, dupId: 506, cleanName: 'Queen Sharm Resort' },
  { mainId: 378, dupId: 515, cleanName: 'Sea Beach Edge by Rotana' },
  { mainId: 429, dupId: 552, cleanName: 'Jolie Ville Resort & Casino Sharm El Sheikh' },
  { mainId: 463, dupId: 624, cleanName: 'Sharm Holiday Resort Aqua Park' },

  // 5. Прямые полные дубликаты
  { mainId: 477, dupId: 11,  cleanName: 'Rixos Premium Seagate' }, // 477 имеет более полные данные JoinUP
  { mainId: 415, dupId: 510, cleanName: 'Amwaj Oyoun Resort & Casino' },
  { mainId: 121, dupId: 156, cleanName: 'Hôtel Diar Lemdina' },
];

async function main() {
  const isApply = process.argv.includes('--apply');
  console.log('='.repeat(70));
  console.log('🔄 СЛИЯНИЕ ДУБЛИКАТОВ И VIP-КРЫЛЬЕВ (Posh Club, ex-имена, повторные ID)');
  console.log('='.repeat(70));
  console.log(`Режим: ${isApply ? '🔴 ПРИМЕНЕНИЕ (--apply)' : '🟡 ТЕСТОВЫЙ ПРОГОН (--dry-run)'}\n`);

  const db = new DatabaseSync(DB_PATH);

  console.log(`Найдено пар для объединения: ${DUPLICATE_PAIRS.length}\n`);

  for (const pair of DUPLICATE_PAIRS) {
    const mainHotel = db.prepare('SELECT * FROM hotels WHERE id = ?').get(pair.mainId);
    const dupHotel = db.prepare('SELECT * FROM hotels WHERE id = ?').get(pair.dupId);

    if (!mainHotel) {
      console.warn(`[SKIP] Основной отель #${pair.mainId} не найден`);
      continue;
    }
    if (!dupHotel) {
      console.warn(`[SKIP] Дубль #${pair.dupId} уже отсутствует`);
      continue;
    }

    console.log(`[ОБЪЕДИНЕНИЕ] "${pair.cleanName}"`);
    console.log(`  ├── Основной: #${mainHotel.id} "${mainHotel.name}" (${mainHotel.country}, ${mainHotel.city})`);
    console.log(`  └── Дубль:    #${dupHotel.id} "${dupHotel.name}" (${dupHotel.country}, ${dupHotel.city})`);
    if (pair.isVipWing) {
      console.log(`      ✨ Будет добавлена метка VIP-концепции: "${pair.isVipWing}"`);
    }

    if (isApply) {
      // 1. Перенос оценок, если в основном отсутствуют
      const newTh = mainHotel.tophotels_score ?? dupHotel.tophotels_score;
      const newTa = mainHotel.tripadvisor_score ?? dupHotel.tripadvisor_score;
      const newGm = mainHotel.google_score ?? dupHotel.google_score;
      const newImg = mainHotel.image_url || dupHotel.image_url;

      // 2. Добавление VIP тега
      let tags = [];
      try {
        tags = JSON.parse(mainHotel.vibe_tags || '[]');
      } catch {}
      if (pair.isVipWing && !tags.includes('vip_wing')) {
        tags.push('vip_wing');
      }

      // 3. Обновляем основной отель
      db.prepare(`
        UPDATE hotels SET
          name = ?,
          tophotels_score = ?,
          tripadvisor_score = ?,
          google_score = ?,
          image_url = ?,
          vibe_tags = ?,
          updated_at = datetime('now')
        WHERE id = ?
      `).run(pair.cleanName, newTh, newTa, newGm, newImg, JSON.stringify(tags), pair.mainId);

      // 4. Переносим привязки hotel_source_sync (JoinUP, TripAdvisor и др.)
      const dupSyncs = db.prepare('SELECT * FROM hotel_source_sync WHERE hotel_id = ?').all(pair.dupId);
      for (const s of dupSyncs) {
        db.prepare(`
          INSERT INTO hotel_source_sync (hotel_id, source, hotel_external_id, source_url, last_synced_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(hotel_id, source) DO UPDATE SET
            hotel_external_id = COALESCE(excluded.hotel_external_id, hotel_source_sync.hotel_external_id),
            source_url = COALESCE(excluded.source_url, hotel_source_sync.source_url)
        `).run(pair.mainId, s.source, s.hotel_external_id, s.source_url, s.last_synced_at);
      }

      // 5. Переносим отзывы, если вдруг были
      db.prepare('UPDATE hotel_reviews SET hotel_id = ? WHERE hotel_id = ?').run(pair.mainId, pair.dupId);
      db.prepare('UPDATE hotel_ratings_history SET hotel_id = ? WHERE hotel_id = ?').run(pair.mainId, pair.dupId);

      // 6. Удаляем дубликат
      db.prepare('DELETE FROM hotel_source_sync WHERE hotel_id = ?').run(pair.dupId);
      db.prepare('DELETE FROM hotels WHERE id = ?').run(pair.dupId);
      console.log(`      ✅ Успешно объединены в #${pair.mainId}, дубль #${pair.dupId} удалён.`);
    }
  }

  if (!isApply) {
    console.log('\n' + '='.repeat(70));
    console.log('⚠️ Это был тестовый прогон. База данных НЕ изменялась.');
    console.log('Чтобы реально применить слияние, запустите:');
    console.log('  node scripts/merge-hotel-duplicates.mjs --apply');
    console.log('='.repeat(70));
  } else {
    const totalNow = db.prepare('SELECT count(*) as c FROM hotels').get();
    console.log('\n' + '='.repeat(70));
    console.log(`🏁 СЛИЯНИЕ ЗАВЕРШЕНО! Отелей в базе: ${totalNow.c}`);
    console.log('='.repeat(70));
  }
}

main().catch((err) => {
  console.error('Ошибка объединения:', err);
  process.exit(1);
});
