import { connection, NextRequest, NextResponse } from 'next/server';
import { getStoryV2ById } from '@/lib/stories-v2-repo';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  const { id } = await context.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ error: 'Invalid story ID' }, { status: 400 });
  }
  const story = await getStoryV2ById(numericId, { forPublic: true });
  if (!story) {
    return NextResponse.json({ error: 'Story not found' }, { status: 404 });
  }
  return NextResponse.json({ story }, { headers: { 'Cache-Control': 'no-store' } });
}
