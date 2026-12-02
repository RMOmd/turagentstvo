import { NextResponse } from 'next/server';
import { runIncrementalSync } from '@/lib/sync/sync-service';

export async function POST() {
  const report = await runIncrementalSync();
  return NextResponse.json({ ok: true, report });
}

