import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import {
  checkStoryPermission,
  CollectionInput,
  createCollectionV2,
  getStoriesModuleSettings,
  listCollectionsV2,
} from '@/lib/stories-v2-repo';
import type { CollectionStatus } from '@/types/stories';

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const status = (req.nextUrl.searchParams.get('status') as CollectionStatus | 'all' | null) ?? undefined;
  const collections = await listCollectionsV2({ status });
  return NextResponse.json(
    { collections, count: collections.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const settings = await getStoriesModuleSettings();
  const permCol = checkStoryPermission(auth.admin.role, 'collections', settings);
  if (!permCol.allowed) {
    return NextResponse.json({ error: permCol.reason }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as CollectionInput | null;
  if (!body || !body.title?.ru?.trim()) {
    return NextResponse.json({ error: 'Обязательно название коллекции на русском (title.ru)' }, { status: 400 });
  }

  if (body.status === 'published') {
    const permPub = checkStoryPermission(auth.admin.role, 'publish', settings);
    if (!permPub.allowed) {
      return NextResponse.json({ error: permPub.reason }, { status: 403 });
    }
  }

  const collection = await createCollectionV2({ ...body, cover_url: body.cover_url || '' }, auth.admin.id);
  return NextResponse.json({ collection }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}
