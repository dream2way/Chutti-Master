import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth/session';
import { resetRateLimitBuckets } from '@/lib/security/rate-limit';
import { resetLocalAdminState, getPlatformAiConfig } from '@/modules/admin/admin-service';
import { resetLocalDevAuthState } from '@/modules/authentication/service';
import {
  computePaymentWebhookSignature,
  createPaymentOrder,
  listBillingOverviewForAdmin,
  processSignedPaymentWebhook,
  resetLocalBillingState,
} from '@/modules/billing/billing-service';
import { GET as adminOverviewGet } from '@/app/api/v1/admin/overview/route';
import { PATCH as adminConfigPatch } from '@/app/api/v1/admin/config/route';
import { POST as adminRolePost } from '@/app/api/v1/admin/users/[id]/role/route';
import { POST as adminRefundPost } from '@/app/api/v1/admin/billing/refund/route';
import type { UserRole } from '@/types/domain';

const ADMIN_ID = '00000000-0000-4000-8000-000000000006';
const STUDENT_ID = '00000000-0000-4000-8000-000000000001';

async function cookieFor(userId: string, email: string, fullName: string, roles: UserRole[]) {
  const token = await signSessionToken({
    userId,
    email,
    fullName,
    roles,
    provider: 'local_dev',
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

describe('Super Admin Full Features & Governance', () => {
  beforeEach(() => {
    resetRateLimitBuckets();
    resetLocalAdminState();
    resetLocalDevAuthState();
    resetLocalBillingState();
  });

  it('returns users directory, Classes 1-12 curriculum breakdown, invitations, and readiness flags in overview', async () => {
    const adminCookie = await cookieFor(
      ADMIN_ID,
      'admin@chuttimaster.local',
      'Platform Admin',
      ['super_admin'],
    );

    const res = await adminOverviewGet(
      new NextRequest('http://localhost:3000/api/v1/admin/overview', {
        headers: { Cookie: adminCookie },
      }),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      data: {
        stats: { curriculumItems: string; users: string };
        telemetrySummary: { knowledgeBankUnits: number };
        usersList: Array<{ userId: string; email: string; roles: UserRole[] }>;
        curriculumSummary: { totalBundledUnits: number; byClass: Array<{ classLevel: string; total: number }> };
        systemHealth: { supabaseConfigured: boolean; geminiConfigured: boolean };
      };
    };

    expect(json.ok).toBe(true);
    expect(json.data.telemetrySummary.knowledgeBankUnits).toBe(2075);
    expect(json.data.curriculumSummary.totalBundledUnits).toBe(2075);
    expect(json.data.curriculumSummary.byClass).toHaveLength(12);
    expect(json.data.usersList.length).toBeGreaterThanOrEqual(8);
    expect(json.data.usersList.some((u) => u.email === 'admin@chuttimaster.local')).toBe(true);
    expect(typeof json.data.systemHealth.geminiConfigured).toBe('boolean');
  });

  it('enforces RBAC, grants/revokes user roles with audit trail, and blocks self super_admin revocation', async () => {
    const adminCookie = await cookieFor(
      ADMIN_ID,
      'admin@chuttimaster.local',
      'Platform Admin',
      ['super_admin'],
    );
    const studentCookie = await cookieFor(
      STUDENT_ID,
      'student@chuttimaster.local',
      'Ananya K.',
      ['student'],
    );

    const forbidden = await adminRolePost(
      new NextRequest(`http://localhost:3000/api/v1/admin/users/${STUDENT_ID}/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({ role: 'teacher', action: 'grant', confirmed: true, reason: 'Bypass try' }),
      }),
      { params: Promise.resolve({ id: STUDENT_ID }) },
    );
    expect(forbidden.status).toBe(403);

    const granted = await adminRolePost(
      new NextRequest(`http://localhost:3000/api/v1/admin/users/${STUDENT_ID}/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({
          role: 'teacher',
          action: 'grant',
          confirmed: true,
          reason: 'Peer mentor pilot access',
        }),
      }),
      { params: Promise.resolve({ id: STUDENT_ID }) },
    );
    expect(granted.status).toBe(200);
    const grantedJson = (await granted.json()) as {
      data: { user: { roles: UserRole[] }; audit: { action: string } };
    };
    expect(grantedJson.data.user.roles).toContain('teacher');
    expect(grantedJson.data.audit.action).toBe('admin.user_role.grant');

    const selfRevoke = await adminRolePost(
      new NextRequest(`http://localhost:3000/api/v1/admin/users/${ADMIN_ID}/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({
          role: 'super_admin',
          action: 'revoke',
          confirmed: true,
          reason: 'Self lockout test',
        }),
      }),
      { params: Promise.resolve({ id: ADMIN_ID }) },
    );
    expect(selfRevoke.status).toBe(400);
  });

  it('updates AI config with gemini-3.5-flash-lite and processes audited admin billing refunds', async () => {
    const adminCookie = await cookieFor(
      ADMIN_ID,
      'admin@chuttimaster.local',
      'Platform Admin',
      ['super_admin'],
    );

    const cfgRes = await adminConfigPatch(
      new NextRequest('http://localhost:3000/api/v1/admin/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({
          defaultModel: 'gemini-3.5-flash-lite',
          maxTokensPerTurn: 900,
          dailyFreeQuota: 50,
          strictGroundingRequired: true,
          confirmed: true,
          reason: 'Switch default to high-quota flash-lite',
        }),
      }),
    );
    expect(cfgRes.status).toBe(200);
    expect(getPlatformAiConfig().defaultModel).toBe('gemini-3.5-flash-lite');

    // Create and pay an order as student, then refund as Super Admin
    const studentSession = {
      userId: STUDENT_ID,
      email: 'student@chuttimaster.local',
      fullName: 'Ananya K.',
      roles: ['student'] as UserRole[],
      provider: 'local_dev' as const,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    };
    const order = await createPaymentOrder(
      studentSession,
      { planCode: 'student-monthly', method: 'upi' },
      'req-ord-1',
    );
    const rawWebhook = JSON.stringify({
      eventId: 'evt-adm-refund-1',
      eventType: 'payment.paid',
      orderId: order.id,
      planCode: 'student-monthly',
    });
    await processSignedPaymentWebhook(
      { rawBody: rawWebhook, signatureHeader: computePaymentWebhookSignature(rawWebhook) },
      'req-wh-1',
    );

    const refundRes = await adminRefundPost(
      new NextRequest('http://localhost:3000/api/v1/admin/billing/refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({
          orderId: order.id,
          confirmed: true,
          reason: 'Verified duplicate UPI charge',
        }),
      }),
    );
    expect(refundRes.status).toBe(200);
    const refundJson = (await refundRes.json()) as {
      data: { refundedOrderId: string; audit: { action: string } };
    };
    expect(refundJson.data.refundedOrderId).toBe(order.id);
    expect(refundJson.data.audit.action).toBe('admin.billing.refund');

    const billingAfter = await listBillingOverviewForAdmin();
    expect(billingAfter.orders.find((o) => o.id === order.id)?.status).toBe('refunded');
  });
});
