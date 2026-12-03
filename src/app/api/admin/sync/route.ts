import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import { runIncrementalSync } from '@/lib/sync/sync-service';

export async function POST() {
  const auth = await requireAdminApi({ requireSuperadmin: true });
  if (auth.error) return auth.error;

  const report = await runIncrementalSync();
  return NextResponse.json({ ok: true, report });
}
