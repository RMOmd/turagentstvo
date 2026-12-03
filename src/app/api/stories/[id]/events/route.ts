import { NextRequest, NextResponse } from 'next/server';
import { getClientIp } from '@/lib/client-ip';
import { checkRateLimit } from '@/lib/rate-limit';
import { ALLOWED_STORY_EVENT_TYPES, recordStoryEvent, validateViewerId } from '@/lib/stories-v2-repo';
import type { StoryEventType } from '@/types/stories';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(req);
  const rl = await checkRateLimit(`stories-event:${ip}`, 300, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const { id } = await context.params;
  const paramStoryId = id === 'global' || id === '0' ? null : Number(id);
  if (paramStoryId !== null && (!Number.isInteger(paramStoryId) || paramStoryId < 0)) {
    return NextResponse.json({ error: 'Invalid story ID' }, { status: 400 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const viewerId = validateViewerId(body?.viewerId) ?? validateViewerId(req.headers.get('x-viewer-id'));
  const eventType = typeof body?.eventType === 'string' ? (body.eventType as StoryEventType) : null;

  if (!viewerId || !eventType || !ALLOWED_STORY_EVENT_TYPES.has(eventType)) {
    return NextResponse.json({ error: 'Valid viewerId and eventType are required' }, { status: 400 });
  }

  const res = await recordStoryEvent({
    eventType,
    viewerId,
    storyId: paramStoryId || (typeof body?.storyId === 'number' ? body.storyId : null),
    highlightId: typeof body?.highlightId === 'number' ? body.highlightId : null,
    collectionId: typeof body?.collectionId === 'number' ? body.collectionId : null,
    sessionId: typeof body?.sessionId === 'string' ? body.sessionId : null,
    metadata: body?.metadata && typeof body.metadata === 'object' ? (body.metadata as Record<string, unknown>) : {},
  });

  return NextResponse.json({ ok: res.ok }, { headers: { 'Cache-Control': 'no-store' } });
}
