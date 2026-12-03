import { NextRequest, NextResponse } from 'next/server';
import { getClientIp } from '@/lib/client-ip';
import { checkRateLimit } from '@/lib/rate-limit';
import { recordStoryView, validateViewerId } from '@/lib/stories-v2-repo';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(req);
  const rl = await checkRateLimit(`stories-view:${ip}`, 180, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const { id } = await context.params;
  const storyId = Number(id);
  if (!Number.isInteger(storyId) || storyId <= 0) {
    return NextResponse.json({ error: 'Invalid story ID' }, { status: 400 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const viewerId = validateViewerId(body?.viewerId) ?? validateViewerId(req.headers.get('x-viewer-id'));
  if (!viewerId) {
    return NextResponse.json({ error: 'Valid viewerId is required' }, { status: 400 });
  }

  const res = await recordStoryView({
    storyId,
    viewerId,
    completed: Boolean(body?.completed),
    completionPercentage: typeof body?.completionPercentage === 'number' ? body.completionPercentage : undefined,
    sessionId: typeof body?.sessionId === 'string' ? body.sessionId : null,
    highlightId: typeof body?.highlightId === 'number' && Number.isInteger(body.highlightId) ? body.highlightId : null,
  });

  if (!res.ok) {
    return NextResponse.json({ error: 'Story not found' }, { status: 404 });
  }

  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
