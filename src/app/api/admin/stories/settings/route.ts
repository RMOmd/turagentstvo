import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import {
  getStoriesModuleSettings,
  updateStoriesModuleSettings,
} from '@/lib/stories-v2-repo';
import type { StoriesModuleSettings } from '@/types/stories';

export async function GET() {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const settings = await getStoriesModuleSettings();
  return NextResponse.json(
    { settings, role: auth.admin.role },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi({ requireSuperadmin: true });
  if (auth.error) return auth.error;

  const body = (await req.json().catch(() => null)) as Partial<StoriesModuleSettings> | null;
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const settings = await updateStoriesModuleSettings(body);
  return NextResponse.json({ settings }, { headers: { 'Cache-Control': 'no-store' } });
}
