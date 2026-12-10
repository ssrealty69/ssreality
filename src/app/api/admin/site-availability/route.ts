import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getSiteAvailability, saveSiteAvailability } from '@/lib/siteAvailability';

export const dynamic = 'force-dynamic';

function checkSuperAdminAuth(req: NextRequest): { authorized: boolean; isSuperAdmin: boolean } {
  const token = req.cookies.get('admin_token')?.value;
  const roleCookie = req.cookies.get('admin_role')?.value;
  const secret = req.headers.get('x-admin-secret');
  const hasSecret = Boolean(process.env.ADMIN_SECRET && secret === process.env.ADMIN_SECRET);

  const authorized = token === 'authenticated' || hasSecret;
  const isSuperAdmin = roleCookie === 'super_admin' || hasSecret;
  return { authorized, isSuperAdmin };
}

export async function GET(req: NextRequest) {
  const { authorized, isSuperAdmin } = checkSuperAdminAuth(req);
  if (!authorized) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!isSuperAdmin) {
    return NextResponse.json({ success: false, error: 'Forbidden: Super Admin access required' }, { status: 403 });
  }

  try {
    const settings = await getSiteAvailability();
    return NextResponse.json({ success: true, settings });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { authorized, isSuperAdmin } = checkSuperAdminAuth(req);
  if (!authorized) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!isSuperAdmin) {
    return NextResponse.json({ success: false, error: 'Forbidden: Super Admin access required' }, { status: 403 });
  }

  try {
    const body = await req.json();
    if (typeof body?.siteUnavailable !== 'boolean') {
      return NextResponse.json(
        { success: false, error: 'siteUnavailable boolean is required' },
        { status: 400 }
      );
    }

    const settings = await saveSiteAvailability(body.siteUnavailable);
    revalidatePath('/', 'layout');

    return NextResponse.json({
      success: true,
      message: settings.siteUnavailable
        ? 'Public website is now set to Site Unavailable (503). Admin portal remains accessible.'
        : 'Public website is now live and accessible.',
      settings,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
