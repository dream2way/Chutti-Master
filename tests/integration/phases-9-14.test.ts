import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { signSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { resetLocalSchoolState } from '@/modules/schools/school-service';
import { resetLocalAdminState } from '@/modules/admin/admin-service';
import {
  computePaymentWebhookSignature,
  resetLocalBillingState,
} from '@/modules/billing/billing-service';
import {
  dispatchConsentCheckedNotification,
  resetLocalNotificationState,
} from '@/modules/notifications/notification-service';
import { resetLocalReportsState } from '@/modules/reports/reports-service';
import { resetLocalProfileState } from '@/modules/users/profile-service';
import { GET as schoolDashboardGet } from '@/app/api/v1/schools/dashboard/route';
import { POST as schoolApproveSyllabusPost } from '@/app/api/v1/schools/syllabus/[id]/approve/route';
import { GET as adminOverviewGet } from '@/app/api/v1/admin/overview/route';
import { POST as adminApprovalPost } from '@/app/api/v1/admin/approvals/[id]/route';
import { POST as paymentOrderPost } from '@/app/api/v1/payments/orders/route';
import { POST as paymentWebhookPost } from '@/app/api/v1/payments/webhook/route';
import { GET as subscriptionsGet } from '@/app/api/v1/subscriptions/route';
import { PATCH as notifPrefsPatch } from '@/app/api/v1/notifications/preferences/route';
import { GET as parentReportGet } from '@/app/api/v1/reports/parent/route';
import type { UserRole } from '@/types/domain';

const PRINCIPAL_A_ID = '00000000-0000-4000-8000-000000000004';
const PRINCIPAL_B_ID = '00000000-0000-4000-8000-000000000044';
const ADMIN_ID = '00000000-0000-4000-8000-000000000006';
const PARENT_ID = '00000000-0000-4000-8000-000000000002';
const STUDENT_ID = '00000000-0000-4000-8000-000000000001';
const OTHER_PARENT_ID = '00000000-0000-4000-8000-000000000099';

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

describe('Phase 9-14: School Isolation, Admin Audit, Payment Webhooks, Notifications & Parent Reports', () => {
  beforeEach(() => {
    resetLocalSchoolState();
    resetLocalAdminState();
    resetLocalBillingState();
    resetLocalNotificationState();
    resetLocalReportsState();
    resetLocalProfileState();
  });

  it('isolates school tenants so Principal A cannot access or approve School B syllabus', async () => {
    const principalACookie = await cookieFor(
      PRINCIPAL_A_ID,
      'principal@chuttimaster.local',
      'Dr. Sundar V.',
      ['principal'],
    );
    const principalBCookie = await cookieFor(
      PRINCIPAL_B_ID,
      'principal.b@kaveri.local',
      'Principal B',
      ['principal'],
    );

    const dashA = await schoolDashboardGet(
      new NextRequest('http://localhost:3000/api/v1/schools/dashboard', {
        headers: { Cookie: principalACookie },
      }),
    );
    expect(dashA.status).toBe(200);
    const dashAJson = (await dashA.json()) as {
      data: { school: { id: string }; syllabusItems: Array<{ id: string; schoolId: string }> };
    };
    expect(dashAJson.data.school.id).toBe('school-bharathi-01');
    expect(dashAJson.data.syllabusItems.every((s) => s.schoolId === 'school-bharathi-01')).toBe(true);

    // Principal A attempts to approve School B syllabus item -> 403 Forbidden
    const crossTenantApprove = await schoolApproveSyllabusPost(
      new NextRequest('http://localhost:3000/api/v1/schools/syllabus/syl-b-1/approve', {
        method: 'POST',
        headers: { Cookie: principalACookie },
      }),
      { params: Promise.resolve({ id: 'syl-b-1' }) },
    );
    expect(crossTenantApprove.status).toBe(403);

    // Principal B CAN approve School B syllabus item
    const ownTenantApprove = await schoolApproveSyllabusPost(
      new NextRequest('http://localhost:3000/api/v1/schools/syllabus/syl-b-1/approve', {
        method: 'POST',
        headers: { Cookie: principalBCookie },
      }),
      { params: Promise.resolve({ id: 'syl-b-1' }) },
    );
    expect(ownTenantApprove.status).toBe(200);
  });

  it('enforces Super Admin confirmation, audit logging, and non-admin blocking', async () => {
    const adminCookie = await cookieFor(
      ADMIN_ID,
      'admin@chuttimaster.local',
      'Platform Admin',
      ['super_admin'],
    );
    const parentCookie = await cookieFor(
      PARENT_ID,
      'parent@chuttimaster.local',
      'Kavitha K.',
      ['parent'],
    );

    const blocked = await adminOverviewGet(
      new NextRequest('http://localhost:3000/api/v1/admin/overview', {
        headers: { Cookie: parentCookie },
      }),
    );
    expect(blocked.status).toBe(403);

    // Missing explicit confirmed:true fails validation
    const unconfirmed = await adminApprovalPost(
      new NextRequest('http://localhost:3000/api/v1/admin/approvals/adm-1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ action: 'approve', confirmed: false, reason: 'Check' }),
      }),
      { params: Promise.resolve({ id: 'adm-1' }) },
    );
    expect(unconfirmed.status).toBe(400);

    const confirmedRes = await adminApprovalPost(
      new NextRequest('http://localhost:3000/api/v1/admin/approvals/adm-1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({
          action: 'approve',
          confirmed: true,
          reason: 'School affiliation verified',
        }),
      }),
      { params: Promise.resolve({ id: 'adm-1' }) },
    );
    expect(confirmedRes.status).toBe(200);
    const confirmedJson = (await confirmedRes.json()) as {
      data: { audit: { actorUserId: string; action: string } };
    };
    expect(confirmedJson.data.audit.actorUserId).toBe(ADMIN_ID);
    expect(confirmedJson.data.audit.action).toBe('admin.queue.approve');
  });

  it('verifies signed payment webhooks and deduplicates replayed webhook events idempotently', async () => {
    const parentCookie = await cookieFor(
      PARENT_ID,
      'parent@chuttimaster.local',
      'Kavitha K.',
      ['parent'],
    );

    const orderRes = await paymentOrderPost(
      new NextRequest('http://localhost:3000/api/v1/payments/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: parentCookie },
        body: JSON.stringify({ planCode: 'parent-yearly', method: 'upi' }),
      }),
    );
    expect(orderRes.status).toBe(201);
    const orderJson = (await orderRes.json()) as { data: { order: { id: string } } };
    const orderId = orderJson.data.order.id;

    const webhookBody = JSON.stringify({
      eventId: 'evt_gw_001',
      eventType: 'payment.paid',
      orderId,
    });

    // Tampered signature rejected
    const badSig = await paymentWebhookPost(
      new NextRequest('http://localhost:3000/api/v1/payments/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-payment-signature': 'bad-sig' },
        body: webhookBody,
      }),
    );
    expect(badSig.status).toBe(401);

    const validSig = computePaymentWebhookSignature(webhookBody);
    const firstWebhook = await paymentWebhookPost(
      new NextRequest('http://localhost:3000/api/v1/payments/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-payment-signature': validSig },
        body: webhookBody,
      }),
    );
    expect(firstWebhook.status).toBe(200);
    const firstJson = (await firstWebhook.json()) as {
      data: { duplicate: boolean; orderStatus: string };
    };
    expect(firstJson.data.duplicate).toBe(false);
    expect(firstJson.data.orderStatus).toBe('paid');

    // Replay same eventId -> idempotent duplicate: true without second invoice
    const replayWebhook = await paymentWebhookPost(
      new NextRequest('http://localhost:3000/api/v1/payments/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-payment-signature': validSig },
        body: webhookBody,
      }),
    );
    const replayJson = (await replayWebhook.json()) as { data: { duplicate: boolean } };
    expect(replayJson.data.duplicate).toBe(true);

    const subRes = await subscriptionsGet(
      new NextRequest('http://localhost:3000/api/v1/subscriptions', {
        headers: { Cookie: parentCookie },
      }),
    );
    const subJson = (await subRes.json()) as {
      data: { subscription: { planCode: string }; invoices: unknown[] };
    };
    expect(subJson.data.subscription.planCode).toBe('parent-yearly');
    expect(subJson.data.invoices.length).toBe(1);
  });

  it('enforces WhatsApp consent and verified parent-child report isolation', async () => {
    const parentCookie = await cookieFor(
      PARENT_ID,
      'parent@chuttimaster.local',
      'Kavitha K.',
      ['parent'],
    );
    const strangerParentCookie = await cookieFor(
      OTHER_PARENT_ID,
      'stranger@example.com',
      'Stranger',
      ['parent'],
    );

    // Without consent, WhatsApp notification is blocked
    const blockedWa = await dispatchConsentCheckedNotification(
      PARENT_ID,
      { channel: 'whatsapp', title: 'Exam reminder', detail: 'Science Friday' },
      'req-wa-1',
    );
    expect(blockedWa.deliveryStatus).toBe('blocked_no_consent');

    // Grant WhatsApp consent
    await notifPrefsPatch(
      new NextRequest('http://localhost:3000/api/v1/notifications/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: parentCookie },
        body: JSON.stringify({
          inAppEnabled: true,
          emailEnabled: true,
          whatsappConsented: true,
          pushEnabled: false,
        }),
      }),
    );

    const sentWa = await dispatchConsentCheckedNotification(
      PARENT_ID,
      { channel: 'whatsapp', title: 'Exam reminder', detail: 'Science Friday' },
      'req-wa-2',
    );
    expect(sentWa.deliveryStatus).toBe('sent');

    // Stranger parent cannot fetch linked child's report
    const strangerReport = await parentReportGet(
      new NextRequest(
        `http://localhost:3000/api/v1/reports/parent?studentId=${STUDENT_ID}&period=weekly`,
        { headers: { Cookie: strangerParentCookie } },
      ),
    );
    expect(strangerReport.status).toBe(403);

    // Verified parent fetches child's monthly report
    const okReport = await parentReportGet(
      new NextRequest(
        `http://localhost:3000/api/v1/reports/parent?studentId=${STUDENT_ID}&period=monthly`,
        { headers: { Cookie: parentCookie } },
      ),
    );
    expect(okReport.status).toBe(200);
  });
});
