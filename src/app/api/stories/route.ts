import { NextResponse } from 'next/server';
import { getPublicStories } from '@/lib/stories-repo';

export async function GET() {
  const stories = getPublicStories();
  return NextResponse.json(
    { stories, count: stories.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
