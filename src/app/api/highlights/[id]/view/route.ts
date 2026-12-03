import { NextRequest, NextResponse } from 'next/server';
import { getClientIp } from '@/lib/client-ip';
import { checkRateLimit } from '@/lib/rate-limit';
import { recordHighlightView, validateViewerId } from '@/lib/stories-v2-repo';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(req);
  const rl = await checkRateLimit(`highlights-view:${ip}`, 180, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const { id } = await context.params;
  const highlightId = Number(id);
  if (!Number.isInteger(highlightId) || highlightId <= 0) {
    return NextResponse.json({ error: 'Invalid highlight ID' }, { status: 400 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const viewerId = validateViewerId(body?.viewerId) ?? validateViewerId(req.headers.get('x-viewer-id'));
  if (!viewerId) {
    return NextResponse.json({ error: 'Valid viewerId is required' }, { status: 400 });
  }

  const seenStoryIds = Array.isArray(body?.seenStoryIds)
    ? body.seenStoryIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : [];

  const res = await recordHighlightView({
    highlightId,
    viewerId,
    seenStoryIds,
    lastSeenStoryId: typeof body?.lastSeenStoryId === 'number' ? body.lastSeenStoryId : null,
  });

  if (!res.ok) {
    return NextResponse.json({ error: 'Highlight not found' }, { status: 404 });
  }
  return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
}
