import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import {
  checkStoryPermission,
  deleteStoryV2,
  getStoriesModuleSettings,
  getStoryV2ById,
  StoryItemInput,
  updateStoryV2,
} from '@/lib/stories-v2-repo';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const storyId = Number(id);
  if (!Number.isInteger(storyId) || storyId <= 0) {
    return NextResponse.json({ error: 'Invalid story ID' }, { status: 400 });
  }

  const story = await getStoryV2ById(storyId);
  if (!story) {
    return NextResponse.json({ error: 'Story not found' }, { status: 404 });
  }
  return NextResponse.json({ story }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const storyId = Number(id);
  if (!Number.isInteger(storyId) || storyId <= 0) {
    return NextResponse.json({ error: 'Invalid story ID' }, { status: 400 });
  }

  const existing = await getStoryV2ById(storyId);
  if (!existing) {
    return NextResponse.json({ error: 'Story not found' }, { status: 404 });
  }

  const body = (await req.json().catch(() => null)) as Partial<StoryItemInput> | null;
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const publishChanged =
    body.status !== undefined &&
    (body.status === 'published' || body.status === 'scheduled' || body.status !== existing.status);
  if (publishChanged) {
    const perm = checkStoryPermission(auth.admin.role, 'publish', await getStoriesModuleSettings());
    if (!perm.allowed) {
      return NextResponse.json({ error: perm.reason }, { status: 403 });
    }
  }

  const story = await updateStoryV2(storyId, body, auth.admin.id);
  return NextResponse.json({ story }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const perm = checkStoryPermission(auth.admin.role, 'delete', await getStoriesModuleSettings());
  if (!perm.allowed) {
    return NextResponse.json({ error: perm.reason }, { status: 403 });
  }

  const { id } = await context.params;
  const storyId = Number(id);
  if (!Number.isInteger(storyId) || storyId <= 0) {
    return NextResponse.json({ error: 'Invalid story ID' }, { status: 400 });
  }

  const ok = await deleteStoryV2(storyId);
  if (!ok) {
    return NextResponse.json({ error: 'Story not found' }, { status: 404 });
  }
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
