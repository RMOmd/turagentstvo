import { NextResponse } from 'next/server';
import { getAllCountries } from '@/lib/hotels-repo';

export async function GET() {
  const countries = getAllCountries();
  return NextResponse.json({ countries });
}

