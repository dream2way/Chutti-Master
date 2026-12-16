import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth/session';
import { resetRateLimitBuckets } from '@/lib/security/rate-limit';
import { askAiTeacher, resetLocalConversationHistory } from '@/modules/ai-teacher/service';
import { loginAccount, resetLocalDevAuthState } from '@/modules/authentication/service';
import { CLASS_1_EXAMS } from '@/modules/assessments/class1-exams';
import { buildGroundedExamQuestionsFromKnowledgeBank } from '@/modules/assessments/class10-exams';
import { resetLocalExamState } from '@/modules/assessments/exam-service';
import {
  findMatchingKnowledgeConcept,
  getAllBundledClass1Records,
} from '@/modules/curriculum/knowledge-bank';
import { resetLocalCurriculumState } from '@/modules/curriculum/repository';
import { resetLocalProfileState } from '@/modules/users/profile-service';
import { GET as eligibleGet } from '@/app/api/v1/curriculum/eligible/route';
import { GET as conceptsGet } from '@/app/api/v1/curriculum/concepts/route';
import { GET as examsGet } from '@/app/api/v1/exams/route';
import { POST as practicePost } from '@/app/api/v1/exams/practice/route';
import type { UserRole } from '@/types/domain';

const CLASS_1_STUDENT_ID = '00000000-0000-4000-8000-000000000013';
const CLASS_10_STUDENT_ID = '00000000-0000-4000-8000-000000000010';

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

