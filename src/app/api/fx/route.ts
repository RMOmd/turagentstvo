import { NextResponse } from 'next/server';
import { getFxRatesSnapshot } from '@/lib/fx';

export async function GET() {
  const fx = getFxRatesSnapshot();
  return NextResponse.json(
    { rates: fx.rates, updated_at: fx.updatedAt },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
