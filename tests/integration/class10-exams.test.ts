import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth/session';
import { resetLocalExamState } from '@/modules/assessments/exam-service';
import { resetLocalProfileState } from '@/modules/users/profile-service';
import { GET as examsListGet } from '@/app/api/v1/exams/route';
import { POST as examGeneratePost } from '@/app/api/v1/exams/generate/route';
import { POST as examApprovePost } from '@/app/api/v1/exams/[id]/approve/route';
import { POST as examStartPost } from '@/app/api/v1/exams/[id]/start/route';
import { PUT as examAutosavePut } from '@/app/api/v1/exams/[id]/autosave/route';
import { POST as examSubmitPost } from '@/app/api/v1/exams/[id]/submit/route';
import { GET as teacherQueueGet } from '@/app/api/v1/teacher/queue/route';
import { POST as teacherGradingPost } from '@/app/api/v1/teacher/grading/[reviewId]/route';
import { GET as examSubmissionsGet } from '@/app/api/v1/exams/submissions/route';
import { GET as parentReportGet } from '@/app/api/v1/reports/parent/route';
import type { UserRole } from '@/types/domain';

const CLASS_8_STUDENT_ID = '00000000-0000-4000-8000-000000000001';
const CLASS_10_STUDENT_ID = '00000000-0000-4000-8000-000000000010';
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

