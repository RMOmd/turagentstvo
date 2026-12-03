import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getClientIp } from '@/lib/client-ip';
import { checkRateLimit } from '@/lib/rate-limit';

type TargetLang = 'ru' | 'ro' | 'en';

const SECTION_HEADER_MAP: Record<string, Record<TargetLang, string>> = {
  'Об отеле:': { ru: 'Об отеле:', ro: 'Despre hotel:', en: 'About hotel:' },
  'Преимущества:': { ru: 'Преимущества:', ro: 'Avantaje:', en: 'Highlights:' },
  'Номера:': { ru: 'Номера:', ro: 'Camere:', en: 'Rooms:' },
  'Питание и рестораны:': { ru: 'Питание и рестораны:', ro: 'Mâncare și restaurante:', en: 'Dining & restaurants:' },
  'Инфраструктура и услуги:': { ru: 'Инфраструктура и услуги:', ro: 'Infrastructură și servicii:', en: 'Facilities & services:' },
  'Дополнительно:': { ru: 'Дополнительно:', ro: 'Suplimentar:', en: 'Additional info:' },
};

const hasCyrillic = (text: string) => /[а-яА-ЯёЁ]/.test(text);

function needsTranslation(text: string, lang: TargetLang): boolean {
  if (!text.trim()) return false;
  if (lang === 'ru') return !hasCyrillic(text);
  if (lang === 'en') return hasCyrillic(text);
  return true;
}

async function translateChunk(text: string, targetLang: TargetLang): Promise<string> {
  if (!text.trim()) return text;
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`Translate API returned ${res.status}`);
  }
  const data = (await res.json()) as [Array<[string, string]>, ...unknown[]];
  if (!Array.isArray(data?.[0])) return text;
  return data[0].map((part) => part?.[0] ?? '').join('');
}

async function translateLongText(text: string, targetLang: TargetLang): Promise<string> {
  if (!text.trim()) return text;

  const lines = text.split('\n');
  const outLines: string[] = new Array(lines.length);
  const toTranslateIndices: number[] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      outLines[i] = '';
    } else if (SECTION_HEADER_MAP[trimmed]) {
      outLines[i] = SECTION_HEADER_MAP[trimmed][targetLang];
    } else {
      toTranslateIndices.push(i);
    }
  }

  const batches: number[][] = [];
  let currentBatch: number[] = [];
  let currentLen = 0;

  for (const idx of toTranslateIndices) {
    const lineLen = lines[idx].length + 2;
    if (currentBatch.length > 0 && currentLen + lineLen > 1200) {
      batches.push(currentBatch);
      currentBatch = [];
      currentLen = 0;
    }
    currentBatch.push(idx);
    currentLen += lineLen;
  }
  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  await Promise.all(
    batches.map(async (batch) => {
      const joined = batch.map((idx) => lines[idx]).join('\n');
      const translated = await translateChunk(joined, targetLang);
      const splitTranslated = translated.split('\n');
      if (splitTranslated.length === batch.length) {
        for (let j = 0; j < batch.length; j++) {
          let line = splitTranslated[j].trim();
          if (lines[batch[j]].trim().startsWith('•') && !line.startsWith('•')) {
            line = `• ${line.replace(/^[-*]\s*/, '')}`;
          }
          outLines[batch[j]] = line;
        }
      } else {
        for (const idx of batch) {
          let line = (await translateChunk(lines[idx], targetLang)).trim();
          if (lines[idx].trim().startsWith('•') && !line.startsWith('•')) {
            line = `• ${line.replace(/^[-*]\s*/, '')}`;
          }
          outLines[idx] = line;
        }
      }
    }),
  );

  return outLines.join('\n');
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const rl = checkRateLimit(`translate:${getClientIp(req)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  try {
    const { id } = await context.params;
    const hotelId = Number(id);
    if (!Number.isInteger(hotelId) || hotelId <= 0) {
      return NextResponse.json({ error: 'Invalid hotel id' }, { status: 400 });
    }

    const body = (await req.json().catch(() => ({}))) as { lang?: string };
    const lang: TargetLang | null =
      body.lang === 'ru' || body.lang === 'ro' || body.lang === 'en' ? body.lang : null;
    if (!lang) {
      return NextResponse.json({ error: 'lang must be ru, ro or en' }, { status: 400 });
    }

    const db = getDb();
    const row = db
      .prepare(
        `SELECT id, agent_summary, full_description,
                full_description_ru, full_description_ro, full_description_en,
                pitch_ru, pitch_ro, pitch_en
         FROM hotels
         WHERE id = ? AND (is_closed IS NULL OR is_closed = 0) AND (status IS NULL OR status = 'published')`,
      )
      .get(hotelId) as Record<string, unknown> | undefined;

    if (!row) {
      return NextResponse.json({ error: 'Hotel not found' }, { status: 404 });
    }

    const cachedDesc = row[`full_description_${lang}`];
    const cachedPitch = row[`pitch_${lang}`];
    const baseDesc = row.full_description ? String(row.full_description) : '';
    const summary = JSON.parse(String(row.agent_summary || '{}')) as { pitch?: string };
    const basePitch = summary.pitch ? String(summary.pitch) : '';

    const skipPitch = !needsTranslation(basePitch, lang);
    const skipDesc = !needsTranslation(baseDesc, lang);

    if ((cachedDesc || skipDesc) && (cachedPitch || skipPitch)) {
      return NextResponse.json({
        pitch: cachedPitch ? String(cachedPitch) : basePitch,
        full_description: cachedDesc ? String(cachedDesc) : baseDesc,
        cached: true,
      });
    }

    const [translatedPitch, translatedDesc] = await Promise.all([
      cachedPitch
        ? Promise.resolve(String(cachedPitch))
        : skipPitch
          ? Promise.resolve(basePitch)
          : translateChunk(basePitch, lang),
      cachedDesc
        ? Promise.resolve(String(cachedDesc))
        : skipDesc
          ? Promise.resolve(baseDesc)
          : translateLongText(baseDesc, lang),
    ]);

    db.prepare(`UPDATE hotels SET pitch_${lang} = ?, full_description_${lang} = ? WHERE id = ?`).run(
      translatedPitch || null,
      translatedDesc || null,
      hotelId,
    );

    return NextResponse.json({
      pitch: translatedPitch,
      full_description: translatedDesc,
      cached: false,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Translation failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
