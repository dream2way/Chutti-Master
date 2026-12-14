import type { NextRequest } from 'next/server';
import { TooManyRequestsError } from './api-response';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateLimitBucket>();

export interface RateLimitPolicy {
  keyPrefix: string;
  maxRequests: number;
  windowMs: number;
}

export function getClientIdentifier(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const firstIp = forwarded.split(',')[0]?.trim();
    if (firstIp) return firstIp;
  }
  return request.headers.get('x-real-ip')?.trim() || 'local-client';
}

export function checkRateLimit(
  identifier: string,
  policy: RateLimitPolicy,
  now = Date.now(),
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const key = `${policy.keyPrefix}:${identifier}`;
  const current = buckets.get(key);

  if (!current || now >= current.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + policy.windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, policy.maxRequests - 1),
      retryAfterSeconds: Math.ceil(policy.windowMs / 1000),
    };
  }

  if (current.count >= policy.maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  current.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, policy.maxRequests - current.count),
    retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
  };
}

export function enforceRateLimit(request: NextRequest, policy: RateLimitPolicy): void {
  const clientId = getClientIdentifier(request);
  const result = checkRateLimit(clientId, policy);
  if (!result.allowed) {
    throw new TooManyRequestsError(result.retryAfterSeconds);
  }
}

export function resetRateLimitBuckets(): void {
  buckets.clear();
}

export const AUTH_RATE_LIMIT: RateLimitPolicy = {
  keyPrefix: 'auth',
  maxRequests: 15,
  windowMs: 60_000,
};

export const PASSWORD_RESET_RATE_LIMIT: RateLimitPolicy = {
  keyPrefix: 'password-reset',
  maxRequests: 5,
  windowMs: 300_000,
};

export const AI_RATE_LIMIT: RateLimitPolicy = {
  keyPrefix: 'ai-teacher',
  maxRequests: 30,
  windowMs: 60_000,
};
