import { NextResponse } from 'next/server';
import { getRadarSnapshot } from '@/lib/coingecko';

export async function GET() {
  try {
    const snapshot = await getRadarSnapshot();
    return NextResponse.json({ ok: true, ...snapshot });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: (error as Error).message || 'Failed to load radar data' },
      { status: 500 },
    );
  }
}
