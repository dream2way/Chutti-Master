import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { signSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { resetLocalDevAuthState } from '@/modules/authentication/service';
import { resetLocalProfileState } from '@/modules/users/profile-service';
import {
  resetLocalCurriculumState,
  retrievePermittedChunks,
} from '@/modules/curriculum/repository';
import { resetLocalTeacherState } from '@/modules/schools/teacher-service';
import { resetLocalSchoolState } from '@/modules/schools/school-service';
import { resetLocalAdminState } from '@/modules/admin/admin-service';
import {
  computePaymentWebhookSignature,
  resetLocalBillingState,
} from '@/modules/billing/billing-service';
import {
  resetLocalNotificationState,
  updateNotificationPreferences,
} from '@/modules/notifications/notification-service';
import { POST as invitationsPost } from '@/app/api/v1/invitations/route';
import { POST as acceptInvitePost } from '@/app/api/v1/invitations/accept/route';
import { PATCH as studentProfilePatch, GET as studentProfileGet } from '@/app/api/v1/students/profile/route';
import { POST as curriculumUploadPost } from '@/app/api/v1/curriculum/upload/route';
import { PATCH as curriculumPatch } from '@/app/api/v1/curriculum/catalogue/[id]/route';
import {
  GET as teacherAssignmentsGet,
  POST as teacherAssignmentsPost,
} from '@/app/api/v1/teacher/assignments/route';
import { GET as teacherReportsGet } from '@/app/api/v1/teacher/reports/route';
import { POST as schoolRegisterPost } from '@/app/api/v1/schools/register/route';
import { POST as schoolMembersPost } from '@/app/api/v1/schools/members/route';
import { PATCH as schoolSettingsPatch } from '@/app/api/v1/schools/settings/route';
import { PATCH as adminConfigPatch } from '@/app/api/v1/admin/config/route';
import { POST as paymentOrderPost } from '@/app/api/v1/payments/orders/route';
import { POST as paymentWebhookPost } from '@/app/api/v1/payments/webhook/route';
import { POST as subscriptionManagePost } from '@/app/api/v1/subscriptions/manage/route';
import { POST as notificationQueuePost } from '@/app/api/v1/notifications/queue/route';
import type { UserRole } from '@/types/domain';

const STUDENT_ID = '00000000-0000-4000-8000-000000000001';
const TEACHER_ID = '00000000-0000-4000-8000-000000000003';
const PRINCIPAL_ID = '00000000-0000-4000-8000-000000000004';
const REVIEWER_ID = '00000000-0000-4000-8000-000000000005';
const ADMIN_ID = '00000000-0000-4000-8000-000000000006';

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

describe('Roadmap Phase 3–14 Completions', () => {
  beforeEach(() => {
    resetLocalDevAuthState();
    resetLocalProfileState();
    resetLocalCurriculumState();
    resetLocalTeacherState();
    resetLocalSchoolState();
    resetLocalAdminState();
    resetLocalBillingState();
    resetLocalNotificationState();
  });

  it('enforces invitation role/tenant boundaries and single-use acceptance', async () => {
    const adminCookie = await cookieFor(ADMIN_ID, 'admin@chuttimaster.local', 'Admin', ['super_admin']);
    const principalCookie = await cookieFor(
      PRINCIPAL_ID,
      'principal@chuttimaster.local',
      'Dr. Sundar V.',
      ['principal'],
    );

    // Principal cannot invite super_admin
    const blockedSuper = await invitationsPost(
      new NextRequest('http://localhost:3000/api/v1/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: principalCookie },
        body: JSON.stringify({
          email: 'rogue@example.com',
          targetRole: 'super_admin',
          confirmed: true,
        }),
      }),
    );
    expect(blockedSuper.status).toBe(403);

    // Super Admin controlled provisioning requires confirmed: true
    const unconfirmedAdminInvite = await invitationsPost(
      new NextRequest('http://localhost:3000/api/v1/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify({
          email: 'newadmin@chuttimaster.local',
          targetRole: 'super_admin',
        }),
      }),
    );
    expect(unconfirmedAdminInvite.status).toBe(400);

    // Super Admin invites new Principal for Bharathi School
    const createRes = await invitationsPost(
      new NextRequest('http://localhost:3000/api/v1/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify({
          email: 'invited.principal@school.edu.in',
          targetRole: 'principal',
          schoolId: 'school-bharathi-01',
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      data: { inviteToken: string };
    };

    const acceptRes = await acceptInvitePost(
      new NextRequest('http://localhost:3000/api/v1/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: createdJson.data.inviteToken,
          fullName: 'Dr. Kavya R.',
          password: 'Password@2026',
        }),
      }),
    );
    expect(acceptRes.status).toBe(201);
    const acceptedJson = (await acceptRes.json()) as {
      data: { user: { roles: UserRole[] }; redirectTo: string };
    };
    expect(acceptedJson.data.user.roles).toContain('principal');
    expect(acceptedJson.data.redirectTo).toBe('/principal');

    // Replay of same token is rejected
    const replayRes = await acceptInvitePost(
      new NextRequest('http://localhost:3000/api/v1/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: createdJson.data.inviteToken,
          fullName: 'Replay',
          password: 'Password@2026',
        }),
      }),
    );
    expect(replayRes.status).toBe(409);
  });

  it('validates and persists student date of birth', async () => {
    const studentCookie = await cookieFor(STUDENT_ID, 'student@chuttimaster.local', 'Ananya K.', ['student']);

    const invalidDob = await studentProfilePatch(
      new NextRequest('http://localhost:3000/api/v1/students/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: studentCookie },
        body: JSON.stringify({ dateOfBirth: '1980-01-01' }),
      }),
    );
    expect(invalidDob.status).toBe(400);

    const validDob = await studentProfilePatch(
      new NextRequest('http://localhost:3000/api/v1/students/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: studentCookie },
        body: JSON.stringify({ dateOfBirth: '2013-06-15' }),
      }),
    );
    expect(validDob.status).toBe(200);

    const profileRes = await studentProfileGet(
      new NextRequest('http://localhost:3000/api/v1/students/profile', {
        headers: { cookie: studentCookie },
      }),
    );
    const profileJson = (await profileRes.json()) as {
      data: { profile: { dateOfBirth: string } };
    };
    expect(profileJson.data.profile.dateOfBirth).toBe('2013-06-15');
  });

  it('validates PDF magic header, blocks unapproved chunks from AI retrieval, and promotes on publish', async () => {
    const reviewerCookie = await cookieFor(
      REVIEWER_ID,
      'reviewer@chuttimaster.local',
      'Arul M.',
      ['curriculum_reviewer'],
    );

    const fakeBase64 = Buffer.from('<html>not a pdf</html>').toString('base64');
    const badUpload = await curriculumUploadPost(
      new NextRequest('http://localhost:3000/api/v1/curriculum/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: reviewerCookie },
        body: JSON.stringify({
          classLevel: '8',
          medium: 'english',
          subject: 'Science',
          editionYear: '2026-27',
          fileName: 'fake.pdf',
          base64Pdf: fakeBase64,
        }),
      }),
    );
    expect(badUpload.status).toBe(400);

    const validPdfBase64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n').toString('base64');
    const goodUpload = await curriculumUploadPost(
      new NextRequest('http://localhost:3000/api/v1/curriculum/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: reviewerCookie },
        body: JSON.stringify({
          classLevel: '8',
          medium: 'english',
          subject: 'Science',
          editionYear: '2026-27',
          fileName: 'class8-science-force.pdf',
          base64Pdf: validPdfBase64,
          extractedPages: [
            {
              pageNumber: 1,
              chapterTitle: 'Force and Pressure',
              topics: ['Atmospheric pressure'],
              text: 'Pressure is defined as force acting per unit area.',
            },
            {
              pageNumber: 3,
              chapterTitle: 'Friction',
              topics: ['Sliding friction'],
              text: 'Short note',
            },
          ],
        }),
      }),
    );
    expect(goodUpload.status).toBe(201);
    const uploadJson = (await goodUpload.json()) as {
      data: {
        row: { id: string; workflowStatus: string; licenceStatus: string };
        report: { missingPages: number[]; ocrWarnings: string[] };
      };
    };
    expect(uploadJson.data.row.workflowStatus).toBe('review_required');
    expect(uploadJson.data.row.licenceStatus).toBe('pending_verification');
    expect(uploadJson.data.report.missingPages).toEqual([2]);
    expect(uploadJson.data.report.ocrWarnings.length).toBeGreaterThan(0);

    // Must NOT be retrievable before clearing & publishing
    const beforePublish = await retrievePermittedChunks({
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '8',
      medium: 'english',
      subject: 'Science',
      question: 'What is pressure?',
    });
    expect(beforePublish.chunks).toHaveLength(0);

    // Approve + clear, then publish
    await curriculumPatch(
      new NextRequest(`http://localhost:3000/api/v1/curriculum/catalogue/${uploadJson.data.row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: reviewerCookie },
        body: JSON.stringify({ workflowStatus: 'approved', licenceStatus: 'cleared' }),
      }),
      { params: Promise.resolve({ id: uploadJson.data.row.id }) },
    );
    await curriculumPatch(
      new NextRequest(`http://localhost:3000/api/v1/curriculum/catalogue/${uploadJson.data.row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: reviewerCookie },
        body: JSON.stringify({ workflowStatus: 'published', licenceStatus: 'cleared' }),
      }),
      { params: Promise.resolve({ id: uploadJson.data.row.id }) },
    );

    const afterPublish = await retrievePermittedChunks({
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '8',
      medium: 'english',
      subject: 'Science',
      question: 'What is pressure?',
    });
    expect(afterPublish.chunks.length).toBe(2);
    expect(afterPublish.citations[0]?.chapterTitle).toBe('Force and Pressure');
  });

  it('enforces teacher assigned-class isolation and supports assignments + CSV reports', async () => {
    const teacherCookie = await cookieFor(TEACHER_ID, 'teacher@chuttimaster.local', 'Meenakshi R.', ['teacher']);

    // Cannot view another teacher's class
    const forbiddenClass = await teacherAssignmentsGet(
      new NextRequest('http://localhost:3000/api/v1/teacher/assignments?classId=cls-10a-other', {
        headers: { cookie: teacherCookie },
      }),
    );
    expect(forbiddenClass.status).toBe(403);

    const createAsg = await teacherAssignmentsPost(
      new NextRequest('http://localhost:3000/api/v1/teacher/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: teacherCookie },
        body: JSON.stringify({
          classId: 'cls-8a-math',
          title: 'Identities Practice 2',
          subject: 'Mathematics',
          dueDate: '2026-12-22',
          instructions: 'Complete questions 1 to 5.',
        }),
      }),
    );
    expect(createAsg.status).toBe(201);

    const csvRes = await teacherReportsGet(
      new NextRequest('http://localhost:3000/api/v1/teacher/reports?format=csv', {
        headers: { cookie: teacherCookie },
      }),
    );
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain('Class,Subject,Student');
    expect(csvText).toContain('Ananya K.');
    expect(csvText).not.toContain('Unassigned Student');
  });

  it('supports school registration, tenant-isolated member verification, settings, admin config, refunds & queued notifications', async () => {
    const principalCookie = await cookieFor(
      PRINCIPAL_ID,
      'principal@chuttimaster.local',
      'Dr. Sundar V.',
      ['principal'],
    );
    const adminCookie = await cookieFor(ADMIN_ID, 'admin@chuttimaster.local', 'Admin', ['super_admin']);

    // Tenant-isolated teacher verification
    const verifyRes = await schoolMembersPost(
      new NextRequest('http://localhost:3000/api/v1/schools/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: principalCookie },
        body: JSON.stringify({
          action: 'verify_teacher',
          memberName: 'Karthik S.',
          memberEmail: 'karthik.teacher@bharathi.edu.in',
        }),
      }),
    );
    expect(verifyRes.status).toBe(200);

    // Cross-tenant member modification blocked
    const crossTenantRes = await schoolMembersPost(
      new NextRequest('http://localhost:3000/api/v1/schools/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: principalCookie },
        body: JSON.stringify({
          action: 'verify_teacher',
          memberName: 'Ramesh P.',
          memberEmail: 'ramesh@kaveri.edu.in',
        }),
      }),
    );
    expect(crossTenantRes.status).toBe(403);

    const settingsRes = await schoolSettingsPatch(
      new NextRequest('http://localhost:3000/api/v1/schools/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: principalCookie },
        body: JSON.stringify({
          academicYear: '2026-27',
          allowSchoolSyllabus: true,
          principalAlertsEnabled: true,
          defaultExplanationLanguage: 'Tamil',
        }),
      }),
    );
    expect(settingsRes.status).toBe(200);

    // Register a new school (starts unverified)
    const regSchoolRes = await schoolRegisterPost(
      new NextRequest('http://localhost:3000/api/v1/schools/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: principalCookie },
        body: JSON.stringify({
          name: 'Thiruvalluvar Vidyalaya',
          code: 'TN-TVV-009',
          city: 'Coimbatore',
          mediums: ['tamil', 'english'],
        }),
      }),
    );
    expect(regSchoolRes.status).toBe(201);
    const regSchoolJson = (await regSchoolRes.json()) as { data: { school: { verified: boolean } } };
    expect(regSchoolJson.data.school.verified).toBe(false);

    // Super Admin AI Config update
    const configRes = await adminConfigPatch(
      new NextRequest('http://localhost:3000/api/v1/admin/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify({
          defaultModel: 'gpt-4.1-mini',
          maxTokensPerTurn: 900,
          dailyFreeQuota: 40,
          strictGroundingRequired: true,
          confirmed: true,
          reason: 'Board revision token limit bump',
        }),
      }),
    );
    expect(configRes.status).toBe(200);

    // Billing lifecycle: pay -> refund
    const orderRes = await paymentOrderPost(
      new NextRequest('http://localhost:3000/api/v1/payments/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: principalCookie },
        body: JSON.stringify({ planCode: 'school-annual', method: 'upi' }),
      }),
    );
    const orderJson = (await orderRes.json()) as { data: { order: { id: string } } };
    const webhookBody = JSON.stringify({
      eventId: 'evt-paid-refund-test',
      eventType: 'payment.paid',
      orderId: orderJson.data.order.id,
    });
    await paymentWebhookPost(
      new NextRequest('http://localhost:3000/api/v1/payments/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-payment-signature': computePaymentWebhookSignature(webhookBody),
        },
        body: webhookBody,
      }),
    );

    const refundRes = await subscriptionManagePost(
      new NextRequest('http://localhost:3000/api/v1/subscriptions/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: principalCookie },
        body: JSON.stringify({
          action: 'refund',
          orderId: orderJson.data.order.id,
          reason: 'Duplicate test order',
        }),
      }),
    );
    expect(refundRes.status).toBe(200);
    const refundJson = (await refundRes.json()) as {
      data: { subscription: { status: string }; refundedOrderId: string };
    };
    expect(refundJson.data.subscription.status).toBe('cancelled');
    expect(refundJson.data.refundedOrderId).toBe(orderJson.data.order.id);

    // Queued templated notification respecting WhatsApp consent
    const queueBlocked = await notificationQueuePost(
      new NextRequest('http://localhost:3000/api/v1/notifications/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify({
          templateCode: 'principal_alert',
          channel: 'whatsapp',
          targetUserId: STUDENT_ID,
          variables: { topic: 'Exam week', detail: 'Timetable updated' },
        }),
      }),
    );
    expect(queueBlocked.status).toBe(201);
    const blockedJson = (await queueBlocked.json()) as {
      data: { processed: { blockedCount: number; sentCount: number } };
    };
    expect(blockedJson.data.processed.blockedCount).toBe(1);

    // Grant WhatsApp consent and queue again
    await updateNotificationPreferences(
      {
        userId: STUDENT_ID,
        email: 'student@chuttimaster.local',
        fullName: 'Ananya',
        roles: ['student'],
        provider: 'local_dev',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      { inAppEnabled: true, emailEnabled: true, whatsappConsented: true, pushEnabled: false },
      'req-consent',
    );
    const queueSent = await notificationQueuePost(
      new NextRequest('http://localhost:3000/api/v1/notifications/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: adminCookie },
        body: JSON.stringify({
          templateCode: 'exam_reminder',
          channel: 'whatsapp',
          targetUserId: STUDENT_ID,
          variables: { subject: 'Mathematics', when: 'Friday 10 AM' },
        }),
      }),
    );
    const sentJson = (await queueSent.json()) as {
      data: { processed: { sentCount: number } };
    };
    expect(sentJson.data.processed.sentCount).toBe(1);
  });
});
