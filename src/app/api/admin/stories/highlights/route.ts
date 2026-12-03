import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import {
  checkStoryPermission,
  createHighlightV2,
  getStoriesModuleSettings,
  HighlightInput,
  listHighlightsV2,
  reorderHighlightsV2,
} from '@/lib/stories-v2-repo';
import type { HighlightStatus } from '@/types/stories';

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const status = (req.nextUrl.searchParams.get('status') as HighlightStatus | 'all' | null) ?? undefined;
  const highlights = await listHighlightsV2({ status });
  return NextResponse.json(
    { highlights, count: highlights.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const body = (await req.json().catch(() => null)) as HighlightInput | null;
  if (!body || !body.title?.ru?.trim()) {
    return NextResponse.json({ error: 'Обязательно название подборки на русском (title.ru)' }, { status: 400 });
  }

  if (body.status === 'published') {
    const perm = checkStoryPermission(auth.admin.role, 'publish', await getStoriesModuleSettings());
    if (!perm.allowed) {
      return NextResponse.json({ error: perm.reason }, { status: 403 });
    }
  }

  const highlight = await createHighlightV2(
    { ...body, cover_url: body.cover_url || '' },
    auth.admin.id
  );
  return NextResponse.json({ highlight }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const body = (await req.json().catch(() => null)) as { orderedIds?: number[] } | null;
  if (!body || !Array.isArray(body.orderedIds)) {
    return NextResponse.json({ error: 'Требуется массив orderedIds' }, { status: 400 });
  }

  const highlights = await reorderHighlightsV2(body.orderedIds.map(Number), auth.admin.id);
  return NextResponse.json({ highlights }, { headers: { 'Cache-Control': 'no-store' } });
}
