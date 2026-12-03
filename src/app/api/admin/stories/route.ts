import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import { createStory, listAllStories, StoryInput } from '@/lib/stories-repo';

export async function GET() {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const stories = await listAllStories();
  return NextResponse.json(
    { stories, count: stories.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const body = (await req.json().catch(() => null)) as StoryInput | null;
  if (!body || !body.ring_title?.ru || !body.ring_image_url || !Array.isArray(body.slides) || body.slides.length === 0) {
    return NextResponse.json(
      { error: 'Необходимо указать заголовок, обложку кружочка и минимум 1 слайд' },
      { status: 400 }
    );
  }

  const created = await createStory(body, auth.admin.id);
  return NextResponse.json(
    { story: created },
    { status: 201, headers: { 'Cache-Control': 'no-store' } }
  );
}
