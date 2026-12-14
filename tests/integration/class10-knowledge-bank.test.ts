import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { signSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { resetRateLimitBuckets } from '@/lib/security/rate-limit';
import {
  buildTtsCacheHash,
  findMatchingKnowledgeConcept,
  getBundledClass10AllChunks,
  resolveSubjectMedium,
} from '@/modules/curriculum/knowledge-bank';
import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { GET as eligibleGet } from '@/app/api/v1/curriculum/eligible/route';
import { POST as aiTeacherPost } from '@/app/api/v1/ai/teacher/route';

const CLASS10_TAMIL_STUDENT_ID = '00000000-0000-4000-8000-000000000010';

describe('Class 10 Multi-Subject Knowledge Bank & Student Login', () => {
  beforeEach(() => {
    resetRateLimitBuckets();
  });

  it('signs in Class 10 Tamil Medium student and exposes all 5 subject chapter lists', async () => {
    const loginRes = await loginPost(
      new NextRequest('http://localhost:3000/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: 'tamil10.student@chuttimaster.local',
          password: 'ChuttiDemo@2026',
        }),
      }),
    );

    expect(loginRes.status).toBe(200);

    const token = await signSessionToken({
      userId: CLASS10_TAMIL_STUDENT_ID,
      email: 'tamil10.student@chuttimaster.local',
      fullName: 'Arjun T. (Class 10 Tamil Student)',
      roles: ['student'],
      provider: 'local_dev',
    });
    const cookie = `${SESSION_COOKIE_NAME}=${token}`;

    const eligibleRes = await eligibleGet(
      new NextRequest('http://localhost:3000/api/v1/curriculum/eligible', {
        headers: { Cookie: cookie },
      }),
    );
    expect(eligibleRes.status).toBe(200);
    const eligibleJson = (await eligibleRes.json()) as {
      data: {
        profile: { classLevel: string; medium: string };
        subjects: Array<{ name: string; chapters: Array<{ title: string }> }>;
      };
    };

    expect(eligibleJson.data.profile.classLevel).toBe('10');
    expect(eligibleJson.data.profile.medium).toBe('tamil');
    const names = eligibleJson.data.subjects.map((s) => s.name);
    expect(names).toEqual(
      expect.arrayContaining(['Mathematics', 'Science', 'Social Science', 'English', 'Tamil']),
    );
    expect(eligibleJson.data.subjects.find((s) => s.name === 'Mathematics')?.chapters.length).toBe(8);
    expect(eligibleJson.data.subjects.find((s) => s.name === 'English')?.chapters.length).toBe(7);
    expect(eligibleJson.data.subjects.find((s) => s.name === 'Tamil')?.chapters.length).toBe(7);
  });

  it('matches bilingual concepts across Mathematics, Science, Social Science, English & Tamil', async () => {
    const allChunks = getBundledClass10AllChunks();
    expect(allChunks.length).toBeGreaterThanOrEqual(85);
    expect(resolveSubjectMedium('English', 'tamil')).toBe('english');
    expect(resolveSubjectMedium('Science', 'tamil')).toBe('tamil');

    const [maths, science, social, english, tamil] = await Promise.all([
      findMatchingKnowledgeConcept({
        boardCode: 'TN_STATE',
        academicYear: '2026-27',
        classLevel: '10',
        medium: 'tamil',
        subject: 'Mathematics',
        question: 'தேல்ஸ் தேற்றம் விளக்குக',
      }),
      findMatchingKnowledgeConcept({
        boardCode: 'TN_STATE',
        academicYear: '2026-27',
        classLevel: '10',
        medium: 'tamil',
        subject: 'Science',
        question: 'Laws of Motion இயக்க விதிகள் நியூட்டன்',
      }),
      findMatchingKnowledgeConcept({
        boardCode: 'TN_STATE',
        academicYear: '2026-27',
        classLevel: '10',
        medium: 'tamil',
        subject: 'Social Science',
        question: 'Indian Constitution இந்திய அரசியலமைப்பு',
      }),
      findMatchingKnowledgeConcept({
        boardCode: 'TN_STATE',
        academicYear: '2026-27',
        classLevel: '10',
        medium: 'tamil',
        subject: 'English',
        question: 'His First Flight seagull summary',
      }),
      findMatchingKnowledgeConcept({
        boardCode: 'TN_STATE',
        academicYear: '2026-27',
        classLevel: '10',
        medium: 'tamil',
        subject: 'Tamil',
        question: 'அன்னை மொழியே தமிழ்ச்சொல் வளம்',
      }),
    ]);

    expect(maths?.concept.chapterNumber).toBe(4);
    expect(science?.concept.chapterNumber).toBe(1);
    expect(social?.concept.chapterNumber).toBe(18);
    expect(english?.concept.chapterNumber).toBe(1);
    expect(tamil?.concept.chapterNumber).toBe(1);

    const h1 = buildTtsCacheHash('ta-IN', false, 'வணக்கம்');
    const h2 = buildTtsCacheHash('ta-IN', true, 'வணக்கம்');
    expect(h1).not.toBe(h2);
  });

  it('serves grounded Class 10 Science & English responses on /api/v1/ai/teacher', async () => {
    const token = await signSessionToken({
      userId: CLASS10_TAMIL_STUDENT_ID,
      email: 'tamil10.student@chuttimaster.local',
      fullName: 'Arjun T. (Class 10 Tamil Student)',
      roles: ['student'],
      provider: 'local_dev',
    });
    const cookie = `${SESSION_COOKIE_NAME}=${token}`;

    const sciRes = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          question: 'இயக்க விதிகள் நியூட்டன் விதி விளக்குக',
          mode: 'simple',
          subject: 'Science',
        }),
      }),
    );

    expect(sciRes.status).toBe(200);
    const sciJson = (await sciRes.json()) as {
      data: { outOfGradeScope?: boolean; tamilPart?: string; citations: unknown[] };
    };
    expect(sciJson.data.outOfGradeScope).toBeUndefined();
    expect(sciJson.data.tamilPart).toBeTruthy();
    expect(sciJson.data.citations.length).toBeGreaterThanOrEqual(1);

    const engRes = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          question: 'Explain His First Flight lesson',
          mode: 'simple',
          subject: 'English',
        }),
      }),
    );

    expect(engRes.status).toBe(200);
    const engJson = (await engRes.json()) as {
      data: { outOfGradeScope?: boolean; replyText: string; citations: unknown[] };
    };
    expect(engJson.data.outOfGradeScope).toBeUndefined();
    expect(engJson.data.citations.length).toBeGreaterThanOrEqual(1);
  });
});
