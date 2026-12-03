import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import { deleteStory, StoryInput, updateStory } from '@/lib/stories-repo';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const storyId = Number(id);
  if (!Number.isFinite(storyId)) {
    return NextResponse.json({ error: 'Invalid story id' }, { status: 400 });
  }

  const body = (await req.json().catch(() => null)) as Partial<StoryInput> | null;
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const updated = await updateStory(storyId, body, auth.admin.id);
  if (!updated) {
    return NextResponse.json({ error: 'Story not found' }, { status: 404 });
  }

  return NextResponse.json({ story: updated }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const storyId = Number(id);
  if (!Number.isFinite(storyId)) {
    return NextResponse.json({ error: 'Invalid story id' }, { status: 400 });
  }

  const deleted = await deleteStory(storyId);
  if (!deleted) {
    return NextResponse.json({ error: 'Story not found' }, { status: 404 });
  }

  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