describe('Class 1 Term 1 Textbooks, Knowledge Bank, AI Teacher & Assessments', () => {
  beforeEach(() => {
    resetRateLimitBuckets();
    resetLocalDevAuthState();
    resetLocalProfileState();
    resetLocalCurriculumState();
    resetLocalConversationHistory();
    resetLocalExamState();
  });

  it('loads all 42 enriched Class 1 Term 1 & Term 2 lessons across 4 subjects and authenticates demo student', async () => {
    const records = getAllBundledClass1Records();
    expect(records).toHaveLength(42);
    expect(records.every((r) => Boolean(r.explanationTa) && Boolean(r.explanationEn))).toBe(true);

    const auth = await loginAccount(
      { identifier: 'tamil1.student@chuttimaster.local', password: 'ChuttiDemo@2026' },
      'req-c1-login',
    );
    expect(auth.userId).toBe(CLASS_1_STUDENT_ID);
    expect(auth.roles).toEqual(['student']);

    const c1Cookie = await cookieFor(
      CLASS_1_STUDENT_ID,
      'tamil1.student@chuttimaster.local',
      'Iniya M.',
      ['student'],
    );

    const eligibleRes = await eligibleGet(
      new NextRequest('http://localhost:3000/api/v1/curriculum/eligible', {
        headers: { Cookie: c1Cookie },
      }),
    );
    expect(eligibleRes.status).toBe(200);
    const eligibleJson = (await eligibleRes.json()) as {
      data: {
        profile: { classLevel: string };
        subjects: Array<{ name: string; chapters: unknown[] }>;
      };
    };
    expect(eligibleJson.data.profile.classLevel).toBe('1');
    expect(eligibleJson.data.subjects.map((s) => s.name)).toEqual([
      'Tamil',
      'English',
      'Mathematics',
      'Environmental Studies',
    ]);
    const totalChapters = eligibleJson.data.subjects.reduce((sum, s) => sum + s.chapters.length, 0);
    expect(totalChapters).toBe(42);
  });

  it('serves Class 1 Term 1 bilingual concept notes with strict grade isolation', async () => {
    const c1Cookie = await cookieFor(
      CLASS_1_STUDENT_ID,
      'tamil1.student@chuttimaster.local',
      'Iniya M.',
      ['student'],
    );
    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Arjun T.',
      ['student'],
    );

    const c1MathsRes = await conceptsGet(
      new NextRequest('http://localhost:3000/api/v1/curriculum/concepts?subject=Mathematics&chapter=3', {
        headers: { Cookie: c1Cookie },
      }),
    );
    expect(c1MathsRes.status).toBe(200);
    const c1MathsJson = (await c1MathsRes.json()) as {
      data: {
        classLevel: string;
        concepts: Array<{ textbookTitle: string; chapterNumber: number; explanationTa: string }>;
      };
    };
    expect(c1MathsJson.data.classLevel).toBe('1');
    expect(c1MathsJson.data.concepts).toHaveLength(1);
    expect(c1MathsJson.data.concepts[0].chapterNumber).toBe(3);
    expect(c1MathsJson.data.concepts[0].textbookTitle).toContain('Class 1');
    expect(c1MathsJson.data.concepts[0].explanationTa).toMatch(/[\u0B80-\u0BFF]/);

    // Class 1 cannot query Class 10 subjects
    const blockedSubj = await conceptsGet(
      new NextRequest('http://localhost:3000/api/v1/curriculum/concepts?subject=Social%20Science', {
        headers: { Cookie: c1Cookie },
      }),
    );
    const blockedJson = (await blockedSubj.json()) as { data: { concepts: unknown[] } };
    expect(blockedJson.data.concepts).toHaveLength(0);

    // Class 10 student never receives Class 1 concepts
    const c10Res = await conceptsGet(
      new NextRequest('http://localhost:3000/api/v1/curriculum/concepts?subject=Tamil', {
        headers: { Cookie: c10Cookie },
      }),
    );
    const c10Json = (await c10Res.json()) as {
      data: { concepts: Array<{ textbookTitle: string }> };
    };
    expect(c10Json.data.concepts.every((c) => c.textbookTitle.includes('Class 10'))).toBe(true);
  });

  it('grounds AI Teacher replies in Class 1 Term 1 textbooks and blocks out-of-grade topics', async () => {
    const matchEvs = await findMatchingKnowledgeConcept({
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '1',
      medium: 'tamil',
      subject: 'Environmental Studies',
      question: 'உயிருள்ளவை மற்றும் என் உலகம் பற்றி கூறுங்கள்',
    });
    expect(matchEvs).not.toBeNull();
    expect(matchEvs!.concept.subjectName).toBe('Environmental Studies');
    expect(matchEvs!.textbookTitle).toContain('Class 1');

    const matchT2 = await findMatchingKnowledgeConcept({
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '1',
      medium: 'tamil',
      subject: 'Environmental Studies',
      question: 'நமது பசுமை நண்பர்கள் மற்றும் தாவரங்கள் பற்றி சொல்லுங்கள்',
    });
    expect(matchT2).not.toBeNull();
    expect(matchT2!.concept.subjectName).toBe('Environmental Studies');
    expect(matchT2!.textbookTitle).toContain('Class 1');

    const reply = await askAiTeacher(
      {
        userId: CLASS_1_STUDENT_ID,
        email: 'tamil1.student@chuttimaster.local',
        fullName: 'Iniya M.',
        roles: ['student'],
        provider: 'local_dev',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      {
        subject: 'Tamil',
        question: 'யானை வருது மற்றும் மகிழ்வோடு விளையாடு பாடம் சொல்லுங்கள்',
        mode: 'simple',
      },
      'req-c1-ai',
    );
    expect(reply.gradeLevel).toBe('1');
    expect(reply.citations.length).toBeGreaterThan(0);
    expect(reply.citations[0].textbookTitle).toContain('Class 1');
    expect(reply.tamilPart).toMatch(/[\u0B80-\u0BFF]/);

    // Out-of-grade request (Class 10) is politely refused
    const outOfScope = await askAiTeacher(
      {
        userId: CLASS_1_STUDENT_ID,
        email: 'tamil1.student@chuttimaster.local',
        fullName: 'Iniya M.',
        roles: ['student'],
        provider: 'local_dev',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      {
        subject: 'Mathematics',
        question: 'Teach me Class 10 Trigonometry identities',
        mode: 'simple',
      },
      'req-c1-oos',
    );
    expect(outOfScope.outOfGradeScope).toBe(true);
    expect(outOfScope.citations).toHaveLength(0);
  });

  it('publishes Class 1 exams and generates Class 1 chapter practice quizzes from Term 1 concepts', async () => {
    expect(CLASS_1_EXAMS).toHaveLength(6);

    const grounded = buildGroundedExamQuestionsFromKnowledgeBank({
      classLevel: '1',
      subject: 'Mathematics',
      examKind: 'daily_quiz',
      examId: 'test-c1-m',
      chapterNumber: 6,
      questionCount: 4,
      includeDescriptive: false,
    });
    expect(grounded).not.toBeNull();
    expect(grounded!).toHaveLength(4);
    expect(grounded!.every((q) => q.questionType === 'mcq')).toBe(true);

    const c1Cookie = await cookieFor(
      CLASS_1_STUDENT_ID,
      'tamil1.student@chuttimaster.local',
      'Iniya M.',
      ['student'],
    );

    const listRes = await examsGet(
      new NextRequest('http://localhost:3000/api/v1/exams', { headers: { Cookie: c1Cookie } }),
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      data: { exams: Array<{ id: string; classLevel: string }> };
    };
    expect(listJson.data.exams).toHaveLength(6);
    expect(listJson.data.exams.every((e) => e.classLevel === '1')).toBe(true);

    const practiceRes = await practicePost(
      new NextRequest('http://localhost:3000/api/v1/exams/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c1Cookie },
        body: JSON.stringify({ subject: 'Environmental Studies', chapterNumber: 4, questionCount: 4 }),
      }),
    );
    expect(practiceRes.status).toBe(201);
    const practiceJson = (await practiceRes.json()) as {
      data: { exam: { classLevel: string; subject: string; questionCount: number } };
    };
    expect(practiceJson.data.exam.classLevel).toBe('1');
    expect(practiceJson.data.exam.subject).toBe('Environmental Studies');
    expect(practiceJson.data.exam.questionCount).toBe(4);
  });
});
