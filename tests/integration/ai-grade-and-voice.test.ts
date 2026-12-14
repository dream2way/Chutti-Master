import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { signSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { resetRateLimitBuckets } from '@/lib/security/rate-limit';
import { resetLocalConversationHistory } from '@/modules/ai-teacher/service';
import { resetLocalCurriculumState } from '@/modules/curriculum/repository';
import { resetLocalProfileState } from '@/modules/users/profile-service';
import { POST as aiTeacherPost } from '@/app/api/v1/ai/teacher/route';
import { POST as aiVoicePost } from '@/app/api/v1/ai/voice/route';
import { POST as aiTtsPost } from '@/app/api/v1/ai/tts/route';
import type { UserRole } from '@/types/domain';

const CLASS_8_STUDENT_ID = '00000000-0000-4000-8000-000000000001';
const CLASS_4_STUDENT_ID = '00000000-0000-4000-8000-000000000012';
const TEACHER_ID = '00000000-0000-4000-8000-000000000003';

async function authCookie(userId: string, email: string, fullName: string, roles: UserRole[]) {
  const token = await signSessionToken({
    userId,
    email,
    fullName,
    roles,
    provider: 'local_dev',
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

describe('Student login gate, grade-only AI Teacher, and Voice Q&A', () => {
  beforeEach(() => {
    resetRateLimitBuckets();
    resetLocalProfileState();
    resetLocalCurriculumState();
    resetLocalConversationHistory();
  });

  it('blocks unauthenticated and non-student requests to AI Teacher and Voice endpoints', async () => {
    const unauthText = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Explain fractions', mode: 'simple', subject: 'Mathematics' }),
      }),
    );
    expect(unauthText.status).toBe(401);

    const unauthVoice = await aiVoicePost(
      new NextRequest('http://localhost:3000/api/v1/ai/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: 'Mathematics',
          transcript: 'Explain fractions',
          durationSeconds: 5,
          mode: 'simple',
        }),
      }),
    );
    expect(unauthVoice.status).toBe(401);

    const teacherCookie = await authCookie(TEACHER_ID, 'teacher@chuttimaster.local', 'Meenakshi', [
      'teacher',
    ]);
    const teacherVoice = await aiVoicePost(
      new NextRequest('http://localhost:3000/api/v1/ai/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
        body: JSON.stringify({
          subject: 'Mathematics',
          transcript: 'Explain fractions',
          durationSeconds: 5,
          mode: 'simple',
        }),
      }),
    );
    expect(teacherVoice.status).toBe(403);
  });

  it('restricts Class 4 student strictly to Class 4 studies in both text and voice AI', async () => {
    const class4Cookie = await authCookie(
      CLASS_4_STUDENT_ID,
      'kavin.student@chuttimaster.local',
      'Kavin K.',
      ['student'],
    );

    // Subject outside Class 4 (Physics is Class 11/12) -> blocked
    const offSubject = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: class4Cookie },
        body: JSON.stringify({
          question: 'Explain laws of thermodynamics',
          mode: 'simple',
          subject: 'Physics',
        }),
      }),
    );
    expect(offSubject.status).toBe(200);
    const offSubjectJson = (await offSubject.json()) as {
      data: { outOfGradeScope?: boolean; citations: unknown[]; replyText: string };
    };
    expect(offSubjectJson.data.outOfGradeScope).toBe(true);
    expect(offSubjectJson.data.citations).toEqual([]);
    expect(offSubjectJson.data.replyText).toContain('Class 4');

    // Asking about Class 10 via voice -> blocked with spokenSummary
    const offGradeVoice = await aiVoicePost(
      new NextRequest('http://localhost:3000/api/v1/ai/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: class4Cookie },
        body: JSON.stringify({
          subject: 'Mathematics',
          transcript: 'Teach me Class 10 trigonometry identities',
          durationSeconds: 6,
          mode: 'slow',
        }),
      }),
    );
    expect(offGradeVoice.status).toBe(200);
    const offGradeVoiceJson = (await offGradeVoice.json()) as {
      data: { outOfGradeScope?: boolean; spokenSummary: string; replyText: string };
    };
    expect(offGradeVoiceJson.data.outOfGradeScope).toBe(true);
    expect(offGradeVoiceJson.data.spokenSummary).toContain('Class 4');

    // Asking non-study general knowledge -> blocked
    const nonStudy = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: class4Cookie },
        body: JSON.stringify({
          question: 'Tell me latest IPL cricket match score and movie review',
          mode: 'simple',
          subject: 'English',
        }),
      }),
    );
    const nonStudyJson = (await nonStudy.json()) as {
      data: { outOfGradeScope?: boolean; citations: unknown[] };
    };
    expect(nonStudyJson.data.outOfGradeScope).toBe(true);
    expect(nonStudyJson.data.citations).toEqual([]);
  });

  it('answers Class 8 student in-grade Mathematics voice question with spokenSummary', async () => {
    const class8Cookie = await authCookie(
      CLASS_8_STUDENT_ID,
      'student@chuttimaster.local',
      'Ananya K.',
      ['student'],
    );

    const res = await aiVoicePost(
      new NextRequest('http://localhost:3000/api/v1/ai/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: class8Cookie },
        body: JSON.stringify({
          subject: 'Mathematics',
          transcript: 'Explain (a + b)^2 identity',
          durationSeconds: 7,
          mode: 'simple',
        }),
      }),
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      data: {
        gradeLevel: string;
        outOfGradeScope?: boolean;
        spokenSummary: string;
        citations: unknown[];
      };
    };
    expect(json.data.gradeLevel).toBe('8');
    expect(json.data.outOfGradeScope).toBeUndefined();
    expect(json.data.spokenSummary.length).toBeGreaterThan(10);
    expect(json.data.citations.length).toBe(1);
  });

  it('enforces student auth on /api/v1/ai/tts and returns browser_tts fallback when OpenAI is unconfigured', async () => {
    const unauthTts = await aiTtsPost(
      new NextRequest('http://localhost:3000/api/v1/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'வணக்கம்', language: 'ta-IN' }),
      }),
    );
    expect(unauthTts.status).toBe(401);

    const class8Cookie = await authCookie(
      CLASS_8_STUDENT_ID,
      'student@chuttimaster.local',
      'Ananya K.',
      ['student'],
    );
    const okTts = await aiTtsPost(
      new NextRequest('http://localhost:3000/api/v1/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: class8Cookie },
        body: JSON.stringify({ text: 'வகுப்பு 8 கணிதம்', language: 'ta-IN', slow: true }),
      }),
    );
    expect(okTts.status).toBe(200);
    const ttsJson = (await okTts.json()) as {
      data: { mode: string; language: string; text: string };
    };
    expect(ttsJson.data.mode).toBe('browser_tts');
    expect(ttsJson.data.language).toBe('ta-IN');
  });
});
