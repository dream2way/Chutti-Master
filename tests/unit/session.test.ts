import { describe, expect, it } from 'vitest';
import { signSessionToken, verifySessionToken } from '@/lib/auth/session';

describe('Signed session tokens', () => {
  it('signs and verifies valid multi-role session payloads', async () => {
    const token = await signSessionToken({
      userId: 'user-123',
      email: 'teacher@chuttimaster.local',
      fullName: 'Meenakshi R.',
      roles: ['teacher', 'parent'],
      provider: 'local_dev',
    });

    const verified = await verifySessionToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.userId).toBe('user-123');
    expect(verified?.roles).toEqual(['teacher', 'parent']);
  });

  it('rejects tampered tokens', async () => {
    const token = await signSessionToken({
      userId: 'user-123',
      email: 'student@chuttimaster.local',
      fullName: 'Ananya K.',
      roles: ['student'],
      provider: 'local_dev',
    });

    const [payloadB64, sig] = token.split('.');
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      roles: string[];
    };
    decoded.roles = ['super_admin'];
    const tamperedPayload = Buffer.from(JSON.stringify(decoded)).toString('base64url');

    const verified = await verifySessionToken(`${tamperedPayload}.${sig}`);
    expect(verified).toBeNull();
  });

  it('rejects expired tokens', async () => {
    const token = await signSessionToken(
      {
        userId: 'user-123',
        email: 'student@chuttimaster.local',
        fullName: 'Ananya K.',
        roles: ['student'],
        provider: 'local_dev',
      },
      10,
    );

    const futureEpoch = Math.floor(Date.now() / 1000) + 60;
    const verified = await verifySessionToken(token, futureEpoch);
    expect(verified).toBeNull();
  });
});
