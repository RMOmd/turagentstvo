import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import {
  checkStoryPermission,
  cleanupUnusedStoryMedia,
  deleteStoryMedia,
  getStoriesModuleSettings,
  listStoryMedia,
} from '@/lib/stories-v2-repo';
import type { StoryMediaType } from '@/types/stories';

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const typeParam = req.nextUrl.searchParams.get('type');
  const type: StoryMediaType | undefined =
    typeParam === 'image' || typeParam === 'video' ? typeParam : undefined;
  const search = req.nextUrl.searchParams.get('search') ?? undefined;

  const media = await listStoryMedia({ type, search });
  return NextResponse.json(
    { media, count: media.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const perm = checkStoryPermission(auth.admin.role, 'delete', await getStoriesModuleSettings());
  if (!perm.allowed) {
    return NextResponse.json({ error: perm.reason }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as { action?: string } | null;
  if (body?.action !== 'cleanup') {
    return NextResponse.json({ error: 'Неизвестное действие' }, { status: 400 });
  }

  const result = await cleanupUnusedStoryMedia();
  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const perm = checkStoryPermission(auth.admin.role, 'delete', await getStoriesModuleSettings());
  if (!perm.allowed) {
    return NextResponse.json({ error: perm.reason }, { status: 403 });
  }

  const idParam = req.nextUrl.searchParams.get('id');
  const body = idParam ? null : ((await req.json().catch(() => null)) as { id?: number } | null);
  const id = Number(idParam ?? body?.id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'Некорректный ID медиафайла' }, { status: 400 });
  }

  const result = await deleteStoryMedia(id);
  if (!result.deleted) {
    if (result.reason === 'in_use') {
      return NextResponse.json(
        {
          error: `Нельзя удалить файл: он используется в публикациях/обложках (${result.usage_count})`,
          usage_count: result.usage_count,
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: 'Медиафайл не найден' }, { status: 404 });
  }

  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
