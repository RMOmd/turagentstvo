import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import { scrapeAndUpsertJoinUpHotel } from '@/lib/sync/parsers/joinup';

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi({ requireSuperadmin: true });
  if (auth.error) return auth.error;

  const body = (await req.json().catch(() => ({}))) as { ids?: string[] };
  let ids = body.ids ?? [];

  if (ids.length === 0) {
    const html = await (
      await fetch('https://joinup.md/ru', {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(15_000),
      })
    ).text();
    ids = [...new Set([...html.matchAll(/\/ru\/hotel\/(\d+)/g)].map((m) => m[1]))];
  }

  const results = [];
  for (const id of ids) {
    try {
      const r = await scrapeAndUpsertJoinUpHotel(id);
      results.push({ id, ok: true, ...r });
    } catch (err) {
      results.push({ id, ok: false, error: String(err) });
    }
  }

  return NextResponse.json({ total: results.length, results });
}
