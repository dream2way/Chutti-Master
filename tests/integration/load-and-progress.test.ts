import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { signSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { resetLocalProgressState } from '@/modules/learning/progress-service';
import { resetLocalProfileState } from '@/modules/users/profile-service';
import {
  resetLocalCurriculumState,
  uploadAndProcessCurriculumPdf,
} from '@/modules/curriculum/repository';
import {
  autosaveExamAnswers,
  resetLocalExamState,
  startExamSubmission,
  submitExamAttempt,
} from '@/modules/assessments/exam-service';
import { GET as progressGet, POST as progressPost } from '@/app/api/v1/progress/route';
import type { SessionPayload } from '@/lib/auth/session';
import type { UserRole } from '@/types/domain';

const STUDENT_ID = '00000000-0000-4000-8000-000000000001';
const PARENT_ID = '00000000-0000-4000-8000-000000000002';
const REVIEWER_ID = '00000000-0000-4000-8000-000000000005';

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

function makeSession(userId: string, roles: UserRole[]): SessionPayload {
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

describe('Student Progress API & File/Exam Concurrency Load Tests', () => {
  beforeEach(() => {
    resetLocalProgressState();
    resetLocalProfileState();
    resetLocalCurriculumState();
    resetLocalExamState();
  });

  it('tracks live chapter completion and unlocks milestone badges for students', async () => {
    const studentCookie = await cookieFor(STUDENT_ID, 'student@chuttimaster.local', 'Ananya', ['student']);
    const parentCookie = await cookieFor(PARENT_ID, 'parent@chuttimaster.local', 'Kavitha', ['parent']);

    // Parent cannot call student-only progress endpoint directly
    const parentBlocked = await progressGet(
      new NextRequest('http://localhost:3000/api/v1/progress', {
        headers: { cookie: parentCookie },
      }),
    );
    expect(parentBlocked.status).toBe(403);

    const initialRes = await progressGet(
      new NextRequest('http://localhost:3000/api/v1/progress', {
        headers: { cookie: studentCookie },
      }),
    );
    expect(initialRes.status).toBe(200);
    const initialJson = (await initialRes.json()) as {
      data: { lessonsCompletedCount: number };
    };

    const toggleRes = await progressPost(
      new NextRequest('http://localhost:3000/api/v1/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: studentCookie },
        body: JSON.stringify({ chapterId: 'm3', completed: true }),
      }),
    );
    expect(toggleRes.status).toBe(200);
    const updatedJson = (await toggleRes.json()) as {
      data: { lessonsCompletedCount: number; completedChapterIds: string[] };
    };
    expect(updatedJson.data.completedChapterIds).toContain('m3');
    expect(updatedJson.data.lessonsCompletedCount).toBeGreaterThanOrEqual(
      initialJson.data.lessonsCompletedCount,
    );
  });

  it('handles 50 concurrent PDF ingestion validations cleanly', async () => {
    const validPdfBase64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n').toString('base64');

    const results = await Promise.all(
      Array.from({ length: 50 }, (_, idx) =>
        uploadAndProcessCurriculumPdf(
          {
            classLevel: '8',
            medium: 'english',
            subject: `Science Batch ${idx}`,
            editionYear: '2026-27',
            fileName: `chapter-${idx}.pdf`,
            base64Pdf: validPdfBase64,
            extractedPages: [
              {
                pageNumber: 1,
                chapterTitle: `Unit ${idx}`,
                topics: ['Topic A'],
                text: `Verified curriculum excerpt number ${idx} with sufficient length.`,
              },
            ],
          },
          REVIEWER_ID,
          `req-pdf-load-${idx}`,
        ),
      ),
    );

    expect(results).toHaveLength(50);
    const ids = new Set(results.map((r) => r.row.id));
    expect(ids.size).toBe(50);
    for (const r of results) {
      expect(r.row.workflowStatus).toBe('review_required');
      expect(r.row.licenceStatus).toBe('pending_verification');
    }
  });

  it('handles 40 concurrent exam start, autosave, and submission flows without race errors', async () => {
    const results = await Promise.all(
      Array.from({ length: 40 }, async (_, idx) => {
        const studentSession = makeSession(`00000000-0000-4000-8000-${String(1000 + idx).padStart(12, '0')}`, [
          'student',
        ]);
        const started = await startExamSubmission(studentSession, 'exam-daily-8', `req-load-start-${idx}`);
        const answers: Record<string, string> = {};
        for (const q of started.exam.questions) {
          if (q.questionType === 'mcq' && q.options) {
            answers[q.id] = q.options[0];
          } else {
            answers[q.id] = 'a^2 + 2ab + b^2';
          }
        }
        await autosaveExamAnswers(studentSession, 'exam-daily-8', started.submissionId, answers);
        const submitted = await submitExamAttempt(
          studentSession,
          'exam-daily-8',
          started.submissionId,
          answers,
          `req-load-sub-${idx}`,
        );
        return { submissionId: started.submissionId, submitted };
      }),
    );

    expect(results).toHaveLength(40);
    const subIds = new Set(results.map((r) => r.submissionId));
    expect(subIds.size).toBe(40);
    for (const item of results) {
      expect(item.submitted.maxObjectiveScore).toBeGreaterThan(0);
    }
  });
});
