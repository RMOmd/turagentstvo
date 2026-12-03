import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import {
  checkStoryPermission,
  createStoryV2,
  getStoriesModuleSettings,
  listStoriesV2,
  StoryItemInput,
} from '@/lib/stories-v2-repo';
import type { StoryContentType, StoryMediaType, StoryStatus } from '@/types/stories';

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const sp = req.nextUrl.searchParams;
  const hlRaw = sp.get('highlight_id');
  const colRaw = sp.get('collection_id');
  const feedRaw = sp.get('in_active_feed');

  const stories = await listStoriesV2({
    status: (sp.get('status') as StoryStatus | 'all' | null) ?? undefined,
    content_type: (sp.get('content_type') as StoryContentType | 'all' | null) ?? undefined,
    media_type: (sp.get('media_type') as StoryMediaType | 'all' | null) ?? undefined,
    highlight_id: hlRaw ? Number(hlRaw) : undefined,
    collection_id: colRaw ? Number(colRaw) : undefined,
    in_active_feed: feedRaw === '1' || feedRaw === 'true' ? true : feedRaw === '0' || feedRaw === 'false' ? false : undefined,
    country_code: sp.get('country_code') ?? undefined,
    search: sp.get('search') ?? undefined,
  });

  return NextResponse.json(
    { stories, count: stories.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const body = (await req.json().catch(() => null)) as StoryItemInput | null;
  if (!body || !body.media_url?.trim() || !body.title?.ru?.trim()) {
    return NextResponse.json(
      { error: 'Обязательны медиафайл (media_url) и заголовок на русском языке (title.ru)' },
      { status: 400 }
    );
  }

  const requestedStatus = body.status || 'draft';
  if (requestedStatus !== 'draft') {
    const perm = checkStoryPermission(auth.admin.role, 'publish', await getStoriesModuleSettings());
    if (!perm.allowed) {
      return NextResponse.json({ error: perm.reason }, { status: 403 });
    }
  }

  const story = await createStoryV2(body, auth.admin.id);
  return NextResponse.json({ story }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}