describe('Class 10 TN State Board Practice Quizzes, Weekly Tests & Model Exams', () => {
  beforeEach(() => {
    resetLocalProfileState();
    resetLocalExamState();
  });

  it('enforces grade isolation so Class 10 students see all 17 Class 10 exams and Class 8 students see only Class 8 exams', async () => {
    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Arjun T.',
      ['student'],
    );
    const c8Cookie = await cookieFor(
      CLASS_8_STUDENT_ID,
      'student@chuttimaster.local',
      'Ananya K.',
      ['student'],
    );

    const c10Res = await examsListGet(
      new NextRequest('http://localhost:3000/api/v1/exams', { headers: { cookie: c10Cookie } }),
    );
    expect(c10Res.status).toBe(200);
    const c10Json = (await c10Res.json()) as {
      data: { exams: Array<{ id: string; classLevel: string; subject: string }> };
    };
    expect(c10Json.data.exams).toHaveLength(17);
    expect(c10Json.data.exams.every((e) => e.classLevel === '10' && e.id.startsWith('exam-c10-'))).toBe(
      true,
    );

    const c8Res = await examsListGet(
      new NextRequest('http://localhost:3000/api/v1/exams', { headers: { cookie: c8Cookie } }),
    );
    expect(c8Res.status).toBe(200);
    const c8Json = (await c8Res.json()) as {
      data: { exams: Array<{ id: string; classLevel: string }> };
    };
    expect(c8Json.data.exams).toHaveLength(3);
    expect(c8Json.data.exams.every((e) => e.classLevel === '8' && e.id.endsWith('-8'))).toBe(true);
  });

  it('runs Class 10 Daily Mixed Practice Quiz end-to-end with immediate grading', async () => {
    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Arjun T.',
      ['student'],
    );

    const startRes = await examStartPost(
      new NextRequest('http://localhost:3000/api/v1/exams/exam-c10-daily-mixed/start', {
        method: 'POST',
        headers: { cookie: c10Cookie },
      }),
      { params: Promise.resolve({ id: 'exam-c10-daily-mixed' }) },
    );
    expect(startRes.status).toBe(201);
    const startJson = (await startRes.json()) as {
      data: {
        submissionId: string;
        exam: { questions: Array<{ id: string; answerKey?: string }> };
      };
    };
    expect(startJson.data.exam.questions).toHaveLength(5);
    expect(startJson.data.exam.questions.every((q) => q.answerKey === undefined)).toBe(true);

    const answers = {
      'c10-dq-1': '12',
      'c10-dq-2': 'kg m/s',
      'c10-dq-3': '1914',
      'c10-dq-4': "Liam O'Flaherty",
      'c10-dq-5': 'பாவலரேறு பெருஞ்சித்திரனார்',
    };

    const saveRes = await examAutosavePut(
      new NextRequest('http://localhost:3000/api/v1/exams/exam-c10-daily-mixed/autosave', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', cookie: c10Cookie },
        body: JSON.stringify({
          submissionId: startJson.data.submissionId,
          answers: { 'c10-dq-1': '12' },
        }),
      }),
      { params: Promise.resolve({ id: 'exam-c10-daily-mixed' }) },
    );
    expect(saveRes.status).toBe(200);

    const submitRes = await examSubmitPost(
      new NextRequest('http://localhost:3000/api/v1/exams/exam-c10-daily-mixed/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: c10Cookie },
        body: JSON.stringify({
          submissionId: startJson.data.submissionId,
          answers,
        }),
      }),
      { params: Promise.resolve({ id: 'exam-c10-daily-mixed' }) },
    );
    expect(submitRes.status).toBe(200);
    const submitJson = (await submitRes.json()) as {
      data: {
        objectiveScore: number;
        maxObjectiveScore: number;
        pendingTeacherReview: boolean;
        status: string;
      };
    };
    expect(submitJson.data.objectiveScore).toBe(5);
    expect(submitJson.data.maxObjectiveScore).toBe(5);
    expect(submitJson.data.pendingTeacherReview).toBe(false);
    expect(submitJson.data.status).toBe('graded');
  });

  it('queues Class 10 Maths Weekly Test descriptive answer for teacher review', async () => {
    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Arjun T.',
      ['student'],
    );
    const teacherCookie = await cookieFor(
      TEACHER_ID,
      'teacher@chuttimaster.local',
      'Meenakshi R.',
      ['teacher'],
    );

    const startRes = await examStartPost(
      new NextRequest('http://localhost:3000/api/v1/exams/exam-c10-maths-weekly/start', {
        method: 'POST',
        headers: { cookie: c10Cookie },
      }),
      { params: Promise.resolve({ id: 'exam-c10-maths-weekly' }) },
    );
    expect(startRes.status).toBe(201);
    const startJson = (await startRes.json()) as { data: { submissionId: string } };

    const submitRes = await examSubmitPost(
      new NextRequest('http://localhost:3000/api/v1/exams/exam-c10-maths-weekly/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: c10Cookie },
        body: JSON.stringify({
          submissionId: startJson.data.submissionId,
          answers: {
            'c10-math-1': 'q^p',
            'c10-math-2': '39',
            'c10-math-3': '0',
            'c10-math-4': '2πrh',
            'c10-math-5':
              'A line parallel to one side of a triangle divides the other two sides in the same ratio.',
          },
        }),
      }),
      { params: Promise.resolve({ id: 'exam-c10-maths-weekly' }) },
    );
    expect(submitRes.status).toBe(200);
    const submitJson = (await submitRes.json()) as {
      data: { objectiveScore: number; pendingTeacherReview: boolean };
    };
    expect(submitJson.data.objectiveScore).toBe(6);
    expect(submitJson.data.pendingTeacherReview).toBe(true);

    const queueRes = await teacherQueueGet(
      new NextRequest('http://localhost:3000/api/v1/teacher/queue', {
        headers: { cookie: teacherCookie },
      }),
    );
    expect(queueRes.status).toBe(200);
    const queueJson = (await queueRes.json()) as {
      data: { gradingReviews: Array<{ submissionId: string; examId: string }> };
    };
    expect(
      queueJson.data.gradingReviews.some(
        (r) =>
          r.submissionId === startJson.data.submissionId && r.examId === 'exam-c10-maths-weekly',
      ),
    ).toBe(true);
  });

  it('generates real Class 10 Science questions from the Knowledge Bank and gates student access on teacher approval', async () => {
    const teacherCookie = await cookieFor(
      TEACHER_ID,
      'teacher@chuttimaster.local',
      'Meenakshi R.',
      ['teacher'],
    );
    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Arjun T.',
      ['student'],
    );

    const genRes = await examGeneratePost(
      new NextRequest('http://localhost:3000/api/v1/exams/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: teacherCookie },
        body: JSON.stringify({
          examKind: 'weekly_test',
          title: 'Class 10 Science Knowledge Bank Test',
          subject: 'Science',
          classLevel: '10',
          medium: 'tamil',
          durationMinutes: 25,
        }),
      }),
    );
    expect(genRes.status).toBe(201);
    const genJson = (await genRes.json()) as {
      data: {
        exam: {
          id: string;
          status: string;
          questions: Array<{ prompt: string; options?: string[]; chapterTitle: string }>;
        };
      };
    };
    const draft = genJson.data.exam;
    expect(draft.status).toBe('pending_teacher_approval');
    expect(draft.questions.length).toBeGreaterThanOrEqual(4);
    for (const q of draft.questions) {
      expect(q.prompt).not.toContain('Core principle A');
      expect(q.options ?? []).not.toContain('Distractor B');
    }

    // Student cannot start unapproved draft
    const blockedStart = await examStartPost(
      new NextRequest(`http://localhost:3000/api/v1/exams/${draft.id}/start`, {
        method: 'POST',
        headers: { cookie: c10Cookie },
      }),
      { params: Promise.resolve({ id: draft.id }) },
    );
    expect(blockedStart.status).toBe(403);

    // Teacher approves draft -> student can start
    const approveRes = await examApprovePost(
      new NextRequest(`http://localhost:3000/api/v1/exams/${draft.id}/approve`, {
        method: 'POST',
        headers: { cookie: teacherCookie },
      }),
      { params: Promise.resolve({ id: draft.id }) },
    );
    expect(approveRes.status).toBe(200);

    const allowedStart = await examStartPost(
      new NextRequest(`http://localhost:3000/api/v1/exams/${draft.id}/start`, {
        method: 'POST',
        headers: { cookie: c10Cookie },
      }),
      { params: Promise.resolve({ id: draft.id }) },
    );
    expect(allowedStart.status).toBe(201);
  });

  it('surfaces teacher-approved grades and feedback on student exam history and enforces cross-student isolation', async () => {
    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Arjun T.',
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
    const parentCookie = await cookieFor(
      PARENT_ID,
      'parent@chuttimaster.local',
      'Kavitha K.',
      ['parent'],
    );

    const startRes = await examStartPost(
      new NextRequest('http://localhost:3000/api/v1/exams/exam-c10-maths-weekly/start', {
        method: 'POST',
        headers: { cookie: c10Cookie },
      }),
      { params: Promise.resolve({ id: 'exam-c10-maths-weekly' }) },
    );
    const startJson = (await startRes.json()) as { data: { submissionId: string } };

    await examSubmitPost(
      new NextRequest('http://localhost:3000/api/v1/exams/exam-c10-maths-weekly/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: c10Cookie },
        body: JSON.stringify({
          submissionId: startJson.data.submissionId,
          answers: {
            'c10-math-1': 'q^p',
            'c10-math-2': '39',
            'c10-math-3': '0',
            'c10-math-4': '2πrh',
            'c10-math-5': 'A line parallel to one side divides the other two sides proportionally.',
          },
        }),
      }),
      { params: Promise.resolve({ id: 'exam-c10-maths-weekly' }) },
    );

    const queueRes = await teacherQueueGet(
      new NextRequest('http://localhost:3000/api/v1/teacher/queue', {
        headers: { cookie: teacherCookie },
      }),
    );
    const queueJson = (await queueRes.json()) as {
      data: { gradingReviews: Array<{ id: string; submissionId: string }> };
    };
    const review = queueJson.data.gradingReviews.find(
      (r) => r.submissionId === startJson.data.submissionId,
    );
    expect(review).toBeDefined();

    const gradeRes = await teacherGradingPost(
      new NextRequest(`http://localhost:3000/api/v1/teacher/grading/${review!.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: teacherCookie },
        body: JSON.stringify({
          finalScore: 8,
          teacherNotes: 'Clear Thales Theorem statement!',
        }),
      }),
      { params: Promise.resolve({ reviewId: review!.id }) },
    );
    expect(gradeRes.status).toBe(200);

    const histRes = await examSubmissionsGet(
      new NextRequest('http://localhost:3000/api/v1/exams/submissions', {
        headers: { cookie: c10Cookie },
      }),
    );
    expect(histRes.status).toBe(200);
    const histJson = (await histRes.json()) as {
      data: {
        submissions: Array<{
          submissionId: string;
          status: string;
          finalScore?: number;
          teacherNotes?: string;
        }>;
      };
    };
    const item = histJson.data.submissions.find(
      (s) => s.submissionId === startJson.data.submissionId,
    );
    expect(item?.status).toBe('graded');
    expect(item?.finalScore).toBe(8);
    expect(item?.teacherNotes).toBe('Clear Thales Theorem statement!');

    // Cross-student access must be blocked (403)
    const crossStudentRes = await examSubmissionsGet(
      new NextRequest(
        `http://localhost:3000/api/v1/exams/submissions?studentId=${CLASS_10_STUDENT_ID}`,
        { headers: { cookie: c8Cookie } },
      ),
    );
    expect(crossStudentRes.status).toBe(403);

    // Verified parent can view linked child's exam submissions and parent report recentExams
    const c8StartRes = await examStartPost(
      new NextRequest('http://localhost:3000/api/v1/exams/exam-daily-8/start', {
        method: 'POST',
        headers: { cookie: c8Cookie },
      }),
      { params: Promise.resolve({ id: 'exam-daily-8' }) },
    );
    const c8StartJson = (await c8StartRes.json()) as { data: { submissionId: string } };
    await examSubmitPost(
      new NextRequest('http://localhost:3000/api/v1/exams/exam-daily-8/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: c8Cookie },
        body: JSON.stringify({
          submissionId: c8StartJson.data.submissionId,
          answers: { 'dq-1': '11', 'dq-2': 'carbon dioxide', 'dq-3': 'a^2 + 2ab + b^2' },
        }),
      }),
      { params: Promise.resolve({ id: 'exam-daily-8' }) },
    );

    const parentChildSubsRes = await examSubmissionsGet(
      new NextRequest(
        `http://localhost:3000/api/v1/exams/submissions?studentId=${CLASS_8_STUDENT_ID}`,
        { headers: { cookie: parentCookie } },
      ),
    );
    expect(parentChildSubsRes.status).toBe(200);

    const parentRepRes = await parentReportGet(
      new NextRequest(
        `http://localhost:3000/api/v1/reports/parent?studentId=${CLASS_8_STUDENT_ID}&period=weekly`,
        { headers: { cookie: parentCookie } },
      ),
    );
    expect(parentRepRes.status).toBe(200);
    const parentRepJson = (await parentRepRes.json()) as {
      data: { report: { recentExams?: Array<{ submissionId: string; scoreLabel: string }> } };
    };
    expect(
      parentRepJson.data.report.recentExams?.some(
        (ex) => ex.submissionId === c8StartJson.data.submissionId && ex.scoreLabel === '4 / 4',
      ),
    ).toBe(true);
  });
});
