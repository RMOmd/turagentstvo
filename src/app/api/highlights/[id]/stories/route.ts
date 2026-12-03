import { connection, NextRequest, NextResponse } from 'next/server';
import { getHighlightV2ById, validateViewerId } from '@/lib/stories-v2-repo';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  const { id } = await context.params;
  const highlightId = Number(id);
  if (!Number.isInteger(highlightId) || highlightId <= 0) {
    return NextResponse.json({ error: 'Invalid highlight ID' }, { status: 400 });
  }
  const viewerId =
    validateViewerId(req.nextUrl.searchParams.get('viewerId')) ??
    validateViewerId(req.headers.get('x-viewer-id'));
  const data = await getHighlightV2ById(highlightId, { forPublic: true, viewerId });
  if (!data) {
    return NextResponse.json({ error: 'Highlight not found' }, { status: 404 });
  }
  return NextResponse.json(
    { stories: data.stories, count: data.stories.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
