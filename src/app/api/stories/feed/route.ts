import { connection, NextRequest, NextResponse } from 'next/server';
import {
  getPublicStoriesOverview,
  getStoriesModuleSettings,
  validateViewerId,
} from '@/lib/stories-v2-repo';

export async function GET(req: NextRequest) {
  await connection();
  const viewerId =
    validateViewerId(req.nextUrl.searchParams.get('viewerId')) ??
    validateViewerId(req.headers.get('x-viewer-id'));
  const [overview, settings] = await Promise.all([
    getPublicStoriesOverview(viewerId),
    getStoriesModuleSettings(),
  ]);

  return NextResponse.json(
    {
      ...overview,
      player_config: {
        default_photo_duration: settings.default_photo_duration,
        video_completion_threshold: settings.video_completion_threshold,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
