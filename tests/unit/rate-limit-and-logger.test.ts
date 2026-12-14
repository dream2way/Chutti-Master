import { beforeEach, describe, expect, it } from 'vitest';
import { redactObject } from '@/lib/security/logger';
import { checkRateLimit, resetRateLimitBuckets } from '@/lib/security/rate-limit';

describe('Security logger redaction and rate limiting', () => {
  beforeEach(() => {
    resetRateLimitBuckets();
  });

  it('redacts sensitive credential and password fields recursively', () => {
    const redacted = redactObject({
      email: 'student@example.com',
      password: 'SecretPassword!123',
      nested: {
        serviceRoleKey: 'sb-secret-key',
        token: 'abc.def.ghi',
        safeField: 'visible',
      },
    });

    expect(redacted.email).toBe('student@example.com');
    expect(redacted.password).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).serviceRoleKey).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).token).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).safeField).toBe('visible');
  });

  it('enforces sliding-window request limits and computes retryAfterSeconds', () => {
    const policy = { keyPrefix: 'test-auth', maxRequests: 2, windowMs: 60_000 };
    const start = 1_700_000_000_000;

    expect(checkRateLimit('127.0.0.1', policy, start).allowed).toBe(true);
    expect(checkRateLimit('127.0.0.1', policy, start + 1_000).allowed).toBe(true);

    const blocked = checkRateLimit('127.0.0.1', policy, start + 2_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(58);

    const afterWindow = checkRateLimit('127.0.0.1', policy, start + 61_000);
    expect(afterWindow.allowed).toBe(true);
  });
});
