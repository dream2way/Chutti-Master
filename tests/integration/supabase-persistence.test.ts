import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionPayload } from '@/lib/auth/session';
import {
  computePaymentWebhookSignature,
  createPaymentOrder,
  processSignedPaymentWebhook,
} from '@/modules/billing/billing-service';
import {
  applyAdminDecision,
  getAdminOverview,
  resetLocalAdminState,
  updatePlatformAiConfig,
} from '@/modules/admin/admin-service';
import { approveSchoolSyllabus } from '@/modules/schools/school-service';
import {
  dispatchConsentCheckedNotification,
  updateNotificationPreferences,
} from '@/modules/notifications/notification-service';
import {
  askAiTeacher,
  deleteStudentConversationTurn,
  listStudentConversationHistory,
  purgeStudentConversationHistory,
  resetLocalConversationHistory,
} from '@/modules/ai-teacher/service';
import { ForbiddenError } from '@/lib/security/api-response';
import {
  deleteStudentMedia,
  listStudentMedia,
  resetLocalMediaStore,
  validateAndStoreHomeworkImage,
} from '@/lib/storage/media';
import {
  addStudentStudyTask,
  deleteStudentStudyTask,
  getParentChildReport,
  listStudentStudyTasks,
  resetLocalReportsState,
  toggleStudentStudyTask,
} from '@/modules/reports/reports-service';
import {
  createTeacherAssignment,
  getTeacherPortalData,
  resetLocalTeacherState,
  reviewHomeworkSubmission,
} from '@/modules/schools/teacher-service';
import {
  approveExamPaper,
  approveTeacherGradingReview,
  autosaveExamAnswers,
  generateExamPaperDraft,
  generateStudentPracticeQuiz,
  getTeacherWorkspaceQueue,
  listStudentExamSubmissions,
  listStudentInProgressAttempts,
  resetLocalExamState,
  startExamSubmission,
  submitExamAttempt,
} from '@/modules/assessments/exam-service';
import {
  getStudentProgressSnapshot,
  resetLocalProgressState,
  toggleLessonCompletion,
} from '@/modules/learning/progress-service';
import {
  evaluateEnglishPractice,
  listEnglishPracticeHistory,
  resetLocalEnglishPracticeHistory,
} from '@/modules/ai-teacher/multimodal';

