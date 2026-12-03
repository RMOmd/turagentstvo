import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import { getNuiteeConfig, pingNuiteeMcp, syncHotelsFromNuitee } from '@/lib/nuitee/client';
import { getDb } from '@/lib/db';

export async function GET() {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const cfg = getNuiteeConfig();
  const mcp = await pingNuiteeMcp();
  const db = getDb();
  const counts = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM hotels WHERE is_closed IS NULL OR is_closed = 0) as active_hotels,
         (SELECT COUNT(*) FROM hotels WHERE nuitee_hotel_id IS NOT NULL) as nuitee_hotels,
         (SELECT COUNT(*) FROM city_events) as city_events`
    )
    .get() as { active_hotels: number; nuitee_hotels: number; city_events: number };

  return NextResponse.json({
    nuitee_api_configured: Boolean(cfg.apiKey),
    nuitee_mcp_url: cfg.mcpUrl || null,
    nuitee_mcp_status: mcp,
    counts,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi({ requireSuperadmin: true });
  if (auth.error) return auth.error;

  const body = (await req.json().catch(() => ({}))) as {
    countryCode?: string;
    city?: string;
    limit?: number;
    staleDays?: number;
    dryRun?: boolean;
  };

  const report = await syncHotelsFromNuitee({
    countryCode: body.countryCode || 'ES',
    city: body.city,
    limit: body.limit ?? 5,
    staleDays: body.staleDays ?? 7,
    dryRun: Boolean(body.dryRun),
  });

  return NextResponse.json(report);
}
