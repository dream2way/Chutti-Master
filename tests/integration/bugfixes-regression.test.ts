import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { SessionPayload } from '@/lib/auth/session';
import { inferPortalFromPathname } from '@/config/navigation';
import { generateGeminiTutorResponse } from '@/lib/ai/gemini';
import { generateOpenAiTutorResponse } from '@/lib/ai/openai';
import {
  checkRateLimit,
  getClientIdentifier,
  resetRateLimitBuckets,
} from '@/lib/security/rate-limit';
import {
  approveTeacherGradingReview,
  getTeacherWorkspaceQueue,
  resetLocalExamState,
  startExamSubmission,
  submitExamAttempt,
} from '@/modules/assessments/exam-service';
import { manageUserSubscription } from '@/modules/billing/billing-service';
import { CLASS_10_SUBJECT_CHAPTERS } from '@/modules/curriculum/data';
import {
  createNewTextbookEdition,
  resetLocalCurriculumState,
  transitionCatalogueWorkflow,
  uploadAndProcessCurriculumPdf,
} from '@/modules/curriculum/repository';
import {
  getStudentProgressSnapshot,
  resetLocalProgressState,
  toggleLessonCompletion,
} from '@/modules/learning/progress-service';
import { resetLocalProfileState } from '@/modules/users/profile-service';

