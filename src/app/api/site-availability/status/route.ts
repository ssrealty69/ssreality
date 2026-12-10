import { NextResponse } from 'next/server';
import { getSiteAvailability } from '@/lib/siteAvailability';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const settings = await getSiteAvailability();
    return NextResponse.json(
      { siteUnavailable: settings.siteUnavailable },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { siteUnavailable: false },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
