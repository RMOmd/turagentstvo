import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import {
  addStoryToHighlightV2,
  getHighlightV2ById,
  removeStoryFromHighlightV2,
  reorderHighlightStoriesV2,
} from '@/lib/stories-v2-repo';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const highlightId = Number(id);
  const body = (await req.json().catch(() => null)) as { storyId?: number } | null;
  const storyId = Number(body?.storyId);

  if (!Number.isInteger(highlightId) || highlightId <= 0 || !Number.isInteger(storyId) || storyId <= 0) {
    return NextResponse.json({ error: 'Требуются корректные highlightId и storyId' }, { status: 400 });
  }

  const ok = await addStoryToHighlightV2(highlightId, storyId);
  if (!ok) {
    return NextResponse.json({ error: 'Highlight или Story не найдены' }, { status: 404 });
  }

  return NextResponse.json(await getHighlightV2ById(highlightId), { headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const highlightId = Number(id);
  const body = (await req.json().catch(() => null)) as { orderedStoryIds?: number[] } | null;
  if (!Number.isInteger(highlightId) || highlightId <= 0 || !Array.isArray(body?.orderedStoryIds)) {
    return NextResponse.json({ error: 'Требуется массив orderedStoryIds' }, { status: 400 });
  }

  await reorderHighlightStoriesV2(highlightId, body.orderedStoryIds.map(Number));
  return NextResponse.json(await getHighlightV2ById(highlightId), { headers: { 'Cache-Control': 'no-store' } });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const highlightId = Number(id);
  const storyIdParam = req.nextUrl.searchParams.get('storyId');
  const body = storyIdParam ? null : ((await req.json().catch(() => null)) as { storyId?: number } | null);
  const storyId = Number(storyIdParam ?? body?.storyId);

  if (!Number.isInteger(highlightId) || highlightId <= 0 || !Number.isInteger(storyId) || storyId <= 0) {
    return NextResponse.json({ error: 'Требуются корректные highlightId и storyId' }, { status: 400 });
  }

  await removeStoryFromHighlightV2(highlightId, storyId);
  return NextResponse.json(await getHighlightV2ById(highlightId), { headers: { 'Cache-Control': 'no-store' } });
}
