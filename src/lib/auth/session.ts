import type { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import type { PortalGroup, UserRole } from '@/types/domain';
import { canAccessPortal, hasPermission, type Permission } from '@/lib/security/rbac';
import { ForbiddenError, UnauthorizedError } from '@/lib/security/api-response';

export const SESSION_COOKIE_NAME = 'cm_session';
export const SUPABASE_TOKEN_COOKIE_NAME = 'cm_sb_access';
export const DEFAULT_SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export interface SessionPayload {
  userId: string;
  email: string;
  fullName: string;
  roles: UserRole[];
  provider: 'supabase' | 'local_dev';
  iat: number;
  exp: number;
}

const VALID_ROLES = new Set<UserRole>([
  'student',
  'parent',
  'teacher',
  'principal',
  'school_admin',
  'curriculum_reviewer',
  'super_admin',
]);

function getSessionSecret(): string | null {
  const configured = process.env.AUTH_SESSION_SECRET?.trim();
  if (configured && configured.length >= 32) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    return null;
  }
  return 'chutti-master-ai-local-dev-session-secret-do-not-use-in-prod';
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  return globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage],
  );
}

export async function signSessionToken(
  user: Omit<SessionPayload, 'iat' | 'exp'>,
  ttlSeconds = DEFAULT_SESSION_TTL_SECONDS,
): Promise<string> {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error('AUTH_SESSION_SECRET (min 32 chars) must be configured in production.');
  }

  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    ...user,
    iat: now,
    exp: now + ttlSeconds,
  };

  const encoder = new TextEncoder();
  const payloadB64 = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret, 'sign');
  const signature = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64));
  const sigB64 = toBase64Url(new Uint8Array(signature));
  return `${payloadB64}.${sigB64}`;
}

export async function verifySessionToken(
  token: string | undefined | null,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<SessionPayload | null> {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const secret = getSessionSecret();
  if (!secret) return null;

  try {
    const encoder = new TextEncoder();
    const key = await importHmacKey(secret, 'verify');
    const sigBytes = fromBase64Url(sigB64);
    const sigBuffer = sigBytes.buffer.slice(
      sigBytes.byteOffset,
      sigBytes.byteOffset + sigBytes.byteLength,
    ) as ArrayBuffer;
    const valid = await globalThis.crypto.subtle.verify(
      'HMAC',
      key,
      sigBuffer,
      encoder.encode(payloadB64),
    );
    if (!valid) return null;

    const decoded = JSON.parse(
      new TextDecoder().decode(fromBase64Url(payloadB64)),
    ) as Partial<SessionPayload>;

    if (
      typeof decoded.userId !== 'string' ||
      typeof decoded.email !== 'string' ||
      typeof decoded.fullName !== 'string' ||
      !Array.isArray(decoded.roles) ||
      typeof decoded.exp !== 'number' ||
      decoded.exp <= nowSeconds
    ) {
      return null;
    }

    const roles = decoded.roles.filter((r): r is UserRole => VALID_ROLES.has(r as UserRole));
    if (roles.length === 0) return null;

    return {
      userId: decoded.userId,
      email: decoded.email,
      fullName: decoded.fullName,
      roles,
      provider: decoded.provider === 'supabase' ? 'supabase' : 'local_dev',
      iat: typeof decoded.iat === 'number' ? decoded.iat : nowSeconds,
      exp: decoded.exp,
    };
  } catch {
    return null;
  }
}

export function attachSessionCookies(
  response: NextResponse,
  sessionToken: string,
  supabaseAccessToken?: string,
): void {
  const isProd = process.env.NODE_ENV === 'production';

  response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: DEFAULT_SESSION_TTL_SECONDS,
  });

  if (supabaseAccessToken) {
    response.cookies.set(SUPABASE_TOKEN_COOKIE_NAME, supabaseAccessToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      path: '/',
      maxAge: DEFAULT_SESSION_TTL_SECONDS,
    });
  }
}

export function clearSessionCookies(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  response.cookies.set(SUPABASE_TOKEN_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

export async function getSessionFromRequest(request: NextRequest): Promise<SessionPayload | null> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function getServerSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function requireRequestSession(request: NextRequest): Promise<SessionPayload> {
  const session = await getSessionFromRequest(request);
  if (!session) {
    throw new UnauthorizedError('Please sign in to access this resource.');
  }
  return session;
}

export function assertPortalAccess(session: SessionPayload, portal: PortalGroup): void {
  if (!canAccessPortal(session.roles, portal)) {
    throw new ForbiddenError('Your account role does not have access to this portal.');
  }
}

export function assertPermission(session: SessionPayload, permission: Permission): void {
  if (!hasPermission(session.roles, permission)) {
    throw new ForbiddenError(`Missing required permission: ${permission}`);
  }
}
