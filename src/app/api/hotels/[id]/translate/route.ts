import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getClientIp } from '@/lib/client-ip';
import { checkRateLimit } from '@/lib/rate-limit';

type TargetLang = 'ru' | 'ro' | 'en';

const hasCyrillic = (text: string) => /[а-яА-ЯёЁ]/.test(text);

function needsTranslation(text: string, lang: TargetLang): boolean {
  if (!text.trim()) return false;
  if (lang === 'ru') return !hasCyrillic(text);
  if (lang === 'en') return hasCyrillic(text);
  return true;
}

/**
 * Читает переводы исключительно из кэша БД. При отсутствии перевода ставит отель
 * в очередь фонового перевода через Gemini (needs_translation = 1) без внешних HTTP-запросов.
 */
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

    const cachedDesc = row[`full_description_${lang}`] ? String(row[`full_description_${lang}`]) : '';
    const cachedPitch = row[`pitch_${lang}`] ? String(row[`pitch_${lang}`]) : '';
    const baseDesc = row.full_description ? String(row.full_description) : '';
    const summary = JSON.parse(String(row.agent_summary || '{}')) as { pitch?: string };
    const basePitch = summary.pitch ? String(summary.pitch) : '';

    const missingPitch = !cachedPitch && needsTranslation(basePitch, lang);
    const missingDesc = !cachedDesc && needsTranslation(baseDesc, lang);

    if (missingPitch || missingDesc) {
      db.prepare('UPDATE hotels SET needs_translation = 1 WHERE id = ?').run(hotelId);
      return NextResponse.json({
        pitch: cachedPitch || basePitch,
        full_description: cachedDesc || baseDesc,
        cached: false,
        queued: true,
      });
    }

    return NextResponse.json({
      pitch: cachedPitch || basePitch,
      full_description: cachedDesc || baseDesc,
      cached: true,
      queued: false,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Translation cache lookup failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
