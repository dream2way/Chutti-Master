import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth/session';
import { resetRateLimitBuckets } from '@/lib/security/rate-limit';
import { CLASS_10_EXAMS, buildGroundedExamQuestionsFromKnowledgeBank } from '@/modules/assessments/class10-exams';
import {
  listStudentExamSubmissions,
  resetLocalExamState,
  startExamSubmission,
  submitExamAttempt,
} from '@/modules/assessments/exam-service';
import { resetLocalCurriculumState } from '@/modules/curriculum/repository';
import { resetLocalProfileState } from '@/modules/users/profile-service';
import { GET as examsGet } from '@/app/api/v1/exams/route';
import { POST as practicePost } from '@/app/api/v1/exams/practice/route';
import { POST as examStartPost } from '@/app/api/v1/exams/[id]/start/route';
import { PUT as examAutosavePut } from '@/app/api/v1/exams/[id]/autosave/route';
import { POST as examSubmitPost } from '@/app/api/v1/exams/[id]/submit/route';
import { GET as examSubmissionsGet } from '@/app/api/v1/exams/submissions/route';
import { GET as teacherQueueGet } from '@/app/api/v1/teacher/queue/route';
import type { UserRole } from '@/types/domain';

const CLASS_8_STUDENT_ID = '00000000-0000-4000-8000-000000000001';
const CLASS_4_STUDENT_ID = '00000000-0000-4000-8000-000000000012';
const CLASS_10_STUDENT_ID = '00000000-0000-4000-8000-000000000010';
const OTHER_CLASS_10_STUDENT_ID = '00000000-0000-4000-8000-000000000011';
const PARENT_ID = '00000000-0000-4000-8000-000000000002';
const TEACHER_ID = '00000000-0000-4000-8000-000000000003';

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

