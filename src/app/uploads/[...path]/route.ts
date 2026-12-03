import fs from 'node:fs/promises';
import { NextRequest, NextResponse } from 'next/server';
import { resolveSafeUploadFilePath } from '@/lib/uploads';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path: rawSegments } = await context.params;
  const resolved = resolveSafeUploadFilePath(rawSegments);
  if (!resolved) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  try {
    const stat = await fs.stat(resolved.filePath);
    if (!stat.isFile()) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const totalSize = stat.size;
    const rangeHeader = req.headers.get('range');

    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const [startRaw, endRaw] = rangeHeader.replace(/^bytes=/, '').split('-');
      const start = startRaw ? Math.max(0, parseInt(startRaw, 10)) : 0;
      const end = endRaw ? Math.min(totalSize - 1, parseInt(endRaw, 10)) : totalSize - 1;

      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= totalSize) {
        return new NextResponse(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${totalSize}` },
        });
      }

      const chunkSize = end - start + 1;
      const handle = await fs.open(resolved.filePath, 'r');
      try {
        const buffer = Buffer.alloc(chunkSize);
        await handle.read(buffer, 0, chunkSize, start);
        return new NextResponse(buffer, {
          status: 206,
          headers: {
            'Content-Type': resolved.contentType,
            'Content-Length': String(chunkSize),
            'Content-Range': `bytes ${start}-${end}/${totalSize}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'public, max-age=2592000, immutable',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      } finally {
        await handle.close();
      }
    }

    const data = await fs.readFile(resolved.filePath);
    return new NextResponse(data, {
      status: 200,
      headers: {
        'Content-Type': resolved.contentType,
        'Content-Length': String(totalSize),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=2592000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
}