function makeSession(userId: string, roles: SessionPayload['roles']): SessionPayload {
  return {
    userId,
    email: `${userId}@chuttimaster.local`,
    fullName: 'Supabase Test Actor',
    roles,
    provider: 'supabase',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
}

describe('Supabase REST Persistence Adapter Integration (Mocked Fetch)', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    resetLocalConversationHistory();
    resetLocalMediaStore();
    resetLocalReportsState();
    resetLocalTeacherState();
    resetLocalExamState();
    resetLocalProgressState();
    resetLocalEnglishPracticeHistory();
    resetLocalAdminState();
    vi.restoreAllMocks();
  });

  function enableSupabaseMockEnv() {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://demo-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-test-key-value';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key-value';
  }

  it('persists payment orders, webhook idempotency, invoices, and subscriptions to Supabase REST', async () => {
    enableSupabaseMockEnv();
    const calls: Array<{ url: string; method: string; body?: unknown }> = [];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method, body });

      if (url.includes('/rest/v1/payment_events?select=id')) {
        const isReplay = calls.filter((c) => c.url.includes('/rest/v1/payment_events?select=id')).length > 1;
        return new Response(JSON.stringify(isReplay ? [{ id: 'evt-row-1' }] : []), { status: 200 });
      }
      if (url.includes('/rest/v1/payment_orders?select=id')) {
        return new Response(
          JSON.stringify([{ id: 'db-ord-1', payer_user_id: 'user-1', amount_paise: 29900, status: 'created' }]),
          { status: 200 },
        );
      }
      if (url.includes('/rest/v1/plans?select=id')) {
        return new Response(JSON.stringify([{ id: 'plan-uuid-1' }]), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 201 });
    }) as typeof fetch;

    const session = makeSession('user-1', ['parent']);
    const order = await createPaymentOrder(session, { planCode: 'student-monthly', method: 'upi' }, 'req-1');
    expect(order.amountPaise).toBe(29900);
    expect(calls.some((c) => c.url.endsWith('/rest/v1/payment_orders') && c.method === 'POST')).toBe(true);

    const rawBody = JSON.stringify({
      eventId: 'evt-supa-1',
      eventType: 'payment.paid',
      orderId: order.id,
      planCode: 'student-monthly',
    });
    const first = await processSignedPaymentWebhook(
      { rawBody, signatureHeader: computePaymentWebhookSignature(rawBody) },
      'req-2',
    );
    expect(first.duplicate).toBe(false);
    expect(first.orderStatus).toBe('paid');
    expect(calls.some((c) => c.url.endsWith('/rest/v1/invoices') && c.method === 'POST')).toBe(true);
    expect(calls.some((c) => c.url.endsWith('/rest/v1/subscriptions') && c.method === 'POST')).toBe(true);

    const replay = await processSignedPaymentWebhook(
      { rawBody, signatureHeader: computePaymentWebhookSignature(rawBody) },
      'req-3',
    );
    expect(replay.duplicate).toBe(true);
  });

  it('writes immutable audit_logs on admin decisions and enforces school_id isolation on syllabus approval', async () => {
    enableSupabaseMockEnv();
    const calls: Array<{ url: string; method: string; body?: unknown }> = [];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method, body });

      if (url.includes('/rest/v1/school_members?select=school_id')) {
        return new Response(JSON.stringify([{ school_id: 'school-a' }]), { status: 200 });
      }
      if (url.includes('/rest/v1/source_documents?select=id,school_id')) {
        return new Response(
          JSON.stringify([{ id: 'syl-b', school_id: 'school-b', class_level: '8', subject_name: 'Science' }]),
          { status: 200 },
        );
      }
      if (url.includes('/rest/v1/notification_preferences?select=*')) {
        return new Response(
          JSON.stringify([{ in_app_enabled: true, email_enabled: true, whatsapp_consented: true, push_enabled: false }]),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const admin = makeSession('admin-1', ['super_admin']);
    const decision = await applyAdminDecision(
      admin,
      'school-a',
      { action: 'approve', confirmed: true, reason: 'Verified UDISE documents' },
      'req-adm-1',
    );
    expect(decision.audit.action).toBe('admin.queue.approve');
    expect(calls.some((c) => c.url.endsWith('/rest/v1/audit_logs') && c.method === 'POST')).toBe(true);

    const principalA = makeSession('principal-a', ['principal']);
    await expect(approveSchoolSyllabus(principalA, 'syl-b', 'req-syl-1')).rejects.toThrow(
      'Access denied',
    );

    const prefs = await updateNotificationPreferences(
      makeSession('parent-1', ['parent']),
      { inAppEnabled: true, emailEnabled: true, whatsappConsented: true, pushEnabled: false },
      'req-pref-1',
    );
    expect(prefs.whatsappConsented).toBe(true);

    const notif = await dispatchConsentCheckedNotification(
      'parent-1',
      { channel: 'whatsapp', title: 'Weekly Update', detail: 'Summary ready' },
      'req-notif-1',
    );
    expect(notif.deliveryStatus).toBe('sent');
    expect(calls.some((c) => c.url.endsWith('/rest/v1/notifications') && c.method === 'POST')).toBe(true);
  });

  it('provisions missing demo profile and persists AI Teacher conversations, messages, and telemetry to Supabase REST', async () => {
    enableSupabaseMockEnv();
    process.env.GEMINI_API_KEY = '';
    process.env.OPENAI_API_KEY = '';
    resetLocalConversationHistory();

    const calls: Array<{ url: string; method: string; body?: unknown }> = [];
    const storedProfiles = new Set<string>();
    const storedConversations: Array<{
      id: string;
      student_user_id: string;
      subject_name: string;
      tutor_mode: string;
      title: string;
      retained_until: string;
      created_at: string;
    }> = [];
    const storedMessages: Array<{
      id: string;
      conversation_id: string;
      role: string;
      content: string;
      language?: string;
      created_at: string;
    }> = [];
    const storedAiRequests: Array<Record<string, unknown>> = [];
    const storedUsageEvents: Array<Record<string, unknown>> = [];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method, body });

      if (url.includes('/auth/v1/admin/users') && method === 'POST') {
        return new Response(JSON.stringify({ id: (body as { id?: string })?.id ?? 'demo-id' }), {
          status: 200,
        });
      }

      if (url.includes('/rest/v1/profiles')) {
        if (method === 'GET') {
          const match = url.match(/[?&]id=eq\.([^&]+)/);
          const id = match ? decodeURIComponent(match[1]) : '';
          return new Response(
            JSON.stringify(storedProfiles.has(id) ? [{ id, full_name: 'Arjun T.', email: 'tamil10.student@chuttimaster.local' }] : []),
            { status: 200 },
          );
        }
        if (method === 'POST') {
          const id = (body as { id?: string })?.id;
          if (id) storedProfiles.add(id);
          return new Response(JSON.stringify([]), { status: 201 });
        }
      }

      if (
        url.includes('/rest/v1/student_profiles') ||
        url.includes('/rest/v1/learning_preferences') ||
        url.includes('/rest/v1/student_profile_change_requests') ||
        url.includes('/rest/v1/curriculum_chunks') ||
        url.includes('/rest/v1/curriculum_concepts')
      ) {
        return new Response(JSON.stringify([]), { status: 200 });
      }

      if (url.includes('/rest/v1/conversations')) {
        if (method === 'POST') {
          const row = body as {
            id: string;
            student_user_id: string;
            subject_name: string;
            tutor_mode: string;
            title: string;
            retained_until: string;
          };
          storedConversations.push({
            ...row,
            created_at: new Date().toISOString(),
          });
          return new Response(JSON.stringify([]), { status: 201 });
        }

        if (method === 'GET') {
          if (url.includes('select=id,student_user_id&id=eq.')) {
            const idMatch = url.match(/[?&]id=eq\.([^&]+)/);
            const targetId = idMatch ? decodeURIComponent(idMatch[1]) : '';
            const found = storedConversations
              .filter((c) => c.id === targetId)
              .map((c) => ({ id: c.id, student_user_id: c.student_user_id }));
            return new Response(JSON.stringify(found), { status: 200 });
          }

          const userMatch = url.match(/student_user_id=eq\.([^&]+)/);
          const targetUser = userMatch ? decodeURIComponent(userMatch[1]) : '';
          const hydrated = storedConversations
            .filter((c) => c.student_user_id === targetUser)
            .map((c) => ({
              ...c,
              messages: storedMessages.filter((m) => m.conversation_id === c.id),
            }));
          return new Response(JSON.stringify(hydrated), { status: 200 });
        }

        if (method === 'DELETE') {
          const idMatch = url.match(/[?&]id=eq\.([^&]+)/);
          const userMatch = url.match(/[?&]student_user_id=eq\.([^&]+)/);
          const targetId = idMatch ? decodeURIComponent(idMatch[1]) : null;
          const targetUser = userMatch ? decodeURIComponent(userMatch[1]) : null;
          const removed: Array<{ id: string }> = [];
          for (let i = storedConversations.length - 1; i >= 0; i -= 1) {
            const row = storedConversations[i];
            const matchesId = !targetId || row.id === targetId;
            const matchesUser = !targetUser || row.student_user_id === targetUser;
            if (matchesId && matchesUser) {
              removed.push({ id: row.id });
              storedConversations.splice(i, 1);
            }
          }
          return new Response(JSON.stringify(removed), { status: 200 });
        }
      }

      if (url.includes('/rest/v1/messages') && method === 'POST') {
        const rows = Array.isArray(body) ? body : [body];
        for (const r of rows) {
          const msg = r as {
            conversation_id: string;
            role: string;
            content: string;
            language?: string;
          };
          storedMessages.push({
            id: `msg-${storedMessages.length + 1}`,
            ...msg,
            created_at: new Date().toISOString(),
          });
        }
        return new Response(JSON.stringify([]), { status: 201 });
      }

      if (url.includes('/rest/v1/ai_requests') && method === 'POST') {
        storedAiRequests.push(body as Record<string, unknown>);
        return new Response(JSON.stringify([]), { status: 201 });
      }

      if (url.includes('/rest/v1/ai_usage_events') && method === 'POST') {
        storedUsageEvents.push(body as Record<string, unknown>);
        return new Response(JSON.stringify([]), { status: 201 });
      }

      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const studentId = '00000000-0000-4000-8000-000000000010';
    const session = makeSession(studentId, ['student']);

    const reply = await askAiTeacher(
      session,
      {
        question: 'Explain Thales Theorem for Class 10',
        mode: 'simple',
        subject: 'Mathematics',
      },
      'req-chat-1',
    );
    expect(reply.replyText.length).toBeGreaterThan(10);

    expect(calls.some((c) => c.url.includes('/auth/v1/admin/users') && c.method === 'POST')).toBe(true);
    expect(calls.some((c) => c.url.includes('/rest/v1/profiles?on_conflict=id') && c.method === 'POST')).toBe(true);
    expect(storedConversations).toHaveLength(1);
    expect(storedMessages).toHaveLength(2);
    expect(storedAiRequests).toHaveLength(1);
    expect(storedAiRequests[0].conversation_id).toBe(storedConversations[0].id);
    expect(storedUsageEvents).toHaveLength(1);

    const history = await listStudentConversationHistory(studentId);
    expect(history).toHaveLength(1);
    expect(history[0].id).toBe(storedConversations[0].id);
    expect(history[0].question).toBe('Explain Thales Theorem for Class 10');
    expect(history[0].replyText).toBe(reply.replyText);
    expect(history[0].subject).toBe('Mathematics');
    expect(history[0].mode).toBe('simple');
    expect(Array.isArray(history[0].citations)).toBe(true);
    expect(history[0].retainedUntil).toBeTruthy();

    await expect(
      deleteStudentConversationTurn('other-student-id', history[0].id, 'req-del-forbidden'),
    ).rejects.toThrow(ForbiddenError);

    const delOwner = await deleteStudentConversationTurn(studentId, history[0].id, 'req-del-owner');
    expect(delOwner).toEqual({ deleted: true, id: history[0].id });
    expect(await listStudentConversationHistory(studentId)).toHaveLength(0);

    await askAiTeacher(
      session,
      {
        question: 'Explain Pythagoras Theorem',
        mode: 'simple',
        subject: 'Mathematics',
      },
      'req-chat-2',
    );
    expect(storedConversations).toHaveLength(1);

    const purged = await purgeStudentConversationHistory(studentId, 'req-purge-1');
    expect(purged.deletedCount).toBe(1);
    expect(await listStudentConversationHistory(studentId)).toHaveLength(0);
  });

  it('persists homework media to Supabase Storage bucket and learning_events metadata', async () => {
    enableSupabaseMockEnv();
    resetLocalMediaStore();

    const uploadedObjects = new Map<string, { contentType: string; size: number }>();
    const mediaEvents: Array<{
      id: string;
      student_user_id: string;
      event_type: string;
      metadata: Record<string, unknown>;
      created_at: string;
    }> = [];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (url.includes('/storage/v1/object/homework-uploads/')) {
        const objectPath = url.split('/storage/v1/object/homework-uploads/')[1] ?? '';
        if (method === 'POST') {
          const bodyLen =
            init?.body instanceof Uint8Array
              ? init.body.byteLength
              : Buffer.isBuffer(init?.body)
                ? init.body.byteLength
                : 0;
          uploadedObjects.set(objectPath, { contentType: 'image/png', size: bodyLen });
          return new Response(JSON.stringify({ Key: objectPath }), { status: 200 });
        }
        if (method === 'DELETE') {
          uploadedObjects.delete(objectPath);
          return new Response(JSON.stringify({ message: 'Deleted' }), { status: 200 });
        }
      }

      if (url.includes('/auth/v1/admin/users')) {
        return new Response(JSON.stringify({ id: 'student-1' }), { status: 200 });
      }
      if (url.includes('/rest/v1/profiles')) {
        return new Response(JSON.stringify(method === 'GET' ? [{ id: 'student-1' }] : []), {
          status: method === 'GET' ? 200 : 201,
        });
      }

      if (url.includes('/rest/v1/learning_events')) {
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
        if (method === 'POST' && body) {
          mediaEvents.push({
            id: `evt-${mediaEvents.length + 1}`,
            student_user_id: String(body.student_user_id),
            event_type: String(body.event_type),
            metadata: (body.metadata as Record<string, unknown>) ?? {},
            created_at: new Date().toISOString(),
          });
          return new Response(JSON.stringify([]), { status: 201 });
        }
        if (method === 'GET') {
          const mediaIdMatch = url.match(/metadata->>id=eq\.([^&]+)/);
          if (mediaIdMatch) {
            const mediaId = decodeURIComponent(mediaIdMatch[1]);
            return new Response(
              JSON.stringify(mediaEvents.filter((e) => e.metadata.id === mediaId)),
              { status: 200 },
            );
          }
          const userMatch = url.match(/[?&]student_user_id=eq\.([^&]+)/);
          const userId = userMatch ? decodeURIComponent(userMatch[1]) : '';
          return new Response(
            JSON.stringify(mediaEvents.filter((e) => e.student_user_id === userId)),
            { status: 200 },
          );
        }
        if (method === 'DELETE') {
          const idMatch = url.match(/[?&]id=eq\.([^&]+)/);
          const rowId = idMatch ? decodeURIComponent(idMatch[1]) : '';
          for (let i = mediaEvents.length - 1; i >= 0; i -= 1) {
            if (mediaEvents[i].id === rowId) mediaEvents.splice(i, 1);
          }
          return new Response(JSON.stringify([]), { status: 200 });
        }
      }

      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const validPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    const stored = await validateAndStoreHomeworkImage({
      ownerUserId: 'student-1',
      mimeType: 'image/png',
      base64Data: validPngBase64,
      requestId: 'req-media-1',
    });

    expect(stored.id).toMatch(/^media-/);
    expect(uploadedObjects.size).toBe(1);
    expect(mediaEvents).toHaveLength(1);

    const list = await listStudentMedia('student-1');
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(stored.id);

    await expect(
      deleteStudentMedia(stored.id, 'other-student', 'req-media-forbid'),
    ).rejects.toThrow(ForbiddenError);

    const deleted = await deleteStudentMedia(stored.id, 'student-1', 'req-media-del');
    expect(deleted).toEqual({ deleted: true, id: stored.id });
    expect(uploadedObjects.size).toBe(0);
    expect(await listStudentMedia('student-1')).toHaveLength(0);
  });

  it('persists study plans to study_plans and parent reports to reports via Supabase REST', async () => {
    enableSupabaseMockEnv();
    resetLocalReportsState();

    const storedPlans: Array<{
      id: string;
      student_user_id: string;
      title: string;
      subject_name: string;
      duration_minutes: number;
      scheduled_for: string;
      completed: boolean;
      created_at: string;
    }> = [];
    const storedReports: Array<Record<string, unknown>> = [];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;

      if (url.includes('/rest/v1/profiles')) {
        return new Response(JSON.stringify(method === 'GET' ? [{ id: '00000000-0000-4000-8000-000000000001', full_name: 'Ananya K.', email: 'student@chuttimaster.local' }] : []), {
          status: method === 'GET' ? 200 : 201,
        });
      }
      if (url.includes('/rest/v1/parent_child_links')) {
        return new Response(JSON.stringify([{ id: 'pcl-1' }]), { status: 200 });
      }
      if (
        url.includes('/rest/v1/student_profiles') ||
        url.includes('/rest/v1/learning_preferences') ||
        url.includes('/rest/v1/student_profile_change_requests') ||
        url.includes('/rest/v1/lesson_progress')
      ) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes('/rest/v1/learning_events')) {
        return new Response(
          JSON.stringify([
            {
              event_type: 'chapter_progress',
              metadata: { chapterId: 'm3', completed: true },
              created_at: new Date().toISOString(),
            },
            {
              event_type: 'chapter_progress',
              metadata: { chapterId: 's3', completed: true },
              created_at: new Date().toISOString(),
            },
            {
              event_type: 'english_practice',
              metadata: { track: 'speaking' },
              created_at: new Date().toISOString(),
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes('/rest/v1/conversations')) {
        return new Response(JSON.stringify([{ id: 'conv-1' }, { id: 'conv-2' }]), { status: 200 });
      }

      if (url.includes('/rest/v1/study_plans')) {
        if (method === 'POST') {
          const rows = Array.isArray(body) ? body : [body];
          for (const r of rows) {
            storedPlans.unshift({
              ...(r as (typeof storedPlans)[number]),
              created_at: new Date().toISOString(),
            });
          }
          return new Response(JSON.stringify([]), { status: 201 });
        }
        if (method === 'GET') {
          const idMatch = url.match(/[?&]id=eq\.([^&]+)/);
          const userMatch = url.match(/[?&]student_user_id=eq\.([^&]+)/);
          const targetId = idMatch ? decodeURIComponent(idMatch[1]) : null;
          const targetUser = userMatch ? decodeURIComponent(userMatch[1]) : null;
          const matched = storedPlans.filter(
            (p) => (!targetId || p.id === targetId) && (!targetUser || p.student_user_id === targetUser),
          );
          return new Response(JSON.stringify(matched), { status: 200 });
        }
        if (method === 'PATCH') {
          const idMatch = url.match(/[?&]id=eq\.([^&]+)/);
          const targetId = idMatch ? decodeURIComponent(idMatch[1]) : '';
          const row = storedPlans.find((p) => p.id === targetId);
          if (row && body && typeof (body as { completed?: boolean }).completed === 'boolean') {
            row.completed = (body as { completed: boolean }).completed;
          }
          return new Response(JSON.stringify([]), { status: 200 });
        }
        if (method === 'DELETE') {
          const idMatch = url.match(/[?&]id=eq\.([^&]+)/);
          const targetId = idMatch ? decodeURIComponent(idMatch[1]) : '';
          const removed: Array<{ id: string }> = [];
          for (let i = storedPlans.length - 1; i >= 0; i -= 1) {
            if (storedPlans[i].id === targetId) {
              removed.push({ id: storedPlans[i].id });
              storedPlans.splice(i, 1);
            }
          }
          return new Response(JSON.stringify(removed), { status: 200 });
        }
      }

      if (url.includes('/rest/v1/reports') && method === 'POST') {
        storedReports.push(body as Record<string, unknown>);
        return new Response(JSON.stringify([]), { status: 201 });
      }

      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const student = makeSession('00000000-0000-4000-8000-000000000001', ['student']);
    const parent = makeSession('00000000-0000-4000-8000-000000000002', ['parent']);

    const added = await addStudentStudyTask(student, {
      title: 'Revise Thales Theorem',
      subject: 'Mathematics',
      durationMinutes: 25,
    });
    expect(storedPlans).toHaveLength(1);
    expect(added.completed).toBe(false);

    const listed = await listStudentStudyTasks(student);
    expect(listed.some((t) => t.id === added.id)).toBe(true);

    const toggled = await toggleStudentStudyTask(student, added.id);
    expect(toggled.completed).toBe(true);

    const report = await getParentChildReport(parent, student.userId, 'weekly', 'req-rep-1');
    expect(report.homeworkCompletion).toContain('1/1');
    expect(report.completedLessons).toBe(2);
    expect(report.aiTutorSessionsCount).toBe(2);
    expect(report.englishPracticeCount).toBe(1);
    expect(report.topicsNeedingSupport.length).toBeGreaterThan(0);
    expect(storedReports).toHaveLength(1);
    expect(storedReports[0].scope).toBe('parent');

    const removed = await deleteStudentStudyTask(student, added.id);
    expect(removed).toEqual({ deleted: true });
    expect(storedPlans).toHaveLength(0);
  });

  it('persists teacher assignments, homework reviews, and full exam lifecycle to Supabase REST', async () => {
    enableSupabaseMockEnv();
    resetLocalTeacherState();
    resetLocalExamState();

    const storedReports: Array<{
      id: string;
      scope: string;
      owner_user_id: string;
      payload: Record<string, unknown>;
      created_at: string;
    }> = [];
    const storedExams: Array<Record<string, unknown>> = [];
    const storedEvents: Array<Record<string, unknown>> = [];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;

      if (url.includes('/rest/v1/profiles')) {
        return new Response(JSON.stringify(method === 'GET' ? [{ id: '00000000-0000-4000-8000-000000000003' }] : []), {
          status: method === 'GET' ? 200 : 201,
        });
      }
      if (
        url.includes('/rest/v1/student_profiles') ||
        url.includes('/rest/v1/learning_preferences') ||
        url.includes('/rest/v1/student_profile_change_requests')
      ) {
        return new Response(JSON.stringify([]), { status: 200 });
      }

      if (url.includes('/rest/v1/reports')) {
        if (method === 'POST') {
          const row = body as {
            id?: string;
            scope: string;
            owner_user_id: string;
            payload: Record<string, unknown>;
          };
          storedReports.unshift({
            id: row.id ?? `rep-${storedReports.length + 1}`,
            scope: row.scope,
            owner_user_id: row.owner_user_id,
            payload: row.payload,
            created_at: new Date().toISOString(),
          });
          return new Response(JSON.stringify([]), { status: 201 });
        }
        if (method === 'GET') {
          const idMatch = url.match(/[?&]id=eq\.([^&]+)/);
          const scopeMatch = url.match(/[?&]scope=eq\.([^&]+)/);
          const targetId = idMatch ? decodeURIComponent(idMatch[1]) : null;
          const targetScope = scopeMatch ? decodeURIComponent(scopeMatch[1]) : null;
          const rows = storedReports.filter(
            (r) => (!targetId || r.id === targetId) && (!targetScope || r.scope === targetScope),
          );
          return new Response(JSON.stringify(rows), { status: 200 });
        }
        if (method === 'PATCH') {
          const idMatch = url.match(/[?&]id=eq\.([^&]+)/);
          const scopeMatch = url.match(/[?&]scope=eq\.([^&]+)/);
          const targetId = idMatch ? decodeURIComponent(idMatch[1]) : '';
          const targetScope = scopeMatch ? decodeURIComponent(scopeMatch[1]) : null;
          const row = storedReports.find(
            (r) => r.id === targetId && (!targetScope || r.scope === targetScope),
          );
          if (row && body && (body as { payload?: Record<string, unknown> }).payload) {
            row.payload = (body as { payload: Record<string, unknown> }).payload;
          }
          return new Response(JSON.stringify([]), { status: 200 });
        }
      }

      if (url.includes('/rest/v1/exams')) {
        if (method === 'POST') {
          storedExams.push(body as Record<string, unknown>);
          return new Response(JSON.stringify([]), { status: 201 });
        }
        if (method === 'PATCH') {
          const idMatch = url.match(/[?&]id=eq\.([^&]+)/);
          const targetId = idMatch ? decodeURIComponent(idMatch[1]) : '';
          const ex = storedExams.find((e) => e.id === targetId);
          if (ex && body) Object.assign(ex, body);
          return new Response(JSON.stringify([]), { status: 200 });
        }
      }

      if (url.includes('/rest/v1/learning_events') && method === 'POST') {
        storedEvents.push(body as Record<string, unknown>);
        return new Response(JSON.stringify([]), { status: 201 });
      }

      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const teacher = makeSession('00000000-0000-4000-8000-000000000003', ['teacher']);
    const student = makeSession('00000000-0000-4000-8000-000000000001', ['student']);

    // 1. Teacher assignment + homework review
    const assignment = await createTeacherAssignment(
      teacher,
      {
        classId: 'cls-8a-math',
        title: 'Linear Equations Sheet',
        subject: 'Mathematics',
        dueDate: '2026-12-20',
        instructions: 'Solve 5 linear equations.',
      },
      'req-t-asg-1',
    );
    const portal = await getTeacherPortalData(teacher, 'req-t-portal-1');
    expect(portal.assignments.some((a) => a.id === assignment.id)).toBe(true);

    const reviewed = await reviewHomeworkSubmission(
      teacher,
      assignment.id,
      {
        submissionId: assignment.submissions[0].id,
        teacherRemarks: 'Good step-by-step work.',
        status: 'reviewed',
      },
      'req-t-rev-1',
    );
    expect(reviewed.submissions[0].status).toBe('reviewed');

    // 2. Exam generation -> approval -> start -> autosave -> submit -> teacher grading approval
    const draft = await generateExamPaperDraft(
      teacher,
      {
        examKind: 'weekly_test',
        title: 'Class 8 Algebra Persistent Test',
        subject: 'Mathematics',
        classLevel: '8',
        medium: 'english',
        durationMinutes: 20,
      },
      'req-ex-gen-1',
    );
    expect(storedExams).toHaveLength(1);

    const published = await approveExamPaper(teacher, draft.id, 'req-ex-app-1');
    expect(published.status).toBe('published');
    expect(storedExams[0].status).toBe('published');

    const started = await startExamSubmission(student, draft.id, 'req-ex-start-1');
    const q1 = started.exam.questions[0];
    const q2 = started.exam.questions[1];

    const saved = await autosaveExamAnswers(student, draft.id, started.submissionId, {
      [q1.id]: 'Core principle A',
    });
    expect(saved.saved).toBe(true);

    const submitted = await submitExamAttempt(
      student,
      draft.id,
      started.submissionId,
      {
        [q1.id]: 'Core principle A',
        [q2.id]: 'Detailed two sentence explanation for full syllabus reasoning credit.',
      },
      'req-ex-sub-1',
    );
    expect(submitted.objectiveScore).toBe(2);
    expect(submitted.pendingTeacherReview).toBe(true);
    expect(storedEvents.some((e) => e.event_type === 'exam_submitted')).toBe(true);

    const queue = await getTeacherWorkspaceQueue();
    const targetReview = queue.gradingReviews.find((r) => r.submissionId === started.submissionId);
    expect(targetReview).toBeDefined();

    const approvedReview = await approveTeacherGradingReview(
      teacher,
      targetReview!.id,
      { finalScore: 5, teacherNotes: 'Excellent reasoning.' },
      'req-ex-grade-1',
    );
    expect(approvedReview.status).toBe('approved');
    expect(approvedReview.finalScore).toBe(5);

    // 3. Student practice quiz persistence: generate -> start -> autosave -> resume -> submit -> replay from Supabase reports
    const practiceQuiz = await generateStudentPracticeQuiz(
      student,
      { subject: 'auto', questionCount: 4 },
      'req-prac-1',
    );
    const pracStart = await startExamSubmission(student, practiceQuiz.id, 'req-prac-start');
    const pq1 = pracStart.exam.questions[0];
    await autosaveExamAnswers(student, practiceQuiz.id, pracStart.submissionId, {
      [pq1.id]: pq1.options?.[0] ?? 'ans-1',
    });

    const activeBeforeSubmit = await listStudentInProgressAttempts(student.userId);
    expect(activeBeforeSubmit.some((a) => a.submissionId === pracStart.submissionId && a.answeredCount === 1)).toBe(true);

    const resumed = await startExamSubmission(student, practiceQuiz.id, 'req-prac-resume');
    expect(resumed.answers[pq1.id]).toBe(pq1.options?.[0] ?? 'ans-1');

    await submitExamAttempt(
      student,
      practiceQuiz.id,
      pracStart.submissionId,
      { [pq1.id]: pq1.options?.[0] ?? 'ans-1' },
      'req-prac-sub',
    );

    const historyAfterSubmit = await listStudentExamSubmissions(student.userId);
    const storedPractice = historyAfterSubmit.find((h) => h.submissionId === pracStart.submissionId);
    expect(storedPractice).toBeDefined();
    expect(storedPractice!.answers[pq1.id]).toBe(pq1.options?.[0] ?? 'ans-1');
    expect(storedPractice!.questionResults.length).toBeGreaterThan(0);
  });

  it('persists non-UUID chapter progress to learning_events and replays completion + exam badges across restarts', async () => {
    enableSupabaseMockEnv();
    resetLocalProgressState();

    const studentId = '00000000-0000-4000-8000-000000000010';
    const student = makeSession(studentId, ['student']);

    const storedEvents: Array<{
      id: string;
      student_user_id: string;
      event_type: string;
      subject_name: string;
      metadata: Record<string, unknown>;
      created_at: string;
    }> = [
      {
        id: 'evt-exam-seed',
        student_user_id: studentId,
        event_type: 'exam_submitted',
        subject_name: 'Mathematics',
        metadata: { examId: 'exam-c10-daily-mixed', objectiveScore: 5 },
        created_at: new Date().toISOString(),
      },
    ];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;

      if (url.includes('/rest/v1/profiles')) {
        return new Response(JSON.stringify(method === 'GET' ? [{ id: studentId }] : []), {
          status: method === 'GET' ? 200 : 201,
        });
      }
      if (
        url.includes('/rest/v1/student_profiles') ||
        url.includes('/rest/v1/learning_preferences') ||
        url.includes('/rest/v1/student_profile_change_requests') ||
        url.includes('/rest/v1/conversations')
      ) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes('/rest/v1/learning_events')) {
        if (method === 'POST' && body) {
          storedEvents.push({
            id: `evt-${storedEvents.length + 1}`,
            student_user_id: String((body as { student_user_id: string }).student_user_id),
            event_type: String((body as { event_type: string }).event_type),
            subject_name: String((body as { subject_name?: string }).subject_name ?? 'curriculum'),
            metadata: ((body as { metadata?: Record<string, unknown> }).metadata) ?? {},
            created_at: new Date().toISOString(),
          });
          return new Response(JSON.stringify([]), { status: 201 });
        }
        if (method === 'GET') {
          return new Response(
            JSON.stringify(storedEvents.filter((e) => e.student_user_id === studentId)),
            { status: 200 },
          );
        }
      }

      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const afterAdd = await toggleLessonCompletion(
      student,
      { chapterId: 'c10-math-ch1', completed: true },
      'req-prog-add',
    );
    expect(afterAdd.completedChapterIds).toContain('c10-math-ch1');
    expect(storedEvents.some((e) => e.event_type === 'chapter_progress')).toBe(true);

    // Simulate server restart by clearing in-memory cache
    resetLocalProgressState();
    const replayed = await getStudentProgressSnapshot(studentId, student, 'req-prog-replay');
    expect(replayed.completedChapterIds).toContain('c10-math-ch1');
    expect(replayed.practiceSessionsCount).toBe(17);
    expect(replayed.badges.find((b) => b.id === 'badge-exam-challenger')?.unlocked).toBe(true);

    // Toggle back to incomplete and confirm chronological replay unchecks it
    await toggleLessonCompletion(
      student,
      { chapterId: 'c10-math-ch1', completed: false },
      'req-prog-remove',
    );
    resetLocalProgressState();
    const replayedRemoved = await getStudentProgressSnapshot(
      studentId,
      student,
      'req-prog-replay-2',
    );
    expect(replayedRemoved.completedChapterIds).not.toContain('c10-math-ch1');
  });

  it('uses Gemini English coaching with Supabase learning_events persistence and replays practice history', async () => {
    enableSupabaseMockEnv();
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    resetLocalProgressState();
    resetLocalEnglishPracticeHistory();

    const studentId = '00000000-0000-4000-8000-000000000010';
    const student = makeSession(studentId, ['student']);

    const storedEvents: Array<{
      id: string;
      student_user_id: string;
      event_type: string;
      subject_name: string;
      metadata: Record<string, unknown>;
      created_at: string;
    }> = [];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;

      if (url.includes('generativelanguage.googleapis.com')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        encouragement:
                          'Wonderful expression, Supabase Test Actor! Your explanation about courage in His First Flight is clear.',
                        positiveCorrections: [
                          'Try using a stronger connector like "eventually" before the final clause.',
                        ],
                        improvedVersion:
                          'The young seagull overcame its fear and eventually flew across the wide ocean.',
                        pronunciationTip:
                          'Pronunciation tip: Stress the second syllable in "e-VEN-tu-al-ly" cleanly.',
                        vocabularyNote:
                          'Vocabulary boost (தமிழ் பொருள்): "Courage" = தைரியம் (bravery), "Eventually" = இறுதியில் (at last).',
                        tamilEncouragement: 'மிக அருமை! தைரியத்தைப் பற்றித் தெளிவாக ஆங்கிலத்தில் எழுதியுள்ளீர்கள்.',
                        confidenceBadge: 'Clear Speaker',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/rest/v1/profiles')) {
        return new Response(JSON.stringify(method === 'GET' ? [{ id: studentId }] : []), {
          status: method === 'GET' ? 200 : 201,
        });
      }
      if (
        url.includes('/rest/v1/student_profiles') ||
        url.includes('/rest/v1/learning_preferences') ||
        url.includes('/rest/v1/student_profile_change_requests') ||
        url.includes('/rest/v1/conversations')
      ) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes('/rest/v1/learning_events')) {
        if (method === 'POST' && body) {
          storedEvents.push({
            id: `evt-eng-${storedEvents.length + 1}`,
            student_user_id: String((body as { student_user_id: string }).student_user_id),
            event_type: String((body as { event_type: string }).event_type),
            subject_name: String((body as { subject_name?: string }).subject_name ?? 'English'),
            metadata: ((body as { metadata?: Record<string, unknown> }).metadata) ?? {},
            created_at: new Date().toISOString(),
          });
          return new Response(JSON.stringify([]), { status: 201 });
        }
        if (method === 'GET') {
          return new Response(
            JSON.stringify(storedEvents.filter((e) => e.student_user_id === studentId)),
            { status: 200 },
          );
        }
      }

      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const feedback = await evaluateEnglishPractice(
      student,
      {
        track: 'pronunciation',
        promptTitle: 'His First Flight (Class 10 English): Overcoming fear',
        responseText: 'The young seagull overcame fear and flew across the ocean.',
      },
      'req-eng-gemini-1',
    );

    expect(feedback.provider).toBe('gemini');
    expect(feedback.improvedVersion).toContain('eventually flew');
    expect(feedback.tamilEncouragement).toMatch(/[\u0B80-\u0BFF]/);
    expect(storedEvents.some((e) => e.event_type === 'english_practice')).toBe(true);

    // Clear in-memory cache to confirm Supabase history replay works after restart
    resetLocalEnglishPracticeHistory();
    const history = await listEnglishPracticeHistory(student, 'req-eng-history-1');
    expect(history.totalSessions).toBe(1);
    expect(history.turns[0].track).toBe('pronunciation');
    expect(history.turns[0].provider).toBe('gemini');

    // Progress snapshot counts persisted english_practice events toward practiceSessionsCount
    resetLocalProgressState();
    const progress = await getStudentProgressSnapshot(studentId, student, 'req-eng-prog-1');
    expect(progress.practiceSessionsCount).toBe(17);
  });

  it('computes live Super Admin Supabase counts, token usage, INR costs, and Gemini config updates', async () => {
    enableSupabaseMockEnv();
    resetLocalAdminState();

    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes('/rest/v1/schools')) {
        return new Response(
          JSON.stringify([
            { id: 'sch-1', name: 'Bharathi Vidyalaya', code: 'TN-BV-01', verified: true },
            { id: 'sch-2', name: 'Kaveri High', code: 'TN-KH-02', verified: false },
          ]),
          { status: 200 },
        );
      }
      if (url.includes('/rest/v1/profiles')) {
        return new Response(JSON.stringify([{ id: 'u-1' }, { id: 'u-2' }, { id: 'u-3' }]), {
          status: 200,
        });
      }
      if (url.includes('/rest/v1/source_documents')) {
        return new Response(JSON.stringify([{ id: 'doc-1' }, { id: 'doc-2' }]), { status: 200 });
      }
      if (url.includes('/rest/v1/curriculum_concepts')) {
        return new Response(
          JSON.stringify(Array.from({ length: 90 }, (_, idx) => ({ id: `cc-${idx}` }))),
          { status: 200 },
        );
      }
      if (url.includes('/rest/v1/exams')) {
        return new Response(JSON.stringify([{ id: 'ex-1' }, { id: 'ex-2' }]), { status: 200 });
      }
      if (url.includes('/rest/v1/ai_requests')) {
        return new Response(JSON.stringify([{ id: 'ar-1' }, { id: 'ar-2' }, { id: 'ar-3' }]), {
          status: 200,
        });
      }
      if (url.includes('/rest/v1/ai_usage_events')) {
        return new Response(
          JSON.stringify([
            { estimated_cost_inr: 0.45, prompt_tokens: 1200, completion_tokens: 300 },
            { estimated_cost_inr: 0.3, prompt_tokens: 800, completion_tokens: 200 },
          ]),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const admin = makeSession('00000000-0000-4000-8000-000000000006', ['super_admin']);
    const overview = await getAdminOverview(admin, 'req-adm-telemetry');
    expect(overview.stats.users).toBe('3');
    expect(overview.stats.schools).toBe('2');
    expect(overview.stats.curriculumItems).toBe('92');
    expect(overview.stats.aiRequests).toBe('3');
    expect(overview.stats.estimatedAiCostInr).toBe('₹0.75');
    expect(overview.telemetrySummary.knowledgeBankUnits).toBe(90);
    expect(overview.telemetrySummary.examsPublished).toBe(2);
    expect(overview.telemetrySummary.totalTokensUsed).toBe(2500);

    const updated = await updatePlatformAiConfig(
      admin,
      {
        defaultModel: 'gemini-3.8-flash',
        maxTokensPerTurn: 1200,
        dailyFreeQuota: 40,
        strictGroundingRequired: true,
        confirmed: true,
        reason: 'Enable Gemini 3.8 Flash primary tuning',
      },
      'req-adm-cfg-1',
    );
    expect(updated.aiConfig.defaultModel).toBe('gemini-3.8-flash');
    expect(updated.aiConfig.maxTokensPerTurn).toBe(1200);
  });
});
