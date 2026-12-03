import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import {
  checkStoryPermission,
  CollectionInput,
  deleteCollectionV2,
  getCollectionV2ById,
  getStoriesModuleSettings,
  updateCollectionV2,
} from '@/lib/stories-v2-repo';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const collectionId = Number(id);
  if (!Number.isInteger(collectionId) || collectionId <= 0) {
    return NextResponse.json({ error: 'Invalid collection ID' }, { status: 400 });
  }

  const data = await getCollectionV2ById(collectionId);
  if (!data) {
    return NextResponse.json({ error: 'Collection not found' }, { status: 404 });
  }
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const settings = await getStoriesModuleSettings();
  const permCol = checkStoryPermission(auth.admin.role, 'collections', settings);
  if (!permCol.allowed) {
    return NextResponse.json({ error: permCol.reason }, { status: 403 });
  }

  const { id } = await context.params;
  const collectionId = Number(id);
  if (!Number.isInteger(collectionId) || collectionId <= 0) {
    return NextResponse.json({ error: 'Invalid collection ID' }, { status: 400 });
  }

  const existing = await getCollectionV2ById(collectionId);
  if (!existing) {
    return NextResponse.json({ error: 'Collection not found' }, { status: 404 });
  }

  const body = (await req.json().catch(() => null)) as Partial<CollectionInput> | null;
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (body.status !== undefined && body.status !== existing.collection.status) {
    const permPub = checkStoryPermission(auth.admin.role, 'publish', settings);
    if (!permPub.allowed) {
      return NextResponse.json({ error: permPub.reason }, { status: 403 });
    }
  }

  const collection = await updateCollectionV2(collectionId, body, auth.admin.id);
  return NextResponse.json({ collection }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const settings = await getStoriesModuleSettings();
  const permCol = checkStoryPermission(auth.admin.role, 'collections', settings);
  if (!permCol.allowed) {
    return NextResponse.json({ error: permCol.reason }, { status: 403 });
  }
  const permDel = checkStoryPermission(auth.admin.role, 'delete', settings);
  if (!permDel.allowed) {
    return NextResponse.json({ error: permDel.reason }, { status: 403 });
  }

  const { id } = await context.params;
  const collectionId = Number(id);
  if (!Number.isInteger(collectionId) || collectionId <= 0) {
    return NextResponse.json({ error: 'Invalid collection ID' }, { status: 400 });
  }

  const ok = await deleteCollectionV2(collectionId);
  if (!ok) {
    return NextResponse.json({ error: 'Collection not found' }, { status: 404 });
  }
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
