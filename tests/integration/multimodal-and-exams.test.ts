import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { signSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { resetRateLimitBuckets } from '@/lib/security/rate-limit';
import { resetLocalMediaStore } from '@/lib/storage/media';
import { resetLocalProfileState } from '@/modules/users/profile-service';
import { resetLocalCurriculumState } from '@/modules/curriculum/repository';
import { resetLocalEnglishPracticeHistory } from '@/modules/ai-teacher/multimodal';
import {
  autosaveExamAnswers,
  resetLocalExamState,
  startExamSubmission,
} from '@/modules/assessments/exam-service';
import { POST as homeworkPost } from '@/app/api/v1/ai/homework/route';
import { POST as voicePost } from '@/app/api/v1/ai/voice/route';
import { GET as englishGet, POST as englishPost } from '@/app/api/v1/ai/english/route';
import { DELETE as mediaDelete } from '@/app/api/v1/ai/media/[id]/route';
import { POST as examGeneratePost } from '@/app/api/v1/exams/generate/route';
import { POST as examApprovePost } from '@/app/api/v1/exams/[id]/approve/route';
import { POST as examStartPost } from '@/app/api/v1/exams/[id]/start/route';
import { PUT as examAutosavePut } from '@/app/api/v1/exams/[id]/autosave/route';
import { POST as examSubmitPost } from '@/app/api/v1/exams/[id]/submit/route';
import { GET as teacherQueueGet } from '@/app/api/v1/teacher/queue/route';
import { POST as teacherGradingPost } from '@/app/api/v1/teacher/grading/[reviewId]/route';
import type { UserRole } from '@/types/domain';

const STUDENT_ID = '00000000-0000-4000-8000-000000000001';
const OTHER_STUDENT_ID = '00000000-0000-4000-8000-000000000012';
const TEACHER_ID = '00000000-0000-4000-8000-000000000003';

// Valid 1x1 PNG header + minimal payload
const VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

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

describe('Phase 7 & 8: Multimodal AI, Media Retention, Timed Exams & Teacher Grading Gate', () => {
  beforeEach(() => {
    resetRateLimitBuckets();
    resetLocalMediaStore();
    resetLocalProfileState();
    resetLocalCurriculumState();
    resetLocalEnglishPracticeHistory();
    resetLocalExamState();
  });

  it('validates homework photo magic bytes, supports owner deletion, and runs voice/english AI', async () => {
    const studentCookie = await cookieFor(
      STUDENT_ID,
      'student@chuttimaster.local',
      'Ananya K.',
      ['student'],
    );
    const otherStudentCookie = await cookieFor(
      OTHER_STUDENT_ID,
      'kavin.student@chuttimaster.local',
      'Kavin K.',
      ['student'],
    );

    // Rejects mismatched magic bytes claiming image/png
    const spoofedRes = await homeworkPost(
      new NextRequest('http://localhost:3000/api/v1/ai/homework', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          subject: 'Mathematics',
          mimeType: 'image/png',
          fileName: 'fake.png',
          base64Data: Buffer.from('not-a-png-file').toString('base64'),
        }),
      }),
    );
    expect(spoofedRes.status).toBe(400);

    // Accepts valid PNG and returns grounded Mathematics explanation + mediaId
    const validRes = await homeworkPost(
      new NextRequest('http://localhost:3000/api/v1/ai/homework', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          subject: 'Mathematics',
          mimeType: 'image/png',
          fileName: 'algebra.png',
          base64Data: VALID_PNG_BASE64,
          promptNote: 'Help with (a+b)^2',
        }),
      }),
    );
    expect(validRes.status).toBe(200);
    const validJson = (await validRes.json()) as {
      data: { mediaId: string; citations: unknown[] };
    };
    expect(validJson.data.mediaId).toMatch(/^media-/);
    expect(validJson.data.citations.length).toBe(1);

    // Another student cannot delete this student's uploaded homework photo
    const forbiddenDel = await mediaDelete(
      new NextRequest(`http://localhost:3000/api/v1/ai/media/${validJson.data.mediaId}`, {
        method: 'DELETE',
        headers: { Cookie: otherStudentCookie },
      }),
      { params: Promise.resolve({ id: validJson.data.mediaId }) },
    );
    expect(forbiddenDel.status).toBe(403);

    // Owner can delete uploaded media
    const ownerDel = await mediaDelete(
      new NextRequest(`http://localhost:3000/api/v1/ai/media/${validJson.data.mediaId}`, {
        method: 'DELETE',
        headers: { Cookie: studentCookie },
      }),
      { params: Promise.resolve({ id: validJson.data.mediaId }) },
    );
    expect(ownerDel.status).toBe(200);

    // Voice AI & English Speaking Practice endpoints succeed
    const voiceRes = await voicePost(
      new NextRequest('http://localhost:3000/api/v1/ai/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          subject: 'Mathematics',
          transcript: 'How do I expand (a+b)^2?',
          durationSeconds: 8,
          mode: 'slow',
        }),
      }),
    );
    expect(voiceRes.status).toBe(200);

    const engRes = await englishPost(
      new NextRequest('http://localhost:3000/api/v1/ai/english', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          track: 'speaking',
          promptTitle: 'Introduce yourself',
          responseText: 'my name is Ananya and i enjoy learning Science and Mathematics',
        }),
      }),
    );
    expect(engRes.status).toBe(200);
    const engJson = (await engRes.json()) as {
      data: {
        encouragement: string;
        improvedVersion?: string;
        tamilEncouragement?: string;
        pronunciationTip: string;
        vocabularyNote: string;
      };
    };
    expect(engJson.data.encouragement).toContain('Ananya');
    expect(engJson.data.improvedVersion).toBe(
      'My name is Ananya and I enjoy learning Science and Mathematics.',
    );
    expect(engJson.data.tamilEncouragement).toMatch(/[\u0B80-\u0BFF]/);

    const grammarRes = await englishPost(
      new NextRequest('http://localhost:3000/api/v1/ai/english', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          track: 'grammar',
          promptTitle: 'Yesterday at school',
          responseText: 'Yesterday I solved five algebra problems neatly.',
        }),
      }),
    );
    expect(grammarRes.status).toBe(200);
    const grammarJson = (await grammarRes.json()) as {
      data: { pronunciationTip: string; vocabularyNote: string; confidenceBadge: string };
    };
    expect(grammarJson.data.vocabularyNote).not.toBe(engJson.data.vocabularyNote);
    expect(grammarJson.data.confidenceBadge).toBe('Grammar Star');

    // Practice history is persisted per student and isolated from other students
    const historyRes = await englishGet(
      new NextRequest('http://localhost:3000/api/v1/ai/english', {
        method: 'GET',
        headers: { Cookie: studentCookie },
      }),
    );
    expect(historyRes.status).toBe(200);
    const historyJson = (await historyRes.json()) as {
      data: { turns: Array<{ track: string; promptTitle: string }>; totalSessions: number };
    };
    expect(historyJson.data.totalSessions).toBe(2);
    expect(historyJson.data.turns[0].track).toBe('grammar');

    const otherHistoryRes = await englishGet(
      new NextRequest('http://localhost:3000/api/v1/ai/english', {
        method: 'GET',
        headers: { Cookie: otherStudentCookie },
      }),
    );
    expect(otherHistoryRes.status).toBe(200);
    const otherHistoryJson = (await otherHistoryRes.json()) as {
      data: { turns: unknown[]; totalSessions: number };
    };
    expect(otherHistoryJson.data.turns).toHaveLength(0);
  });

  it('enforces AI exam approval gate, server-side timer, autosave, objective scoring & teacher grading review', async () => {
    const studentCookie = await cookieFor(
      STUDENT_ID,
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

    // Teacher generates AI paper -> starts in pending_teacher_approval
    const genRes = await examGeneratePost(
      new NextRequest('http://localhost:3000/api/v1/exams/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
        body: JSON.stringify({
          examKind: 'weekly_test',
          title: 'Generated Algebra Check',
          subject: 'Mathematics',
          classLevel: '8',
          medium: 'english',
          durationMinutes: 15,
        }),
      }),
    );
    expect(genRes.status).toBe(201);
    const genJson = (await genRes.json()) as { data: { exam: { id: string; status: string } } };
    expect(genJson.data.exam.status).toBe('pending_teacher_approval');
    const generatedExamId = genJson.data.exam.id;

    // Student CANNOT start unapproved AI paper
    const blockedStart = await examStartPost(
      new NextRequest(`http://localhost:3000/api/v1/exams/${generatedExamId}/start`, {
        method: 'POST',
        headers: { Cookie: studentCookie },
      }),
      { params: Promise.resolve({ id: generatedExamId }) },
    );
    expect(blockedStart.status).toBe(403);

    // Teacher approves & publishes exam
    const approveRes = await examApprovePost(
      new NextRequest(`http://localhost:3000/api/v1/exams/${generatedExamId}/approve`, {
        method: 'POST',
        headers: { Cookie: teacherCookie },
      }),
      { params: Promise.resolve({ id: generatedExamId }) },
    );
    expect(approveRes.status).toBe(200);

    // Student starts weekly test (has 1 MCQ + 1 descriptive short_answer)
    const startRes = await examStartPost(
      new NextRequest('http://localhost:3000/api/v1/exams/exam-weekly-8/start', {
        method: 'POST',
        headers: { Cookie: studentCookie },
      }),
      { params: Promise.resolve({ id: 'exam-weekly-8' }) },
    );
    expect(startRes.status).toBe(201);
    const startJson = (await startRes.json()) as {
      data: { submissionId: string; exam: { questions: Array<{ id: string; answerKey?: string }> } };
    };
    // Answer key must never be leaked to client on start
    expect(startJson.data.exam.questions[0].answerKey).toBeUndefined();

    // Student autosaves answers
    const saveRes = await examAutosavePut(
      new NextRequest('http://localhost:3000/api/v1/exams/exam-weekly-8/autosave', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          submissionId: startJson.data.submissionId,
          answers: { 'wq-1': 'x^2 + 6x + 9' },
        }),
      }),
      { params: Promise.resolve({ id: 'exam-weekly-8' }) },
    );
    expect(saveRes.status).toBe(200);

    // Student submits exam with wrong/correct + descriptive answer
    const submitRes = await examSubmitPost(
      new NextRequest('http://localhost:3000/api/v1/exams/exam-weekly-8/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          submissionId: startJson.data.submissionId,
          answers: {
            'wq-1': 'x^2 + 6x + 9',
            'wq-2': 'Splitting the square gives two rectangles of size a times b plus a squared and b squared.',
          },
        }),
      }),
      { params: Promise.resolve({ id: 'exam-weekly-8' }) },
    );
    expect(submitRes.status).toBe(200);
    const submitJson = (await submitRes.json()) as {
      data: { objectiveScore: number; pendingTeacherReview: boolean };
    };
    expect(submitJson.data.objectiveScore).toBe(2);
    expect(submitJson.data.pendingTeacherReview).toBe(true);

    // Teacher sees review in queue and approves it (students cannot approve!)
    const queueRes = await teacherQueueGet(
      new NextRequest('http://localhost:3000/api/v1/teacher/queue', {
        headers: { Cookie: teacherCookie },
      }),
    );
    expect(queueRes.status).toBe(200);
    const queueJson = (await queueRes.json()) as {
      data: { gradingReviews: Array<{ id: string; status: string }> };
    };
    const latestReviewId = queueJson.data.gradingReviews[0].id;

    const studentForbiddenGrade = await teacherGradingPost(
      new NextRequest(`http://localhost:3000/api/v1/teacher/grading/${latestReviewId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({ finalScore: 5, teacherNotes: 'Self grading attempt' }),
      }),
      { params: Promise.resolve({ reviewId: latestReviewId }) },
    );
    expect(studentForbiddenGrade.status).toBe(403);

    const teacherApproveRes = await teacherGradingPost(
      new NextRequest(`http://localhost:3000/api/v1/teacher/grading/${latestReviewId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
        body: JSON.stringify({ finalScore: 5, teacherNotes: 'Well explained geometric reasoning.' }),
      }),
      { params: Promise.resolve({ reviewId: latestReviewId }) },
    );
    expect(teacherApproveRes.status).toBe(200);

    // Server-side timer expiry rejects late autosave
    const timedAttempt = await startExamSubmission(
      {
        userId: STUDENT_ID,
        email: 'student@chuttimaster.local',
        fullName: 'Ananya K.',
        roles: ['student'],
        provider: 'local_dev',
        iat: 0,
        exp: 9999999999,
      },
      'exam-daily-8',
      'req-timer-test',
      1_000_000,
    );
    await expect(
      autosaveExamAnswers(
        {
          userId: STUDENT_ID,
          email: 'student@chuttimaster.local',
          fullName: 'Ananya K.',
          roles: ['student'],
          provider: 'local_dev',
          iat: 0,
          exp: 9999999999,
        },
        'exam-daily-8',
        timedAttempt.submissionId,
        { 'dq-1': '11' },
        1_000_000 + 11 * 60 * 1000,
      ),
    ).rejects.toThrow(/expired/i);
  });
});
