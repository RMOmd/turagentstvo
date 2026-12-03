import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import { getStoriesAnalyticsReport } from '@/lib/stories-v2-repo';

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const daysRaw = Number(req.nextUrl.searchParams.get('days') ?? 30);
  const days = Number.isFinite(daysRaw) ? daysRaw : 30;
  const report = await getStoriesAnalyticsReport(days);

  return NextResponse.json(report, { headers: { 'Cache-Control': 'no-store' } });
}
