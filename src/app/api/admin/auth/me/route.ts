import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';

export async function GET() {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  return NextResponse.json(
    { admin: auth.admin },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
