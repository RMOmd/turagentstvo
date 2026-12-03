import { connection, NextRequest, NextResponse } from 'next/server';
import { getCollectionV2ById } from '@/lib/stories-v2-repo';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  const { id } = await context.params;
  const collectionId = Number(id);
  if (!Number.isInteger(collectionId) || collectionId <= 0) {
    return NextResponse.json({ error: 'Invalid collection ID' }, { status: 400 });
  }
  const data = await getCollectionV2ById(collectionId, { forPublic: true });
  if (!data) {
    return NextResponse.json({ error: 'Collection not found' }, { status: 404 });
  }
  return NextResponse.json(
    { stories: data.stories, count: data.stories.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
