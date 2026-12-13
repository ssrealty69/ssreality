import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { connectDB } from '@/lib/mongodb';
import Admin from '@/models/Admin';
import { rateLimit, getClientIp } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const changePasswordLimiter = rateLimit({
  limit: 10,
  windowMs: 15 * 60 * 1000,
});

function hashPassword(password: string, salt: string): string {
  return crypto.createHmac('sha256', salt).update(password).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const { success, retryAfter } = changePasswordLimiter.check(ip);
  if (!success) {
    return NextResponse.json(
      { success: false, error: `Too many attempts. Try again in ${retryAfter} seconds.` },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } }
    );
  }

  try {
    const token = req.cookies.get('admin_token')?.value;
    const roleCookie = req.cookies.get('admin_role')?.value;
    const userId = req.cookies.get('admin_user_id')?.value;

    if (token !== 'authenticated' || !userId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    // Strictly restrict self-service password change to standard admin accounts only
    if (roleCookie !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Password changes via this portal are restricted to standard admin accounts.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword.trim() : '';
    const confirmPassword =
      typeof body?.confirmPassword === 'string' ? body.confirmPassword.trim() : '';

    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { success: false, error: 'Current password and new password are required.' },
        { status: 400 }
      );
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      return NextResponse.json(
        { success: false, error: 'New password must be between 8 and 128 characters.' },
        { status: 400 }
      );
    }

    if (confirmPassword && newPassword !== confirmPassword) {
      return NextResponse.json(
        { success: false, error: 'New password and confirmation do not match.' },
        { status: 400 }
      );
    }

    if (currentPassword === newPassword) {
      return NextResponse.json(
        { success: false, error: 'New password must be different from your current password.' },
        { status: 400 }
      );
    }

    await connectDB();
    const admin = await Admin.findById(userId);

    if (!admin) {
      return NextResponse.json({ success: false, error: 'Account not found.' }, { status: 404 });
    }

    if (!admin.isActive) {
      return NextResponse.json(
        { success: false, error: 'Account is deactivated.' },
        { status: 403 }
      );
    }

    // Double-check database role so privileged accounts can never be altered here
    if (admin.role !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Password changes via this portal are restricted to standard admin accounts.' },
        { status: 403 }
      );
    }

    const currentHash = hashPassword(currentPassword, admin.salt);
    if (!safeEqualHex(currentHash, admin.passwordHash)) {
      return NextResponse.json(
        { success: false, error: 'Current password is incorrect.' },
        { status: 400 }
      );
    }

    const newSalt = crypto.randomBytes(16).toString('hex');
    const newHash = hashPassword(newPassword, newSalt);

    admin.salt = newSalt;
    admin.passwordHash = newHash;
    await admin.save();

    return NextResponse.json({
      success: true,
      message: 'Password updated successfully.',
    });
  } catch (error) {
    console.error('Admin Change Password Error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
