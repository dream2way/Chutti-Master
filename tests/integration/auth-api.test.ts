import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as registerPost } from '@/app/api/v1/auth/register/route';
import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { GET as sessionGet } from '@/app/api/v1/auth/session/route';
import { POST as logoutPost } from '@/app/api/v1/auth/logout/route';
import { POST as forgotPasswordPost } from '@/app/api/v1/auth/forgot-password/route';
import { GET as healthGet } from '@/app/api/v1/health/route';
import { middleware } from '@/middleware';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { resetRateLimitBuckets } from '@/lib/security/rate-limit';
import {
  getLocalDevAuditTrail,
  resetLocalDevAuthState,
} from '@/modules/authentication/service';

function makeJsonRequest(url: string, body: unknown, cookie?: string): NextRequest {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (cookie) headers.set('Cookie', cookie);
  return new NextRequest(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

describe('Auth API v1 & Middleware Security Boundaries', () => {
  beforeEach(() => {
    resetRateLimitBuckets();
    resetLocalDevAuthState();
  });

  it('rejects student registration without guardian consent', async () => {
    const req = makeJsonRequest('http://localhost:3000/api/v1/auth/register', {
      fullName: 'Priya S',
      email: 'priya@example.com',
      role: 'student',
      password: 'Password@123',
      guardianConsent: false,
    });
    const res = await registerPost(req);
    expect(res.status).toBe(400);
    const json = (await res.json()) as { ok: boolean; error: { message: string } };
    expect(json.ok).toBe(false);
    expect(json.error.message).toContain('guardian consent');
  });

  it('blocks self-assignment of privileged roles on registration', async () => {
    const req = makeJsonRequest('http://localhost:3000/api/v1/auth/register', {
      fullName: 'Attacker',
      email: 'attacker@example.com',
      role: 'super_admin',
      password: 'Password@123',
      guardianConsent: true,
    });
    const res = await registerPost(req);
    expect(res.status).toBe(400);
  });

  it('registers student with consent, sets HttpOnly cookie, logs audit, and enforces portal isolation', async () => {
    const regReq = makeJsonRequest('http://localhost:3000/api/v1/auth/register', {
      fullName: 'Karthik M',
      email: 'karthik.student@example.com',
      role: 'student',
      password: 'Password@123',
      guardianConsent: true,
    });
    const regRes = await registerPost(regReq);
    expect(regRes.status).toBe(201);
    expect(regRes.headers.get('X-Request-Id')).toBeTruthy();

    const sessionCookie = regRes.cookies.get(SESSION_COOKIE_NAME);
    expect(sessionCookie?.value).toBeTruthy();
    expect(sessionCookie?.httpOnly).toBe(true);

    const audits = getLocalDevAuditTrail();
    expect(audits.some((a) => a.action === 'auth.register')).toBe(true);

    // Session endpoint recognizes authenticated student
    const sessionReq = new NextRequest('http://localhost:3000/api/v1/auth/session', {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${sessionCookie!.value}` },
    });
    const sessionRes = await sessionGet(sessionReq);
    const sessionJson = (await sessionRes.json()) as {
      ok: boolean;
      data: { authenticated: boolean; user: { roles: string[]; homeHref: string } };
    };
    expect(sessionJson.data.authenticated).toBe(true);
    expect(sessionJson.data.user.roles).toEqual(['student']);
    expect(sessionJson.data.user.homeHref).toBe('/student');

    // Middleware allows /student for student
    const allowedMw = await middleware(
      new NextRequest('http://localhost:3000/student', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${sessionCookie!.value}` },
      }),
    );
    expect(allowedMw.status).toBe(200);

    // Middleware blocks /admin for student -> /unauthorized
    const blockedMw = await middleware(
      new NextRequest('http://localhost:3000/admin', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${sessionCookie!.value}` },
      }),
    );
    expect(blockedMw.status).toBe(307);
    expect(blockedMw.headers.get('location')).toContain('/unauthorized');

    // Logout clears session cookie
    const logoutRes = await logoutPost(
      new NextRequest('http://localhost:3000/api/v1/auth/logout', { method: 'POST' }),
    );
    expect(logoutRes.cookies.get(SESSION_COOKIE_NAME)?.value).toBe('');
  });

  it('redirects unauthenticated page requests to /login and returns 401 on protected APIs', async () => {
    const pageRes = await middleware(new NextRequest('http://localhost:3000/teacher'));
    expect(pageRes.status).toBe(307);
    expect(pageRes.headers.get('location')).toContain('/login?next=%2Fteacher');

    const apiRes = await middleware(new NextRequest('http://localhost:3000/api/v1/students/profile'));
    expect(apiRes.status).toBe(401);
  });

  it('authenticates seeded demo teacher and redirects to /teacher', async () => {
    const req = makeJsonRequest('http://localhost:3000/api/v1/auth/login', {
      identifier: 'teacher@chuttimaster.local',
      password: 'ChuttiDemo@2026',
    });
    const res = await loginPost(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      data: { redirectTo: string; user: { roles: string[] } };
    };
    expect(json.data.redirectTo).toBe('/teacher');
    expect(json.data.user.roles).toEqual(['teacher']);
  });

  it('returns non-enumerating password reset response and health readiness flags', async () => {
    const resetRes = await forgotPasswordPost(
      makeJsonRequest('http://localhost:3000/api/v1/auth/forgot-password', {
        email: 'anyone@example.com',
      }),
    );
    expect(resetRes.status).toBe(200);

    const healthRes = await healthGet(new NextRequest('http://localhost:3000/api/v1/health'));
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as {
      status: string;
      readiness: { supabaseAuth: boolean; supabaseAdmin: boolean; openAi: boolean };
    };
    expect(healthJson.status).toBe('ok');
    expect(typeof healthJson.readiness.supabaseAuth).toBe('boolean');
  });
});
