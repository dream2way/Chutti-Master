import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { SessionPayload } from '@/lib/auth/session';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth/session';
import { generateGeminiTutorResponse } from '@/lib/ai/gemini';
import { checkGradeAndStudyScope } from '@/lib/ai/grade-scope';
import { studentProfileUpdateSchema } from '@/lib/validation/schemas';
import {
  approveExamPaper,
  approveTeacherGradingReview,
  generateExamPaperDraft,
  getTeacherWorkspaceQueue,
  resetLocalExamState,
  startExamSubmission,
  submitExamAttempt,
} from '@/modules/assessments/exam-service';
import {
  computePaymentWebhookSignature,
  createPaymentOrder,
  manageUserSubscription,
  processSignedPaymentWebhook,
  resetLocalBillingState,
} from '@/modules/billing/billing-service';
import { findMatchingKnowledgeConcept } from '@/modules/curriculum/knowledge-bank';
import {
  dispatchConsentCheckedNotification,
  resetLocalNotificationState,
  updateNotificationPreferences,
} from '@/modules/notifications/notification-service';
import {
  getEligibleSubjectsForProfile,
  linkChildForParent,
  resetLocalProfileState,
  verifyLinkedParentForStudent,
} from '@/modules/users/profile-service';
import { GET as conceptsGet } from '@/app/api/v1/curriculum/concepts/route';
import { POST as sttPost } from '@/app/api/v1/ai/stt/route';