function makeSession(userId: string, roles: SessionPayload['roles']): SessionPayload {
  return {
    userId,
    email: `${userId}@chuttimaster.local`,
    fullName: 'Regression Test Actor',
    roles,
    provider: 'local_dev',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
}

describe('Major & Minor Bugfix Regressions', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    resetLocalCurriculumState();
    resetLocalExamState();
    resetLocalProgressState();
    resetLocalProfileState();
    resetRateLimitBuckets();
    vi.restoreAllMocks();
  });

  function enableSupabaseMockEnv() {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://demo-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-test-key-value';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key-value';
  }

  it('validates curriculum workflow transitions, licence gate, and persists approvals in Supabase mode', async () => {
    enableSupabaseMockEnv();
    const calls: Array<{ url: string; method: string; body?: Record<string, unknown> }> = [];
    let currentDoc = {
      id: '11111111-1111-4111-8111-111111111099',
      board_code: 'TN_STATE_BOARD',
      class_level: '8',
      medium: 'english',
      subject_name: 'Science',
      edition: '2026-27',
      workflow_status: 'draft',
      licence_status: 'pending_verification',
      source_url: 'private://science-8.pdf',
    };

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
      calls.push({ url, method, body });

      if (url.includes('/rest/v1/source_documents?select=') && method === 'GET') {
        return new Response(JSON.stringify([currentDoc]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/rest/v1/source_documents?id=eq.') && method === 'PATCH') {
        currentDoc = {
          ...currentDoc,
          workflow_status: String(body?.workflow_status ?? currentDoc.workflow_status),
          licence_status: String(body?.licence_status ?? currentDoc.licence_status),
        };
        return new Response(JSON.stringify([currentDoc]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/rest/v1/curriculum_chunks') && method === 'PATCH') {
        return new Response(null, { status: 204 });
      }
      if (url.includes('/rest/v1/curriculum_approvals') && method === 'POST') {
        return new Response(null, { status: 201 });
      }
      if (url.includes('/rest/v1/source_documents') && method === 'POST') {
        return new Response(JSON.stringify([body]), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    // Invalid jump: draft -> published must be rejected
    await expect(
      transitionCatalogueWorkflow(
        currentDoc.id,
        {
          workflowStatus: 'published',
          licenceStatus: 'cleared',
        },
        '00000000-0000-4000-8000-000000000005',
        'req-invalid-jump',
      ),
    ).rejects.toThrow(/Invalid workflow transition/);

    // Move doc to approved (but licence still pending) -> publish must fail licence gate
    currentDoc.workflow_status = 'approved';
    await expect(
      transitionCatalogueWorkflow(
        currentDoc.id,
        {
          workflowStatus: 'published',
        },
        '00000000-0000-4000-8000-000000000005',
        'req-uncleared-publish',
      ),
    ).rejects.toThrow(/Cannot publish curriculum content until licence_status is verified as cleared/);

    // Valid transition: approved -> published with cleared licence succeeds and writes schema columns
    const published = await transitionCatalogueWorkflow(
      currentDoc.id,
      {
        workflowStatus: 'published',
        licenceStatus: 'cleared',
        decisionNotes: 'Verified TN rights',
      },
      '00000000-0000-4000-8000-000000000005',
      'req-valid-publish',
    );
    expect(published.workflowStatus).toBe('published');
    expect(published.licenceStatus).toBe('cleared');

    const approvalCall = calls.find((c) => c.url.includes('/rest/v1/curriculum_approvals'));
    expect(approvalCall?.body).toMatchObject({
      source_document_id: currentDoc.id,
      from_status: 'approved',
      to_status: 'published',
      decision_notes: 'Verified TN rights',
    });

    // Creating a new textbook edition works in Supabase mode instead of throwing 503
    const newEdition = await createNewTextbookEdition(
      currentDoc.id,
      {
        editionYear: '2027-28',
        archivePrevious: true,
      },
      '00000000-0000-4000-8000-000000000005',
      'req-new-edition',
    );
    expect(newEdition.previousRow.workflowStatus).toBe('archived');
    expect(newEdition.newEditionRow.editionYear).toBe('2027-28');
    expect(newEdition.newEditionRow.workflowStatus).toBe('draft');
  });

  it('includes chunk_index when persisting uploaded curriculum PDF chunks to Supabase', async () => {
    enableSupabaseMockEnv();
    const insertedChunks: Array<Record<string, unknown>> = [];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      if (url.includes('/rest/v1/curriculum_chunks') && init?.method === 'POST') {
        const payload = JSON.parse(String(init.body)) as
          | Record<string, unknown>
          | Array<Record<string, unknown>>;
        if (Array.isArray(payload)) {
          insertedChunks.push(...payload);
        } else {
          insertedChunks.push(payload);
        }
        return new Response(null, { status: 201 });
      }
      return new Response(JSON.stringify([]), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const validPdfBase64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n').toString('base64');
    await uploadAndProcessCurriculumPdf(
      {
        classLevel: '8',
        medium: 'english',
        subject: 'Science',
        editionYear: '2026-27',
        fileName: 'science-u1.pdf',
        base64Pdf: validPdfBase64,
        extractedPages: [
          {
            pageNumber: 1,
            chapterTitle: 'Force and Pressure',
            topics: ['Pressure'],
            text: 'Force per unit area is called pressure in SI units.',
          },
          {
            pageNumber: 2,
            chapterTitle: 'Force and Pressure',
            topics: ['Pascal Law'],
            text: 'Pascal law explains hydraulic lift pressure transmission.',
          },
        ],
      },
      '00000000-0000-4000-8000-000000000005',
      'req-pdf-chunk-index',
    );

    expect(insertedChunks).toHaveLength(2);
    expect(insertedChunks[0].chunk_index).toBe(1);
    expect(insertedChunks[1].chunk_index).toBe(2);
  });

  it('scores blank descriptive answers as 0 and blocks teacher grades above totalMaxScore', async () => {
    const student = makeSession('00000000-0000-4000-8000-000000000001', ['student']);
    const teacher = makeSession('00000000-0000-4000-8000-000000000003', ['teacher']);

    const started = await startExamSubmission(student, 'exam-weekly-8', 'req-blank-start');
    const submitted = await submitExamAttempt(
      student,
      'exam-weekly-8',
      started.submissionId,
      {},
      'req-blank-submit',
    );

    expect(submitted.objectiveScore).toBe(0);
    expect(submitted.pendingTeacherReview).toBe(true);

    const queue = await getTeacherWorkspaceQueue();
    const review = queue.gradingReviews.find((r) => r.submissionId === started.submissionId);
    expect(review).toBeDefined();
    expect(review?.aiSuggestedScore).toBe(0);

    await expect(
      approveTeacherGradingReview(
        teacher,
        review!.id,
        { finalScore: submitted.totalMaxScore + 10, teacherNotes: 'Too high' },
        'req-overscore',
      ),
    ).rejects.toThrow(new RegExp(`between 0 and ${submitted.totalMaxScore}`));
  });

  it('allows students to uncheck previously completed chapters and updates lessonsCompletedCount', async () => {
    const student = makeSession('00000000-0000-4000-8000-000000000001', ['student']);
    const before = await getStudentProgressSnapshot(student.userId, student, 'req-prog-before');
    expect(before.completedChapterIds).toContain('m1');

    const afterUncheck = await toggleLessonCompletion(
      student,
      { chapterId: 'm1', completed: false },
      'req-prog-uncheck',
    );
    expect(afterUncheck.completedChapterIds).not.toContain('m1');
    expect(afterUncheck.lessonsCompletedCount).toBe(before.lessonsCompletedCount - 1);
  });

  it('fails over Gemini on 404 and splits Tamil/English output on OpenAI fallback', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    process.env.GEMINI_MODEL = 'gemini-nonexistent-model';
    process.env.OPENAI_API_KEY = 'test-openai-key';

    const geminiUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      geminiUrls.push(url);
      if (url.includes('gemini-nonexistent-model')) {
        return new Response(JSON.stringify({ error: { message: 'Not found' } }), { status: 404 });
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: '[தமிழ்]\nஇது எளிய விளக்கம்.\n\n[English]\nThis is a simple explanation.' }],
                },
              },
            ],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '[தமிழ்]\nகணித விளக்கம்.\n\n[English]\nMath explanation.',
              },
            },
          ],
          usage: { prompt_tokens: 15, completion_tokens: 25 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const geminiRes = await generateGeminiTutorResponse({
      question: 'What is photosynthesis?',
      subject: 'Science',
      mode: 'simple',
      classLevel: '8',
      medium: 'english',
      preferredLanguage: 'Tamil + English',
      slowLearningMode: false,
      chunks: [],
    });

    expect(geminiUrls.length).toBeGreaterThanOrEqual(2);
    expect(geminiRes?.modelName).toBe('gemini-3.8-flash');
    expect(geminiRes?.tamilPart).toContain('இது எளிய விளக்கம்.');
    expect(geminiRes?.replyText).toContain('This is a simple explanation.');

    const openAiRes = await generateOpenAiTutorResponse({
      question: 'Explain sets',
      subject: 'Mathematics',
      mode: 'simple',
      classLevel: '10',
      medium: 'tamil',
      preferredLanguage: 'Tamil + English',
      slowLearningMode: false,
      chunks: [],
    });

    expect(openAiRes?.tamilPart).toContain('கணித விளக்கம்.');
    expect(openAiRes?.replyText).toContain('Math explanation.');
  });

  it('rejects Supabase refund requests for unpaid orders', async () => {
    enableSupabaseMockEnv();
    const user = makeSession('00000000-0000-4000-8000-000000000001', ['student']);

    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes('/rest/v1/payment_orders?select=')) {
        return new Response(
          JSON.stringify([
            {
              id: 'order-1',
              gateway_order_id: 'order-1',
              payer_user_id: user.userId,
              status: 'created',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    await expect(
      manageUserSubscription(user, { action: 'refund', orderId: 'order-1' }, 'req-refund-unpaid'),
    ).rejects.toThrow(/Cannot refund an order in "created" state/);
  });

  it('prefers trusted client IP headers, bounds rate-limit map, recognizes /accept-invite, and includes all 23 Class 10 Science units', () => {
    const reqWithCf = new NextRequest('http://localhost:3000/api/v1/health', {
      headers: {
        'x-forwarded-for': '1.1.1.1, 2.2.2.2',
        'cf-connecting-ip': '203.0.113.55',
      },
    });
    expect(getClientIdentifier(reqWithCf)).toBe('203.0.113.55');

    const reqWithXffOnly = new NextRequest('http://localhost:3000/api/v1/health', {
      headers: {
        'x-forwarded-for': '198.51.100.1, 198.51.100.99',
      },
    });
    expect(getClientIdentifier(reqWithXffOnly)).toBe('198.51.100.99');

    const policy = { keyPrefix: 'prune-test', maxRequests: 5, windowMs: 1_000 };
    expect(checkRateLimit('client-a', policy, 1_000).allowed).toBe(true);

    expect(inferPortalFromPathname('/accept-invite')).toEqual({
      portalGroup: 'auth',
      sectionLabel: 'Chutti Master AI',
      pageLabel: 'Accept Invitation',
    });

    expect(CLASS_10_SUBJECT_CHAPTERS.Science).toHaveLength(23);
    expect(CLASS_10_SUBJECT_CHAPTERS.Science.map((c) => c.number)).toEqual(
      Array.from({ length: 23 }, (_, i) => i + 1),
    );
  });
});
