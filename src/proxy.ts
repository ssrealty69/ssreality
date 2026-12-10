import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getCachedWithTimeout } from '@/lib/redis';
import { SITE_UNAVAILABLE_REDIS_KEY } from '@/lib/siteAvailability';

const SITE_UNAVAILABLE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title>503 — Site Unavailable</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Arial, sans-serif;
      background-color: #fafafa;
      color: #18181b;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .card {
      max-width: 460px;
      width: calc(100% - 32px);
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 14px;
      padding: 36px 28px;
      text-align: center;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.04);
    }
    .code {
      display: inline-block;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #b91c1c;
      background: #fef2f2;
      border: 1px solid #fecaca;
      padding: 4px 10px;
      border-radius: 999px;
      margin-bottom: 16px;
    }
    h1 {
      margin: 0 0 10px 0;
      font-size: 24px;
      font-weight: 700;
      color: #09090b;
    }
    p {
      margin: 0;
      font-size: 15px;
      line-height: 1.6;
      color: #52525b;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="code">HTTP 503</div>
    <h1>Site Unavailable</h1>
    <p>This website is currently unavailable. Please check back later.</p>
  </main>
</body>
</html>`;

function isSiteUnavailableExemptPath(pathname: string): boolean {
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/mobile-admin' ||
    pathname.startsWith('/mobile-admin/') ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_next/')
  );
}

async function checkPublicSiteUnavailable(request: NextRequest): Promise<boolean> {
  try {
    const cached = await getCachedWithTimeout<string | number | boolean>(SITE_UNAVAILABLE_REDIS_KEY, 1500);
    if (cached !== null && cached !== undefined) {
      return cached === '1' || cached === 1 || cached === true;
    }

    // Fallback sync once if Redis key is missing
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const statusUrl = new URL('/api/site-availability/status', request.url);
      const res = await fetch(statusUrl, { cache: 'no-store', signal: controller.signal });
      if (!res.ok) return false;
      const data = await res.json();
      return Boolean(data?.siteUnavailable);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // CORS handling for Mobile API
  if (pathname.startsWith('/api/mobile')) {
    if (request.method === 'OPTIONS') {
      return new NextResponse(null, {
        status: 200,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, Accept, x-agent-id, x-employee-id',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    const response = NextResponse.next();
    response.headers.set('Access-Control-Allow-Origin', '*');
    response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    response.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, x-agent-id, x-employee-id');
    return response;
  }

  // Protect /admin and /api/admin routes
  if ((pathname.startsWith('/admin') && pathname !== '/admin/login') || pathname.startsWith('/api/admin')) {
    // Only login and logout are exempt — seed is now a protected POST endpoint
    if (pathname === '/api/admin/login' || pathname === '/api/admin/logout') {
      return NextResponse.next();
    }

    // Agent API routes use their own Bearer token auth — exempt from admin_token check
    if (pathname.startsWith('/api/agent')) {
      return NextResponse.next();
    }

    const token = request.cookies.get('admin_token');
    const roleCookie = request.cookies.get('admin_role');
    const secretHeader = request.headers.get('x-admin-secret');
    const adminSecret = process.env.ADMIN_SECRET;

    const isAuthorized = (token && token.value === 'authenticated') || (adminSecret && secretHeader === adminSecret);

    if (!isAuthorized) {
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const loginUrl = new URL('/admin/login', request.url);
      return NextResponse.redirect(loginUrl);
    }

    const role = roleCookie?.value || 'admin';
    const isSuperAdmin = role === 'super_admin' || Boolean(adminSecret && secretHeader === adminSecret);

    const restrictedPrefixes = [
      '/admin/properties',
      '/admin/floor-plans',
      '/admin/delivered-landmarks',
      '/admin/blogs',
      '/admin/marketing/tracking',
      '/api/admin/properties',
      '/api/admin/floor-plans',
      '/api/admin/delivered-landmarks',
      '/api/admin/blogs',
      '/api/admin/marketing/tracking',
      '/api/admin/site-availability',
    ];

    let isRestricted = false;

    if (pathname === '/admin' || pathname === '/api/admin/stats') {
      isRestricted = true;
    } else {
      for (const prefix of restrictedPrefixes) {
        if (pathname === prefix || pathname.startsWith(prefix + '/')) {
          isRestricted = true;
          break;
        }
      }
    }

    if (isRestricted && !isSuperAdmin) {
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Access denied' }, { status: 403 });
      }
      const fallbackUrl = new URL('/admin/leads', request.url);
      return NextResponse.redirect(fallbackUrl);
    }
  }

  // Prevent logged-in admins from seeing the login page
  if (pathname === '/admin/login') {
    const token = request.cookies.get('admin_token');
    if (token && token.value === 'authenticated') {
      const dashboardUrl = new URL('/admin', request.url);
      return NextResponse.redirect(dashboardUrl);
    }
  }

  // Serve 503 Site Unavailable for public routes when enabled by Super Admin
  if (!isSiteUnavailableExemptPath(pathname)) {
    const unavailable = await checkPublicSiteUnavailable(request);
    if (unavailable) {
      return new NextResponse(SITE_UNAVAILABLE_HTML, {
        status: 503,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Retry-After': '3600',
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      });
    }
  }

  return NextResponse.next();
}

// Match public pages, admin routes, and API routes while skipping static assets
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|css|js|woff|woff2|ttf|eot|map)$).*)',
  ],
};
