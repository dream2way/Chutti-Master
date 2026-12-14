import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth/session';
import { resetLocalCurriculumState } from '@/modules/curriculum/repository';
import { resetLocalProgressState } from '@/modules/learning/progress-service';
import { resetLocalReportsState } from '@/modules/reports/reports-service';
import { resetLocalProfileState } from '@/modules/users/profile-service';
import { GET as conceptsGet } from '@/app/api/v1/curriculum/concepts/route';
import { GET as studyPlansGet } from '@/app/api/v1/study-plans/route';
import { POST as studyPlansGeneratePost } from '@/app/api/v1/study-plans/generate/route';
import type { UserRole } from '@/types/domain';

const CLASS_8_STUDENT_ID = '00000000-0000-4000-8000-000000000001';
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

describe('Bilingual Lesson Reader Concepts & Smart Study Plan Generator', () => {
  beforeEach(() => {
    resetLocalProfileState();
    resetLocalCurriculumState();
    resetLocalProgressState();
    resetLocalReportsState();
  });

  it('serves grounded bilingual concept notes with strict grade and subject isolation', async () => {
    const unauth = await conceptsGet(
      new NextRequest('http://localhost:3000/api/v1/curriculum/concepts?subject=Mathematics'),
    );
    expect(unauth.status).toBe(401);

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

    const c10MathsRes = await conceptsGet(
      new NextRequest(
        'http://localhost:3000/api/v1/curriculum/concepts?subject=Mathematics&chapter=1',
        { headers: { Cookie: c10Cookie } },
      ),
    );
    expect(c10MathsRes.status).toBe(200);
    const c10MathsJson = (await c10MathsRes.json()) as {
      data: {
        classLevel: string;
        concepts: Array<{
          chapterNumber: number;
          explanationTa: string;
          explanationEn: string;
          pageStart: number;
        }>;
      };
    };
    expect(c10MathsJson.data.classLevel).toBe('10');
    expect(c10MathsJson.data.concepts.length).toBeGreaterThan(0);
    expect(c10MathsJson.data.concepts[0].chapterNumber).toBe(1);
    expect(c10MathsJson.data.concepts[0].explanationTa).toMatch(/[\u0B80-\u0BFF]/);
    expect(c10MathsJson.data.concepts[0].explanationEn.length).toBeGreaterThan(10);

    const c10ScienceSearch = await conceptsGet(
      new NextRequest(
        'http://localhost:3000/api/v1/curriculum/concepts?subject=Science&q=Newton',
        { headers: { Cookie: c10Cookie } },
      ),
    );
    expect(c10ScienceSearch.status).toBe(200);
    const c10ScienceJson = (await c10ScienceSearch.json()) as {
      data: { concepts: Array<{ subjectName: string }> };
    };
    expect(c10ScienceJson.data.concepts.length).toBeGreaterThan(0);
    expect(c10ScienceJson.data.concepts[0].subjectName).toBe('Science');

    const c10SocialFallback = await conceptsGet(
      new NextRequest(
        'http://localhost:3000/api/v1/curriculum/concepts?subject=Social%20Science&chapter=1',
        { headers: { Cookie: c10Cookie } },
      ),
    );
    expect(c10SocialFallback.status).toBe(200);
    const c10SocialJson = (await c10SocialFallback.json()) as {
      data: { concepts: Array<{ subjectName: string }> };
    };
    expect(c10SocialJson.data.concepts.length).toBeGreaterThan(0);

    const ineligibleRes = await conceptsGet(
      new NextRequest(
        'http://localhost:3000/api/v1/curriculum/concepts?subject=Accountancy',
        { headers: { Cookie: c10Cookie } },
      ),
    );
    expect(ineligibleRes.status).toBe(200);
    const ineligibleJson = (await ineligibleRes.json()) as {
      data: { concepts: unknown[] };
    };
    expect(ineligibleJson.data.concepts).toHaveLength(0);

    // Class 8 student only sees Class 8 cleared pilot notes, never Class 10 bundles
    const c8MathsRes = await conceptsGet(
      new NextRequest('http://localhost:3000/api/v1/curriculum/concepts?subject=Mathematics', {
        headers: { Cookie: c8Cookie },
      }),
    );
    expect(c8MathsRes.status).toBe(200);
    const c8MathsJson = (await c8MathsRes.json()) as {
      data: {
        classLevel: string;
        concepts: Array<{ textbookTitle: string; explanationEn: string }>;
      };
    };
    expect(c8MathsJson.data.classLevel).toBe('8');
    expect(c8MathsJson.data.concepts.length).toBeGreaterThan(0);
    expect(
      c8MathsJson.data.concepts.every((c) => c.textbookTitle.includes('Class 8')),
    ).toBe(true);
  });

  it('generates personalized syllabus-aware study plans without duplicating pending tasks', async () => {
    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Kaviyarasan S.',
      ['student'],
    );

    const firstGen = await studyPlansGeneratePost(
      new NextRequest('http://localhost:3000/api/v1/study-plans/generate', {
        method: 'POST',
        headers: { Cookie: c10Cookie },
      }),
    );
    expect(firstGen.status).toBe(201);
    const firstJson = (await firstGen.json()) as {
      data: {
        addedTasks: Array<{ id: string; title: string; durationMinutes: number }>;
        allTasks: Array<{ id: string; title: string }>;
        focusSummary: string;
      };
    };
    expect(firstJson.data.addedTasks.length).toBe(3);
    expect(firstJson.data.focusSummary).toContain('Class 10');

    const listRes = await studyPlansGet(
      new NextRequest('http://localhost:3000/api/v1/study-plans', {
        method: 'GET',
        headers: { Cookie: c10Cookie },
      }),
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      data: { tasks: Array<{ id: string; title: string }> };
    };
    expect(listJson.data.tasks.length).toBe(firstJson.data.allTasks.length);

    // Repeating smart generation immediately avoids recreating the same pending tasks
    const secondGen = await studyPlansGeneratePost(
      new NextRequest('http://localhost:3000/api/v1/study-plans/generate', {
        method: 'POST',
        headers: { Cookie: c10Cookie },
      }),
    );
    expect(secondGen.status).toBe(201);
    const secondJson = (await secondGen.json()) as {
      data: { addedTasks: Array<{ title: string }>; allTasks: Array<{ id: string }> };
    };
    const firstTitles = new Set(firstJson.data.addedTasks.map((t) => t.title));
    expect(secondJson.data.addedTasks.some((t) => firstTitles.has(t.title))).toBe(false);
  });
});