describe('Class 10 Exam Expansion & Student Practice Quiz API', () => {
  beforeEach(() => {
    resetRateLimitBuckets();
    resetLocalProfileState();
    resetLocalCurriculumState();
    resetLocalExamState();
  });

  it('publishes expanded Class 10 assessments across all 5 subjects and exam kinds with grade isolation', async () => {
    expect(CLASS_10_EXAMS.length).toBe(17);
    const kinds = new Set(CLASS_10_EXAMS.map((e) => e.examKind));
    expect(kinds).toEqual(new Set(['daily_quiz', 'weekly_test', 'monthly_test', 'model_exam']));

    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Kaviyarasan S.',
      ['student'],
    );
    const c8Cookie = await cookieFor(
      CLASS_8_STUDENT_ID,
      'student@chuttimaster.local',
      'Ananya K.',
      ['student'],
    );

    const c10Res = await examsGet(
      new NextRequest('http://localhost:3000/api/v1/exams', { headers: { Cookie: c10Cookie } }),
    );
    expect(c10Res.status).toBe(200);
    const c10Json = (await c10Res.json()) as {
      data: { exams: Array<{ id: string; classLevel: string; examKind: string; subject: string }> };
    };
    expect(c10Json.data.exams.length).toBe(17);
    expect(c10Json.data.exams.every((e) => e.classLevel === '10')).toBe(true);

    const c8Res = await examsGet(
      new NextRequest('http://localhost:3000/api/v1/exams', { headers: { Cookie: c8Cookie } }),
    );
    expect(c8Res.status).toBe(200);
    const c8Json = (await c8Res.json()) as {
      data: { exams: Array<{ id: string; classLevel: string }> };
    };
    expect(c8Json.data.exams.every((e) => e.classLevel === '8')).toBe(true);
  });

  it('builds grounded chapter-filtered objective questions from the Class 10 Knowledge Bank', () => {
    const mathCh1 = buildGroundedExamQuestionsFromKnowledgeBank({
      classLevel: '10',
      subject: 'Mathematics',
      examKind: 'daily_quiz',
      examId: 'test-c10-m1',
      chapterNumber: 1,
      questionCount: 4,
      includeDescriptive: false,
    });
    expect(mathCh1).not.toBeNull();
    expect(mathCh1!.length).toBe(4);
    expect(mathCh1!.every((q) => q.questionType === 'mcq')).toBe(true);
    expect(mathCh1!.every((q) => q.chapterTitle.includes('Relations and Functions'))).toBe(true);

    const socialSec1 = buildGroundedExamQuestionsFromKnowledgeBank({
      classLevel: '10',
      subject: 'Social Science',
      examKind: 'daily_quiz',
      examId: 'test-c10-so1',
      chapterNumber: 1,
      questionCount: 4,
      includeDescriptive: false,
    });
    expect(socialSec1).not.toBeNull();
    expect(socialSec1!.length).toBe(4);
    expect(socialSec1!.some((q) => q.chapterTitle.includes('World War') || q.chapterTitle.includes('History'))).toBe(
      true,
    );
  });

  it('generates private grade-locked student practice quizzes, auto-grades them, and blocks cross-student access', async () => {
    const unauth = await practicePost(
      new NextRequest('http://localhost:3000/api/v1/exams/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: 'Mathematics', questionCount: 4 }),
      }),
    );
    expect(unauth.status).toBe(401);

    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Kaviyarasan S.',
      ['student'],
    );
    const otherC10Cookie = await cookieFor(
      OTHER_CLASS_10_STUDENT_ID,
      'other10.student@chuttimaster.local',
      'Divya R.',
      ['student'],
    );
    const c8Cookie = await cookieFor(
      CLASS_8_STUDENT_ID,
      'student@chuttimaster.local',
      'Ananya K.',
      ['student'],
    );
    const teacherCookie = await cookieFor(
      TEACHER_ID,
      'teacher@chuttimaster.local',
      'Meenakshi R.',
      ['teacher'],
    );

    // Rejects ineligible subject for Class 10
    const badSubject = await practicePost(
      new NextRequest('http://localhost:3000/api/v1/exams/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({ subject: 'Accountancy', questionCount: 4 }),
      }),
    );
    expect(badSubject.status).toBe(403);

    // Generates a Class 10 Science Chapter 1 practice quiz
    const createRes = await practicePost(
      new NextRequest('http://localhost:3000/api/v1/exams/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({ subject: 'Science', chapterNumber: 1, questionCount: 4 }),
      }),
    );
    expect(createRes.status).toBe(201);
    const createJson = (await createRes.json()) as {
      data: { exam: { id: string; classLevel: string; subject: string; questionCount: number } };
    };
    expect(createJson.data.exam.classLevel).toBe('10');
    expect(createJson.data.exam.subject).toBe('Science');
    expect(createJson.data.exam.questionCount).toBe(4);
    const quizId = createJson.data.exam.id;

    // Teacher queue does NOT include student self-practice quizzes
    const queueRes = await teacherQueueGet(
      new NextRequest('http://localhost:3000/api/v1/teacher/queue', {
        headers: { Cookie: teacherCookie },
      }),
    );
    expect(queueRes.status).toBe(200);
    const queueJson = (await queueRes.json()) as {
      data: { pendingExamApprovals: Array<{ id: string }> };
    };
    expect(queueJson.data.pendingExamApprovals.some((e) => e.id === quizId)).toBe(false);

    // Another student cannot see or start this private practice quiz
    const otherListRes = await examsGet(
      new NextRequest('http://localhost:3000/api/v1/exams', { headers: { Cookie: otherC10Cookie } }),
    );
    const otherListJson = (await otherListRes.json()) as {
      data: { exams: Array<{ id: string }> };
    };
    expect(otherListJson.data.exams.some((e) => e.id === quizId)).toBe(false);

    const forbiddenStart = await examStartPost(
      new NextRequest(`http://localhost:3000/api/v1/exams/${quizId}/start`, {
        method: 'POST',
        headers: { Cookie: otherC10Cookie },
      }),
      { params: Promise.resolve({ id: quizId }) },
    );
    expect(forbiddenStart.status).toBe(403);

    // Owner starts and submits the practice quiz -> graded immediately without teacher review
    const startRes = await examStartPost(
      new NextRequest(`http://localhost:3000/api/v1/exams/${quizId}/start`, {
        method: 'POST',
        headers: { Cookie: c10Cookie },
      }),
      { params: Promise.resolve({ id: quizId }) },
    );
    expect(startRes.status).toBe(201);
    const startJson = (await startRes.json()) as {
      data: {
        submissionId: string;
        exam: { questions: Array<{ id: string; options?: string[] }> };
      };
    };

    const answers: Record<string, string> = {};
    for (const q of startJson.data.exam.questions) {
      answers[q.id] = q.options?.[0] ?? 'answer';
    }
    const submitRes = await examSubmitPost(
      new NextRequest(`http://localhost:3000/api/v1/exams/${quizId}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({ submissionId: startJson.data.submissionId, answers }),
      }),
      { params: Promise.resolve({ id: quizId }) },
    );
    expect(submitRes.status).toBe(200);
    const submitJson = (await submitRes.json()) as {
      data: { status: string; pendingTeacherReview: boolean };
    };
    expect(submitJson.data.status).toBe('graded');
    expect(submitJson.data.pendingTeacherReview).toBe(false);

    // Class 8 student can also generate a Class 8 practice quiz scoped strictly to Class 8
    const c8CreateRes = await practicePost(
      new NextRequest('http://localhost:3000/api/v1/exams/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c8Cookie },
        body: JSON.stringify({ subject: 'Mathematics', chapterNumber: 3, questionCount: 4 }),
      }),
    );
    expect(c8CreateRes.status).toBe(201);
    const c8CreateJson = (await c8CreateRes.json()) as {
      data: { exam: { classLevel: string; title: string } };
    };
    expect(c8CreateJson.data.exam.classLevel).toBe('8');
    expect(c8CreateJson.data.exam.title).toContain('Class 8');
  });

  it('stores autosaved quiz answers, resumes in-progress attempts, supports auto/mixed practice quizzes, and persists full question review', async () => {
    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Kaviyarasan S.',
      ['student'],
    );

    // Generate a mixed practice quiz without specifying a subject
    const mixedRes = await practicePost(
      new NextRequest('http://localhost:3000/api/v1/exams/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({ questionCount: 4 }),
      }),
    );
    expect(mixedRes.status).toBe(201);
    const mixedJson = (await mixedRes.json()) as {
      data: { exam: { id: string; subject: string; questionCount: number } };
    };
    expect(mixedJson.data.exam.subject).toBe('All Subjects');
    expect(mixedJson.data.exam.questionCount).toBe(4);
    const quizId = mixedJson.data.exam.id;

    // Start attempt and autosave partial answers
    const startRes = await examStartPost(
      new NextRequest(`http://localhost:3000/api/v1/exams/${quizId}/start`, {
        method: 'POST',
        headers: { Cookie: c10Cookie },
      }),
      { params: Promise.resolve({ id: quizId }) },
    );
    expect(startRes.status).toBe(201);
    const startJson = (await startRes.json()) as {
      data: {
        submissionId: string;
        exam: { questions: Array<{ id: string; options?: string[] }> };
      };
    };
    const firstQ = startJson.data.exam.questions[0];
    const firstAns = firstQ.options?.[0] ?? 'saved-answer';

    const saveRes = await examAutosavePut(
      new NextRequest(`http://localhost:3000/api/v1/exams/${quizId}/autosave`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({
          submissionId: startJson.data.submissionId,
          answers: { [firstQ.id]: firstAns },
        }),
      }),
      { params: Promise.resolve({ id: quizId }) },
    );
    expect(saveRes.status).toBe(200);

    // Submissions endpoint reports the active in-progress quiz
    const activeListRes = await examSubmissionsGet(
      new NextRequest('http://localhost:3000/api/v1/exams/submissions', {
        headers: { Cookie: c10Cookie },
      }),
    );
    expect(activeListRes.status).toBe(200);
    const activeListJson = (await activeListRes.json()) as {
      data: {
        inProgressAttempts: Array<{ submissionId: string; examId: string; answeredCount: number }>;
      };
    };
    expect(
      activeListJson.data.inProgressAttempts.some(
        (a) => a.submissionId === startJson.data.submissionId && a.answeredCount === 1,
      ),
    ).toBe(true);

    // Resuming returns the previously autosaved answers
    const resumeRes = await examStartPost(
      new NextRequest(`http://localhost:3000/api/v1/exams/${quizId}/start`, {
        method: 'POST',
        headers: { Cookie: c10Cookie },
      }),
      { params: Promise.resolve({ id: quizId }) },
    );
    expect(resumeRes.status).toBe(201);
    const resumeJson = (await resumeRes.json()) as {
      data: { submissionId: string; answers: Record<string, string> };
    };
    expect(resumeJson.data.submissionId).toBe(startJson.data.submissionId);
    expect(resumeJson.data.answers[firstQ.id]).toBe(firstAns);

    // Submit and verify stored answers + questionResults in history
    const submitAnswers: Record<string, string> = {};
    for (const q of startJson.data.exam.questions) {
      submitAnswers[q.id] = q.options?.[0] ?? 'answer';
    }
    const submitRes = await examSubmitPost(
      new NextRequest(`http://localhost:3000/api/v1/exams/${quizId}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({ submissionId: startJson.data.submissionId, answers: submitAnswers }),
      }),
      { params: Promise.resolve({ id: quizId }) },
    );
    expect(submitRes.status).toBe(200);
    const submitJson = (await submitRes.json()) as {
      data: { questionResults: Array<{ questionId: string; studentAnswer: string; correctAnswer: string }> };
    };
    expect(submitJson.data.questionResults).toHaveLength(4);

    const historyRes = await examSubmissionsGet(
      new NextRequest('http://localhost:3000/api/v1/exams/submissions', {
        headers: { Cookie: c10Cookie },
      }),
    );
    expect(historyRes.status).toBe(200);
    const historyJson = (await historyRes.json()) as {
      data: {
        inProgressAttempts: unknown[];
        submissions: Array<{
          submissionId: string;
          answers: Record<string, string>;
          questionResults: Array<{ questionId: string; studentAnswer: string }>;
        }>;
      };
    };
    expect(historyJson.data.inProgressAttempts).toHaveLength(0);
    const stored = historyJson.data.submissions.find(
      (s) => s.submissionId === startJson.data.submissionId,
    );
    expect(stored).toBeDefined();
    expect(stored!.answers[firstQ.id]).toBe(firstAns);
    expect(stored!.questionResults).toHaveLength(4);
  });

  it('samples across all 5 subjects for mixed practice quizzes, surfaces expired attempts, and normalizes fill_blank answers', async () => {
    const mixed5 = buildGroundedExamQuestionsFromKnowledgeBank({
      classLevel: '10',
      subject: 'All Subjects',
      examKind: 'daily_quiz',
      examId: 'test-mixed-5',
      questionCount: 5,
      includeDescriptive: false,
    });
    expect(mixed5).not.toBeNull();
    expect(mixed5!).toHaveLength(5);
    const promptsJoined = mixed5!.map((q) => q.prompt).join(' ');
    expect(promptsJoined).toContain('Mathematics');
    expect(promptsJoined).toContain('Science');
    expect(promptsJoined).toContain('Social Science');
    expect(promptsJoined).toContain('English');
    expect(promptsJoined).toContain('Tamil');

    // Normalized fill_blank grading ("carbon   dioxide." matches "carbon dioxide")
    const c8Session = {
      userId: CLASS_8_STUDENT_ID,
      email: 'student@chuttimaster.local',
      fullName: 'Ananya K.',
      roles: ['student'] as UserRole[],
      provider: 'local_dev' as const,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    };
    const startedC8 = await startExamSubmission(c8Session, 'exam-daily-8', 'req-norm-1');
    const c8Sub = await submitExamAttempt(
      c8Session,
      'exam-daily-8',
      startedC8.submissionId,
      { 'dq-1': '11', 'dq-2': '  Carbon   Dioxide. ', 'dq-3': 'a^2 + 2ab + b^2' },
      'req-norm-2',
    );
    expect(c8Sub.objectiveScore).toBe(4);

    // Expired weekly test is marked expired and surfaced in submissions history (no ghost state)
    const c10Session = {
      userId: CLASS_10_STUDENT_ID,
      email: 'tamil10.student@chuttimaster.local',
      fullName: 'Kaviyarasan S.',
      roles: ['student'] as UserRole[],
      provider: 'local_dev' as const,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    };
    const pastStartMs = Date.now() - 60 * 60 * 1000;
    const weeklyStarted = await startExamSubmission(
      c10Session,
      'exam-c10-maths-weekly',
      'req-exp-1',
      pastStartMs,
    );
    const historyAfterExpiry = await listStudentExamSubmissions(CLASS_10_STUDENT_ID);
    const expiredItem = historyAfterExpiry.find((h) => h.submissionId === weeklyStarted.submissionId);
    expect(expiredItem).toBeDefined();
    expect(expiredItem!.status).toBe('expired');
  });

  it('enforces strict grade isolation on GET /api/v1/exams, blocks non-student roles, and deduplicates single-chapter practice questions', async () => {
    const c4Cookie = await cookieFor(
      CLASS_4_STUDENT_ID,
      'kavin.student@chuttimaster.local',
      'Kavin K.',
      ['student'],
    );
    const c8Cookie = await cookieFor(
      CLASS_8_STUDENT_ID,
      'student@chuttimaster.local',
      'Ananya K.',
      ['student'],
    );
    const parentCookie = await cookieFor(
      PARENT_ID,
      'parent@chuttimaster.local',
      'Kavitha K.',
      ['parent'],
    );

    // Parent cannot call student/teacher exams listing
    const parentListRes = await examsGet(
      new NextRequest('http://localhost:3000/api/v1/exams', { headers: { Cookie: parentCookie } }),
    );
    expect(parentListRes.status).toBe(403);

    // Class 4 student does not receive Class 8 exams they would be 403-blocked from starting
    const c4ListRes = await examsGet(
      new NextRequest('http://localhost:3000/api/v1/exams', { headers: { Cookie: c4Cookie } }),
    );
    expect(c4ListRes.status).toBe(200);
    const c4ListJson = (await c4ListRes.json()) as { data: { exams: Array<{ classLevel: string }> } };
    expect(c4ListJson.data.exams).toHaveLength(0);

    // Single-chapter Class 8 quiz generates unique prompts (no identical duplicates)
    const c8ChapRes = await practicePost(
      new NextRequest('http://localhost:3000/api/v1/exams/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c8Cookie },
        body: JSON.stringify({ subject: 'Mathematics', chapterNumber: 3, questionCount: 4 }),
      }),
    );
    expect(c8ChapRes.status).toBe(201);
    const c8ChapJson = (await c8ChapRes.json()) as { data: { exam: { id: string } } };
    const c8StartRes = await examStartPost(
      new NextRequest(`http://localhost:3000/api/v1/exams/${c8ChapJson.data.exam.id}/start`, {
        method: 'POST',
        headers: { Cookie: c8Cookie },
      }),
      { params: Promise.resolve({ id: c8ChapJson.data.exam.id }) },
    );
    const c8StartJson = (await c8StartRes.json()) as {
      data: { exam: { questions: Array<{ prompt: string }> } };
    };
    const prompts = c8StartJson.data.exam.questions.map((q) => q.prompt);
    expect(new Set(prompts).size).toBe(prompts.length);

    // Single-chapter Class 10 knowledge-bank quiz also deduplicates prompts
    const c10SingleUnit = buildGroundedExamQuestionsFromKnowledgeBank({
      classLevel: '10',
      subject: 'English',
      examKind: 'daily_quiz',
      examId: 'test-c10-eng-u1',
      chapterNumber: 1,
      questionCount: 6,
      includeDescriptive: false,
    });
    expect(c10SingleUnit).not.toBeNull();
    const c10Prompts = c10SingleUnit!.map((q) => q.prompt);
    expect(new Set(c10Prompts).size).toBe(c10Prompts.length);
  });
});
