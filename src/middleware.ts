import { NextResponse, type NextRequest } from 'next/server';
import type { PortalGroup } from '@/types/domain';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/auth/session';
import { canAccessPortal } from '@/lib/security/rbac';

const PROTECTED_PORTAL_PREFIXES: Array<{ prefix: string; portal: PortalGroup }> = [
  { prefix: '/student', portal: 'student' },
  { prefix: '/ai-teacher', portal: 'student' },
  { prefix: '/my-learning', portal: 'student' },
  { prefix: '/practice-exams', portal: 'student' },
  { prefix: '/english-practice', portal: 'student' },
  { prefix: '/study-planner', portal: 'student' },
  { prefix: '/my-progress', portal: 'student' },
  { prefix: '/my-profile', portal: 'student' },
  { prefix: '/parent', portal: 'parent' },
  { prefix: '/teacher', portal: 'teacher' },
  { prefix: '/principal', portal: 'principal' },
  { prefix: '/curriculum', portal: 'curriculum' },
  { prefix: '/admin', portal: 'admin' },
];

function matchProtectedPortal(pathname: string): PortalGroup | null {
  for (const entry of PROTECTED_PORTAL_PREFIXES) {
    if (pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)) {
      return entry.portal;
    }
  }
  return null;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/api/v1/')) {
    if (
      pathname === '/api/v1/health' ||
      pathname.startsWith('/api/v1/auth/') ||
      pathname === '/api/v1/invitations/accept' ||
      pathname === '/api/v1/payments/webhook'
    ) {
      return NextResponse.next();
    }

    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = await verifySessionToken(token);
    if (!session) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Authentication required.',
          },
        },
        { status: 401 },
      );
    }
    return NextResponse.next();
  }

  const portal = matchProtectedPortal(pathname);
  if (!portal) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);
  if (!session) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (!canAccessPortal(session.roles, portal)) {
    const unauthorizedUrl = new URL('/unauthorized', request.url);
    return NextResponse.redirect(unauthorizedUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/student/:path*',
    '/ai-teacher/:path*',
    '/my-learning/:path*',
    '/practice-exams/:path*',
    '/english-practice/:path*',
    '/study-planner/:path*',
    '/my-progress/:path*',
    '/my-profile/:path*',
    '/parent/:path*',
    '/teacher/:path*',
    '/principal/:path*',
    '/curriculum/:path*',
    '/admin/:path*',
    '/api/v1/:path*',
  ],
};