function makeSession(userId: string, roles: SessionPayload['roles']): SessionPayload {
  return {
    userId,
    email: `${userId}@chuttimaster.local`,
    fullName: `User ${userId.slice(-4)}`,
    roles,
    provider: 'local_dev',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
}

describe('Audit Bugfix Regressions', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    resetLocalProfileState();
    resetLocalExamState();
    resetLocalBillingState();
    resetLocalNotificationState();
    vi.restoreAllMocks();
  });

  it('rejects impossible calendar DOBs and enforces parent-child verification before access', async () => {
    expect(studentProfileUpdateSchema.safeParse({ dateOfBirth: '2013-02-31' }).success).toBe(false);
    expect(studentProfileUpdateSchema.safeParse({ dateOfBirth: '2013-02-28' }).success).toBe(true);

    const newParent = makeSession('00000000-0000-4000-8000-000000000088', ['parent']);
    const student = makeSession('00000000-0000-4000-8000-000000000001', ['student']);

    const linked = await linkChildForParent(newParent, 'student@chuttimaster.local', 'req-link-1');
    expect(linked.verified).toBe(false);

    const verified = await verifyLinkedParentForStudent(
      student,
      { parentUserId: newParent.userId },
      'req-verify-link',
    );
    expect(verified.verified).toBe(true);
  });

  it('enforces cross-teacher isolation, grade matching, and prevents exam timer-reset / retakes', async () => {
    const teacherA = makeSession('00000000-0000-4000-8000-000000000003', ['teacher']);
    const teacherB = makeSession('00000000-0000-4000-8000-000000000033', ['teacher']);
    const student8 = makeSession('00000000-0000-4000-8000-000000000001', ['student']);
    const student10 = makeSession('00000000-0000-4000-8000-000000000010', ['student']);

    const draft = await generateExamPaperDraft(
      teacherA,
      {
        examKind: 'weekly_test',
        title: 'Teacher A Algebra Test',
        subject: 'Mathematics',
        classLevel: '8',
        medium: 'english',
        durationMinutes: 20,
      },
      'req-ex-a',
    );

    await expect(approveExamPaper(teacherB, draft.id, 'req-ex-b-approve')).rejects.toThrow(
      /Access denied/,
    );
    await approveExamPaper(teacherA, draft.id, 'req-ex-a-approve');

    // Class 10 student cannot start Class 8 exam
    await expect(startExamSubmission(student10, draft.id, 'req-ex-grade-mismatch')).rejects.toThrow(
      /Class 8/,
    );

    // Timer-reset prevention: calling start twice while active resumes same submission & timer
    const firstStart = await startExamSubmission(student8, draft.id, 'req-ex-start-1', 1_000_000);
    const secondStart = await startExamSubmission(student8, draft.id, 'req-ex-start-2', 1_100_000);
    expect(secondStart.submissionId).toBe(firstStart.submissionId);
    expect(secondStart.expiresAt).toBe(firstStart.expiresAt);

    // Submit and verify cross-teacher queue & grading isolation
    const answers: Record<string, string> = {};
    for (const q of firstStart.exam.questions) {
      answers[q.id] = q.options?.[0] ?? 'Descriptive reasoning explanation for credit.';
    }
    await submitExamAttempt(student8, draft.id, firstStart.submissionId, answers, 'req-ex-sub', 1_105_000);

    // Retaking a completed non-daily exam is blocked
    await expect(startExamSubmission(student8, draft.id, 'req-ex-retake', 1_200_000)).rejects.toThrow(
      /already attempted or completed/,
    );

    const queueB = await getTeacherWorkspaceQueue(teacherB);
    expect(queueB.gradingReviews.some((r) => r.submissionId === firstStart.submissionId)).toBe(false);

    const queueA = await getTeacherWorkspaceQueue(teacherA);
    const targetReview = queueA.gradingReviews.find((r) => r.submissionId === firstStart.submissionId);
    expect(targetReview).toBeDefined();

    await expect(
      approveTeacherGradingReview(
        teacherB,
        targetReview!.id,
        { finalScore: 3, teacherNotes: 'Cross-teacher attempt' },
        'req-grade-b',
      ),
    ).rejects.toThrow(/Access denied/);
  });

  it('prevents webhook plan-amount tampering and free subscription renewal after cancel/refund', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://demo-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';

    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes('/rest/v1/payment_events')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes('/rest/v1/payment_orders?select=')) {
        return new Response(
          JSON.stringify([
            { id: 'db-ord-free', payer_user_id: 'user-1', amount_paise: 0, status: 'created' },
          ]),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify([]), { status: 201 });
    }) as typeof fetch;

    const tamperedBody = JSON.stringify({
      eventId: 'evt-tamper-1',
      eventType: 'payment.paid',
      orderId: 'ord_free_1',
      planCode: 'school-annual',
    });

    await expect(
      processSignedPaymentWebhook(
        { rawBody: tamperedBody, signatureHeader: computePaymentWebhookSignature(tamperedBody) },
        'req-tamper',
      ),
    ).rejects.toThrow(/does not match payment order amount/);

    // Local mode: cancel blocks free renew
    process.env.NEXT_PUBLIC_SUPABASE_URL = '';
    process.env.SUPABASE_SERVICE_ROLE_KEY = '';
    const parent = makeSession('00000000-0000-4000-8000-000000000002', ['parent']);
    const order = await createPaymentOrder(parent, { planCode: 'parent-yearly', method: 'upi' }, 'req-ord');
    const paidBody = JSON.stringify({
      eventId: 'evt-ok-1',
      eventType: 'payment.paid',
      orderId: order.id,
      planCode: 'parent-yearly',
    });
    await processSignedPaymentWebhook(
      { rawBody: paidBody, signatureHeader: computePaymentWebhookSignature(paidBody) },
      'req-paid-ok',
    );
    await manageUserSubscription(parent, { action: 'cancel' }, 'req-cancel');
    await expect(manageUserSubscription(parent, { action: 'renew' }, 'req-renew-blocked')).rejects.toThrow(
      /Cannot renew/,
    );
  });

  it('respects in_app notification preference opt-out', async () => {
    const user = makeSession('00000000-0000-4000-8000-000000000001', ['student']);
    await updateNotificationPreferences(
      user,
      { inAppEnabled: false, emailEnabled: true, whatsappConsented: false, pushEnabled: false },
      'req-inapp-off',
    );
    const res = await dispatchConsentCheckedNotification(
      user.userId,
      { channel: 'in_app', title: 'Test', detail: 'Should be blocked' },
      'req-inapp-send',
    );
    expect(res.deliveryStatus).toBe('blocked_no_consent');
  });

  it('fixes +1/+2 scope detection, Class 9 & Class 10 English-medium curriculum, Social Science sections, and STT/Gemini failovers', async () => {
    const plusOne = checkGradeAndStudyScope({
      question: '+1 physics rotational motion',
      subject: 'Science',
      classLevel: '8',
      medium: 'english',
    });
    expect(plusOne.allowed).toBe(false);
    expect(plusOne.reason).toBe('other_grade_requested');

    const c9Subjects = getEligibleSubjectsForProfile({
      userId: 'stu-c9',
      fullName: 'Class 9 Student',
      email: 'c9@chuttimaster.local',
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '9',
      medium: 'english',
      preferences: {
        preferSimpleExplanations: true,
        slowLearningMode: false,
        enableReminders: true,
        reduceAnimations: false,
        preferredExplanationLanguage: 'English',
      },
      verifiedParentNames: [],
    });
    const mathC9 = c9Subjects.subjects.find((s) => s.name === 'Mathematics');
    expect(mathC9?.chapters.length).toBeGreaterThan(0);
    expect(
      mathC9?.chapters.every((c) => c.id.startsWith('c9-') || c.id.includes('-cls-9-')),
    ).toBe(true);

    const engMedMath = await findMatchingKnowledgeConcept({
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '10',
      medium: 'english',
      subject: 'Mathematics',
      question: 'Thales Theorem',
    });
    expect(engMedMath).not.toBeNull();

    const c10Cookie = `${SESSION_COOKIE_NAME}=${await signSessionToken({
      userId: '00000000-0000-4000-8000-000000000010',
      email: 'tamil10.student@chuttimaster.local',
      fullName: 'Arjun T.',
      roles: ['student'],
      provider: 'local_dev',
    })}`;

    // Social Science Chapter 2 = Geography (units 11..17), Chapter 99 = []
    const geoRes = await conceptsGet(
      new NextRequest('http://localhost:3000/api/v1/curriculum/concepts?subject=Social%20Science&chapter=2', {
        headers: { Cookie: c10Cookie },
      }),
    );
    const geoJson = (await geoRes.json()) as { data: { concepts: Array<{ chapterNumber: number }> } };
    expect(geoJson.data.concepts.length).toBeGreaterThan(0);
    expect(geoJson.data.concepts.every((c) => c.chapterNumber >= 11 && c.chapterNumber <= 17)).toBe(true);

    const emptyChapRes = await conceptsGet(
      new NextRequest('http://localhost:3000/api/v1/curriculum/concepts?subject=Mathematics&chapter=99', {
        headers: { Cookie: c10Cookie },
      }),
    );
    const emptyChapJson = (await emptyChapRes.json()) as { data: { concepts: unknown[] } };
    expect(emptyChapJson.data.concepts).toHaveLength(0);

    // Gemini tutor failover on network throw + OpenAI STT fallback to Gemini STT
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    process.env.OPENAI_API_KEY = 'test-openai-key';

    let callIdx = 0;
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes('api.openai.com/v1/audio/transcriptions')) {
        return new Response(JSON.stringify({ error: 'quota' }), { status: 429 });
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        callIdx += 1;
        if (callIdx === 1) {
          throw new Error('Transient network error');
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: 'Fallback transcript or reply' }],
                },
              },
            ],
            usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 10 },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const tutorRes = await generateGeminiTutorResponse({
      question: 'Explain Euclid lemma',
      subject: 'Mathematics',
      mode: 'simple',
      classLevel: '10',
      medium: 'english',
      preferredLanguage: 'English',
      slowLearningMode: false,
      chunks: [],
    });
    expect(tutorRes?.modelName).toBe('gemini-3.5-flash');

    const form = new FormData();
    form.append('audio', new File([Buffer.from('webm-audio')], 'voice.webm', { type: 'audio/webm' }));
    form.append('language', 'en-IN');
    const sttRes = await sttPost(
      new NextRequest('http://localhost:3000/api/v1/ai/stt', {
        method: 'POST',
        headers: { Cookie: c10Cookie },
        body: form,
      }),
    );
    expect(sttRes.status).toBe(200);
    const sttJson = (await sttRes.json()) as { data: { mode: string; transcript: string } };
    expect(sttJson.data.mode).toBe('gemini-3.8-flash');
    expect(sttJson.data.transcript).toBe('Fallback transcript or reply');
  });
});
