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

async function translateText(text: string, targetLang: TargetLang): Promise<string> {
  if (!text.trim()) return text;
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Translate API ${res.status}`);
  const data = (await res.json()) as [Array<[string, string]>, ...unknown[]];
  if (!Array.isArray(data?.[0])) return text;
  return data[0].map((part) => part?.[0] ?? '').join('');
}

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
      return NextResponse.json({ translations: {} });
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
    const toTranslate: Array<{ id: number; pitch: string }> = [];

    for (const row of rows) {
      if (row.cached_pitch) {
        translations[row.id] = row.cached_pitch;
        continue;
      }
      const summary = JSON.parse(row.agent_summary || '{}') as { pitch?: string };
      const pitch = summary.pitch?.trim() || '';
      if (!pitch) continue;
      if (!needsTranslation(pitch, lang)) {
        translations[row.id] = pitch;
      } else {
        toTranslate.push({ id: row.id, pitch });
      }
    }

    if (toTranslate.length > 0) {
      const updateStmt = db.prepare(`UPDATE hotels SET ${col} = ? WHERE id = ?`);
      await Promise.all(
        toTranslate.map(async ({ id, pitch }) => {
          try {
            const translated = await translateText(pitch, lang);
            translations[id] = translated;
            updateStmt.run(translated, id);
          } catch {
            // Skip failed item without breaking the batch
          }
        }),
      );
    }

    return NextResponse.json({ translations });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Batch translation failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
