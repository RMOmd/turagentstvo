import { connection, NextResponse } from 'next/server';
import { getFxRatesSnapshot } from '@/lib/fx';

export async function GET() {
  await connection();
  const fx = await getFxRatesSnapshot();
  return NextResponse.json(
    { rates: fx.rates, updated_at: fx.updatedAt },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
