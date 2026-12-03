import { connection, NextResponse } from 'next/server';
import { listCollectionsV2 } from '@/lib/stories-v2-repo';

export async function GET() {
  await connection();
  const collections = await listCollectionsV2({ forPublic: true });
  return NextResponse.json(
    { collections, count: collections.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
