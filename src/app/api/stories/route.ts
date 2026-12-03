import { connection, NextRequest, NextResponse } from 'next/server';
import { getPublicStories } from '@/lib/stories-repo';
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

  const [stories, overview, settings] = await Promise.all([
    getPublicStories(),
    getPublicStoriesOverview(viewerId),
    getStoriesModuleSettings(),
  ]);

  return NextResponse.json(
    {
      stories,
      count: stories.length,
      active_feed: overview.active_feed,
      highlights: overview.highlights,
      collections: overview.collections,
      player_config: {
        default_photo_duration: settings.default_photo_duration,
        video_completion_threshold: settings.video_completion_threshold,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
