import { connection, NextRequest, NextResponse } from 'next/server';
import { listHighlightsV2, validateViewerId } from '@/lib/stories-v2-repo';

export async function GET(req: NextRequest) {
  await connection();
  const viewerId =
    validateViewerId(req.nextUrl.searchParams.get('viewerId')) ??
    validateViewerId(req.headers.get('x-viewer-id'));
  const highlights = await listHighlightsV2({ forPublic: true, viewerId });
  return NextResponse.json(
    { highlights, count: highlights.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
