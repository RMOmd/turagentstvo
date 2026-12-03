import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { GoogleGenAI } from '@google/genai';

function loadEnv() {
  const env = { ...process.env };
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#') || !t.includes('=')) continue;
      const idx = t.indexOf('=');
      const k = t.slice(0, idx).trim();
      const v = t.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (!env[k]) env[k] = v;
    }
  }
  return env;
}

const ENTITY_MAP = {
  amp: '&',
  nbsp: ' ',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  ndash: '–',
  mdash: '—',
  laquo: '«',
  raquo: '»',
  hellip: '...',
};

function cleanText(input) {
  if (!input) return '';
  let text = String(input).replace(/<[^>]+>/g, ' ');
  for (let pass = 0; pass < 2; pass++) {
    text = text
      .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&([a-z]+);/gi, (full, name) => ENTITY_MAP[name.toLowerCase()] ?? full);
  }
  return text.replace(/[ \t]+/g, ' ').trim();
}

const hasCyrillic = (text) => /[а-яА-ЯёЁ]/.test(text);

function needsTranslation(text, lang) {
  if (!text?.trim()) return false;
  if (lang === 'ru') return !hasCyrillic(text);
  if (lang === 'en') return hasCyrillic(text);
  return true;
}

const args = process.argv.slice(2);
const limitArg = args.find((a) => a.startsWith('--limit='));
const delayArg = args.find((a) => a.startsWith('--delay='));
const limit = Math.max(1, Number(limitArg?.split('=')[1] || 20));
const delayMs = Math.max(200, Number(delayArg?.split('=')[1] || 1000));

const env = loadEnv();
const apiKey = (env.GEMINI_API_KEY || '').trim();
if (!apiKey) {
  console.error('[translate-catalog] GEMINI_API_KEY не задан. Перевод через Gemini невозможен.');
  process.exit(1);
}

const configuredDbPath = (env.DB_PATH || '').trim();
const dbPath = configuredDbPath
  ? path.isAbsolute(configuredDbPath)
    ? configuredDbPath
    : path.resolve(process.cwd(), configuredDbPath)
  : path.join(process.cwd(), 'data', 'aeroroute.db');

if (!fs.existsSync(dbPath)) {
  console.error(`[translate-catalog] DB not found: ${dbPath}`);
  process.exit(1);
}

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 5000;');

const rows = db
  .prepare(
    `SELECT id, name, agent_summary, full_description,
            pitch_ru, pitch_ro, pitch_en,
            full_description_ru, full_description_ro, full_description_en,
            needs_translation
     FROM hotels
     WHERE (is_closed IS NULL OR is_closed = 0)
       AND (
         needs_translation = 1
         OR pitch_ru IS NULL OR pitch_ro IS NULL OR pitch_en IS NULL
         OR (full_description IS NOT NULL AND (full_description_ru IS NULL OR full_description_ro IS NULL OR full_description_en IS NULL))
       )
     ORDER BY needs_translation DESC, id ASC
     LIMIT ?`
  )
  .all(limit);

if (rows.length === 0) {
  console.log('[translate-catalog] Все переводы уже актуальны.');
  process.exit(0);
}

const ai = new GoogleGenAI({ apiKey });
const model = env.GEMINI_MODEL || 'gemini-2.5-flash';

async function translateHotelFields(hotelName, pitch, desc) {
  const prompt = [
    `You translate hotel catalog texts into Russian (ru), Romanian (ro), and English (en).`,
    `Preserve bullet lines ("• ...") and section line breaks in descriptions. Return STRICT JSON only with keys:`,
    `{"pitch_ru":string,"pitch_ro":string,"pitch_en":string,"full_description_ru":string,"full_description_ro":string,"full_description_en":string}`,
    `Hotel: ${hotelName}`,
    `Source pitch: ${pitch || ''}`,
    `Source description: ${desc || ''}`,
  ].join('\n');

  const response = await ai.models.generateContent({
    model,
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    config: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      abortSignal: AbortSignal.timeout(25_000),
    },
  });

  const rawText = (response.text || '').trim();
  return JSON.parse(rawText);
}

let updated = 0;
let failed = 0;

for (let i = 0; i < rows.length; i++) {
  const row = rows[i];
  const summary = JSON.parse(String(row.agent_summary || '{}'));
  const basePitch = cleanText(summary.pitch || '');
  const baseDesc = cleanText(row.full_description || '');

  try {
    const tx = await translateHotelFields(row.name, basePitch, baseDesc);
    const pitchRu = row.pitch_ru || (needsTranslation(basePitch, 'ru') ? cleanText(tx.pitch_ru) : basePitch);
    const pitchRo = row.pitch_ro || cleanText(tx.pitch_ro) || basePitch;
    const pitchEn = row.pitch_en || (needsTranslation(basePitch, 'en') ? cleanText(tx.pitch_en) : basePitch);

    const descRu = row.full_description_ru || (baseDesc ? (needsTranslation(baseDesc, 'ru') ? cleanText(tx.full_description_ru) : baseDesc) : null);
    const descRo = row.full_description_ro || (baseDesc ? cleanText(tx.full_description_ro) || baseDesc : null);
    const descEn = row.full_description_en || (baseDesc ? (needsTranslation(baseDesc, 'en') ? cleanText(tx.full_description_en) : baseDesc) : null);

    db.prepare(
      `UPDATE hotels
       SET pitch_ru = ?, pitch_ro = ?, pitch_en = ?,
           full_description_ru = ?, full_description_ro = ?, full_description_en = ?,
           needs_translation = 0
       WHERE id = ?`
    ).run(pitchRu, pitchRo, pitchEn, descRu, descRo, descEn, row.id);

    updated++;
    console.log(`[translate-catalog] (${i + 1}/${rows.length}) #${row.id} ${row.name} — OK`);
  } catch (err) {
    failed++;
    console.error(`[translate-catalog] (${i + 1}/${rows.length}) #${row.id} ${row.name} — ERROR:`, err instanceof Error ? err.message : String(err));
  }

  if (i < rows.length - 1) {
    await new Promise((r) => setTimeout(r, delayMs));
  }
}

console.log(JSON.stringify({ processed: rows.length, updated, failed }, null, 2));
