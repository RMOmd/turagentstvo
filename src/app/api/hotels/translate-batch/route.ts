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
 * Возвращает переводы коротких питчей из кэша БД; недостающие помечает флагом needs_translation = 1
 * для офлайн-обработки скриптом scripts/translate-catalog.mjs.
 */
export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`translate:${getClientIp(req)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { ids?: unknown; lang?: string };
    const lang: TargetLang | null =
      body.lang === 'ru' || body.lang === 'ro' || body.lang === 'en' ? body.lang : null;
    if (!lang) {
      return NextResponse.json({ error: 'lang must be ru, ro or en' }, { status: 400 });
    }

    const ids = Array.isArray(body.ids)
      ? Array.from(new Set(body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))).slice(0, 30)
      : [];
    if (ids.length === 0) {
      return NextResponse.json({ translations: {}, queued: 0 });
    }

    const db = getDb();
    const placeholders = ids.map(() => '?').join(',');
    const col = `pitch_${lang}`;
    const rows = db
      .prepare(
        `SELECT id, agent_summary, ${col} as cached_pitch
         FROM hotels
         WHERE id IN (${placeholders}) AND (is_closed IS NULL OR is_closed = 0) AND (status IS NULL OR status = 'published')`
      )
      .all(...ids) as Array<{ id: number; agent_summary: string; cached_pitch: string | null }>;

    const translations: Record<number, string> = {};
    const missingIds: number[] = [];

    for (const row of rows) {
      if (row.cached_pitch) {
        translations[row.id] = row.cached_pitch;
        continue;
      }
      const summary = JSON.parse(row.agent_summary || '{}') as { pitch?: string };
      const pitch = summary.pitch?.trim() || '';
      if (!pitch) continue;
      translations[row.id] = pitch;
      if (needsTranslation(pitch, lang)) {
        missingIds.push(row.id);
      }
    }

    if (missingIds.length > 0) {
      const mPlaceholders = missingIds.map(() => '?').join(',');
      db.prepare(`UPDATE hotels SET needs_translation = 1 WHERE id IN (${mPlaceholders})`).run(...missingIds);
    }

    return NextResponse.json({ translations, queued: missingIds.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Batch translation lookup failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
