import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import {
  addStoryToCollectionV2,
  checkStoryPermission,
  getCollectionV2ById,
  getStoriesModuleSettings,
  removeStoryFromCollectionV2,
  reorderCollectionStoriesV2,
} from '@/lib/stories-v2-repo';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const permCol = checkStoryPermission(auth.admin.role, 'collections', await getStoriesModuleSettings());
  if (!permCol.allowed) {
    return NextResponse.json({ error: permCol.reason }, { status: 403 });
  }

  const { id } = await context.params;
  const collectionId = Number(id);
  const body = (await req.json().catch(() => null)) as { storyId?: number } | null;
  const storyId = Number(body?.storyId);

  if (!Number.isInteger(collectionId) || collectionId <= 0 || !Number.isInteger(storyId) || storyId <= 0) {
    return NextResponse.json({ error: 'Требуются корректные collectionId и storyId' }, { status: 400 });
  }

  const ok = await addStoryToCollectionV2(collectionId, storyId);
  if (!ok) {
    return NextResponse.json({ error: 'Collection или Story не найдены' }, { status: 404 });
  }

  return NextResponse.json(await getCollectionV2ById(collectionId), { headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const permCol = checkStoryPermission(auth.admin.role, 'collections', await getStoriesModuleSettings());
  if (!permCol.allowed) {
    return NextResponse.json({ error: permCol.reason }, { status: 403 });
  }

  const { id } = await context.params;
  const collectionId = Number(id);
  const body = (await req.json().catch(() => null)) as { orderedStoryIds?: number[] } | null;
  if (!Number.isInteger(collectionId) || collectionId <= 0 || !Array.isArray(body?.orderedStoryIds)) {
    return NextResponse.json({ error: 'Требуется массив orderedStoryIds' }, { status: 400 });
  }

  await reorderCollectionStoriesV2(collectionId, body.orderedStoryIds.map(Number));
  return NextResponse.json(await getCollectionV2ById(collectionId), { headers: { 'Cache-Control': 'no-store' } });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const permCol = checkStoryPermission(auth.admin.role, 'collections', await getStoriesModuleSettings());
  if (!permCol.allowed) {
    return NextResponse.json({ error: permCol.reason }, { status: 403 });
  }

  const { id } = await context.params;
  const collectionId = Number(id);
  const storyIdParam = req.nextUrl.searchParams.get('storyId');
  const body = storyIdParam ? null : ((await req.json().catch(() => null)) as { storyId?: number } | null);
  const storyId = Number(storyIdParam ?? body?.storyId);

  if (!Number.isInteger(collectionId) || collectionId <= 0 || !Number.isInteger(storyId) || storyId <= 0) {
    return NextResponse.json({ error: 'Требуются корректные collectionId и storyId' }, { status: 400 });
  }

  await removeStoryFromCollectionV2(collectionId, storyId);
  return NextResponse.json(await getCollectionV2ById(collectionId), { headers: { 'Cache-Control': 'no-store' } });
}
