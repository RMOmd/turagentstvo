import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import {
  checkStoryPermission,
  deleteHighlightV2,
  getHighlightV2ById,
  getStoriesModuleSettings,
  HighlightInput,
  updateHighlightV2,
} from '@/lib/stories-v2-repo';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const highlightId = Number(id);
  if (!Number.isInteger(highlightId) || highlightId <= 0) {
    return NextResponse.json({ error: 'Invalid highlight ID' }, { status: 400 });
  }

  const data = await getHighlightV2ById(highlightId);
  if (!data) {
    return NextResponse.json({ error: 'Highlight not found' }, { status: 404 });
  }
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const highlightId = Number(id);
  if (!Number.isInteger(highlightId) || highlightId <= 0) {
    return NextResponse.json({ error: 'Invalid highlight ID' }, { status: 400 });
  }

  const existing = await getHighlightV2ById(highlightId);
  if (!existing) {
    return NextResponse.json({ error: 'Highlight not found' }, { status: 404 });
  }

  const body = (await req.json().catch(() => null)) as Partial<HighlightInput> | null;
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (body.status !== undefined && body.status !== existing.highlight.status) {
    const perm = checkStoryPermission(auth.admin.role, 'publish', await getStoriesModuleSettings());
    if (!perm.allowed) {
      return NextResponse.json({ error: perm.reason }, { status: 403 });
    }
  }

  const highlight = await updateHighlightV2(highlightId, body, auth.admin.id);
  return NextResponse.json({ highlight }, { headers: { 'Cache-Control': 'no-store' } });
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
  const highlightId = Number(id);
  if (!Number.isInteger(highlightId) || highlightId <= 0) {
    return NextResponse.json({ error: 'Invalid highlight ID' }, { status: 400 });
  }

  const ok = await deleteHighlightV2(highlightId);
  if (!ok) {
    return NextResponse.json({ error: 'Highlight not found' }, { status: 404 });
  }
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
