import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import { discoverHotelsByCountry } from '@/lib/sync/discover-hotels';

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi({ requireSuperadmin: true });
  if (auth.error) return auth.error;

  const body = (await req.json().catch(() => ({}))) as {
    countries?: string[];
    limit?: number;
  };

  const codes = body.countries?.length ? body.countries : ['TR', 'EG', 'TN', 'GR', 'CY'];
  const limit = body.limit ?? 15;
  const results = [];

  for (const code of codes) {
    try {
      const res = await discoverHotelsByCountry(code, limit);
      results.push({ code, ok: true, ...res });
    } catch (err) {
      results.push({ code, ok: false, error: String(err) });
    }
  }

  return NextResponse.json({ results });
}
