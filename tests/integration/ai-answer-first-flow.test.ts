import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth/session';
import { buildTutorSystemPrompt } from '@/lib/ai/prompt-builder';
import { resetRateLimitBuckets } from '@/lib/security/rate-limit';
import {
  isFollowUpExplanationRequest,
  resetLocalConversationHistory,
} from '@/modules/ai-teacher/service';
import {
  findMatchingKnowledgeConcept,
} from '@/modules/curriculum/knowledge-bank';
import {
  resetLocalCurriculumState,
  retrievePermittedChunks,
} from '@/modules/curriculum/repository';
import { resetLocalProfileState } from '@/modules/users/profile-service';
import { POST as aiTeacherPost } from '@/app/api/v1/ai/teacher/route';
import type { UserRole } from '@/types/domain';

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

describe('AI Teacher Answer-First + On-Demand Explanation Flow', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetRateLimitBuckets();
    resetLocalProfileState();
    resetLocalCurriculumState();
    resetLocalConversationHistory();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('detects short confirmation/explanation follow-ups vs new questions accurately', () => {
    expect(isFollowUpExplanationRequest('yes')).toBe(true);
    expect(isFollowUpExplanationRequest('Need explain')).toBe(true);
    expect(isFollowUpExplanationRequest('Yes, please explain step by step')).toBe(true);
    expect(isFollowUpExplanationRequest('விளக்கம் வேண்டும்')).toBe(true);
    expect(isFollowUpExplanationRequest('ஆம்')).toBe(true);
    expect(isFollowUpExplanationRequest('Explain Thales theorem in Class 10 Maths')).toBe(false);
    expect(isFollowUpExplanationRequest('What is Newton second law?')).toBe(false);
  });

  it('configures system prompt with answer-first rule initially and full explanation on follow-up', () => {
    const answerFirstPrompt = buildTutorSystemPrompt({
      subject: 'Science',
      mode: 'simple',
      classLevel: '10',
      medium: 'tamil',
      preferredLanguage: 'Tamil + English',
      slowLearningMode: false,
      chunks: [],
      responseStyle: 'answer_first',
    });
    expect(answerFirstPrompt).toContain('ANSWER-ONLY FIRST RULE');
    expect(answerFirstPrompt).toContain('Need an explanation for this answer?');

    const explainPrompt = buildTutorSystemPrompt({
      subject: 'Science',
      mode: 'simple',
      classLevel: '10',
      medium: 'tamil',
      preferredLanguage: 'Tamil + English',
      slowLearningMode: false,
      chunks: [],
      responseStyle: 'full_explanation',
      previousAnswer: 'Answer: Inertia is resistance to change in state.',
    });
    expect(explainPrompt).not.toContain('ANSWER-ONLY FIRST RULE');
    expect(explainPrompt).toContain('Step-by-Step Worked Example');
    expect(explainPrompt).toContain('Inertia is resistance to change in state');
  });

  it('returns concise answer first + asks if explanation is needed, then gives full explanation on follow-up', async () => {
    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Arjun T.',
      ['student'],
    );

    // Follow-up without any prior question asks student to ask a question first
    const bareYesRes = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({ question: 'yes', mode: 'simple', subject: 'Science' }),
      }),
    );
    expect(bareYesRes.status).toBe(200);
    const bareYesJson = (await bareYesRes.json()) as {
      data: { replyText: string; awaitingExplanationPrompt?: boolean };
    };
    expect(bareYesJson.data.awaitingExplanationPrompt).toBe(false);
    expect(bareYesJson.data.replyText).toContain('Please ask your question first');

    // Step 1: Student asks a question -> concise direct answer + explanation prompt only
    const answerRes = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({
          question: 'What is Inertia? Laws of Motion',
          mode: 'simple',
          subject: 'Science',
        }),
      }),
    );
    expect(answerRes.status).toBe(200);
    const answerJson = (await answerRes.json()) as {
      data: {
        replyText: string;
        tamilPart?: string;
        awaitingExplanationPrompt?: boolean;
        citations: unknown[];
      };
    };
    expect(answerJson.data.awaitingExplanationPrompt).toBe(true);
    expect(answerJson.data.replyText).toContain('Need an explanation');
    expect(answerJson.data.tamilPart).toContain('முழு விளக்கம் தேவையா?');
    expect(answerJson.data.replyText).not.toContain('Quick Check:');
    expect(answerJson.data.citations.length).toBeGreaterThan(0);

    // Step 2: Student replies "yes" -> receives the full step-by-step explanation
    const explainRes = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({
          question: 'yes',
          mode: 'simple',
          subject: 'Science',
        }),
      }),
    );
    expect(explainRes.status).toBe(200);
    const explainJson = (await explainRes.json()) as {
      data: {
        replyText: string;
        tamilPart?: string;
        awaitingExplanationPrompt?: boolean;
        citations: unknown[];
      };
    };
    expect(explainJson.data.awaitingExplanationPrompt).toBe(false);
    expect(explainJson.data.replyText.length).toBeGreaterThan(answerJson.data.replyText.length);
    expect(explainJson.data.replyText).toContain('Quick Check:');
    expect(explainJson.data.tamilPart).toContain('பயிற்சிக் கேள்வி:');
    expect(explainJson.data.citations.length).toBeGreaterThan(0);
  });

  it('matches Class 10 Science Optics (Presbyopia / விழி ஏற்பமைவுத் திறன்) even with minor Tamil spelling variations', async () => {
    const query = 'விழி ஏற்பமைவுத் திறன் குற்றபாட்டைச் சரி செய்ய உதவுவது';

    const matched = await findMatchingKnowledgeConcept({
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '10',
      medium: 'tamil',
      subject: 'Science',
      question: query,
    });
    expect(matched).not.toBeNull();
    expect(matched!.concept.conceptSlug).toBe('science-u2');
    expect(matched!.concept.chapterTitleTa).toBe('ஒளியியல்');

    const retrieved = await retrievePermittedChunks({
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '10',
      medium: 'tamil',
      subject: 'Science',
      question: query,
    });
    expect(retrieved.chunks.length).toBeGreaterThan(0);
    expect(retrieved.chunks[0].chapterTitle).toContain('ஒளியியல்');

    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Arjun T.',
      ['student'],
    );
    const res = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({ question: query, mode: 'simple', subject: 'Science' }),
      }),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      data: {
        replyText: string;
        tamilPart?: string;
        citations: Array<{ chapterTitle: string }>;
      };
    };
    expect(json.data.citations[0]?.chapterTitle).toContain('ஒளியியல்');
    expect(json.data.replyText).toMatch(/Bifocal/i);
    expect(json.data.tamilPart).toContain('இரு குவிய');
    expect(json.data.replyText).not.toContain('no matching chapter snippet');
  });

  it('highlights 1-mark/2-mark answers with ==...==, strips markers from speech, and deduplicates citations', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: '[தமிழ்]\nவெப்பம் மற்றும் வெப்பநிலை என்பது இயற்பியல் அளவுகள் ஸ்கேலார் (Scalar) ஆகும்.\n\nஇதற்கு முழு விளக்கம் தேவையா? (ஆம் / விளக்கம் என்று பதிலளிக்கவும்)\n\n[English]\nHeat and temperature are ==scalar== physical quantities.\n\nNeed an explanation for this answer? (Reply "yes" or "explain")',
                  },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 24 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Arjun T.',
      ['student'],
    );
    const res = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({
          question: 'வெப்பம் மற்றும் வெப்பநிலை என்பது இயற்பியல் அளவுகள் __ ஆகும்.',
          mode: 'simple',
          subject: 'Science',
        }),
      }),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      data: {
        replyText: string;
        tamilPart?: string;
        spokenSummary: string;
        highlightedAnswers?: string[];
        citations: Array<{ pageNumber?: number }>;
      };
    };

    expect(json.data.tamilPart).toContain('==ஸ்கேலார் (Scalar)==');
    expect(json.data.replyText).toContain('==scalar==');
    expect(json.data.highlightedAnswers).toEqual(
      expect.arrayContaining(['ஸ்கேலார் (Scalar)', 'scalar']),
    );
    expect(json.data.spokenSummary).not.toContain('==');
    // Deduplicates identical (sourceDocumentId, pageNumber) citations
    const page41Citations = json.data.citations.filter((c) => c.pageNumber === 41);
    expect(page41Citations.length).toBeLessThanOrEqual(1);
  });

  it('responds in English without Tamil section when a Tamil-medium student selects English subject', async () => {
    process.env.GEMINI_API_KEY = 'fake-gemini-key';
    let capturedPrompt = '';
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('generativelanguage.googleapis.com')) {
        capturedPrompt = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: 'The correct poetic device is ==Alliteration== (in "let me but live my life").\n\nNeed an explanation for this answer? (Reply "yes" or "explain")',
                    },
                  ],
                },
              },
            ],
            usageMetadata: { promptTokenCount: 14, candidatesTokenCount: 22 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('unexpected fetch', { status: 500 });
    }) as typeof fetch;

    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Arjun T.',
      ['student'],
    );
    const res = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({
          question: 'What is the correct poetic device in the poem Life?',
          mode: 'simple',
          subject: 'English',
        }),
      }),
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      data: {
        subject: string;
        replyText: string;
        tamilPart?: string;
        highlightedAnswers?: string[];
      };
    };

    expect(json.data.subject).toBe('English');
    expect(json.data.tamilPart).toBeUndefined();
    expect(json.data.replyText).toContain('==Alliteration==');
    expect(json.data.highlightedAnswers).toContain('Alliteration');
    expect(capturedPrompt).toContain('Preferred explanation language: English');
    expect(capturedPrompt).toContain('ENGLISH SUBJECT RULE');

    // Explicit Tamil request while subject is English still preserves Tamil output
    const taRes = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({
          question: 'Explain the poem Life in Tamil',
          mode: 'simple',
          subject: 'English',
        }),
      }),
    );
    expect(taRes.status).toBe(200);
    expect(capturedPrompt).toContain('Preferred explanation language: Tamil + English');
  });

  it('shows the complete poem first and then explains it when student asks to teach a poem', async () => {
    process.env.GEMINI_API_KEY = 'fake-gemini-key';
    let capturedPrompt = '';
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('generativelanguage.googleapis.com')) {
        capturedPrompt = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: "Life — Henry Van Dyke\nLet me but live my life from year to year,\nWith forward face and unreluctant soul;\n\nPoem Explanation:\nThe poet wants to live every year bravely with optimism.",
                    },
                  ],
                },
              },
            ],
            usageMetadata: { promptTokenCount: 25, candidatesTokenCount: 40 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('unexpected fetch', { status: 500 });
    }) as typeof fetch;

    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Arjun T.',
      ['student'],
    );
    const res = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({
          question: 'Teach me the life poem.',
          mode: 'simple',
          subject: 'English',
        }),
      }),
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      data: {
        replyText: string;
        awaitingExplanationPrompt?: boolean;
      };
    };

    expect(capturedPrompt).toContain('POEM LESSON FORMAT (MANDATORY)');
    expect(capturedPrompt).toContain('Full Poem First');
    expect(capturedPrompt).not.toContain('ANSWER-ONLY FIRST RULE');
    expect(json.data.awaitingExplanationPrompt).toBe(false);
    expect(json.data.replyText).toContain('Let me but live my life from year to year');
    expect(json.data.replyText).toContain('Poem Explanation:');
  });

  it('auto-detects the subject when subject is omitted or set to auto without requiring subject selection', async () => {
    const c10Cookie = await cookieFor(
      CLASS_10_STUDENT_ID,
      'tamil10.student@chuttimaster.local',
      'Arjun T.',
      ['student'],
    );

    // 1. Omitted subject -> infers Science & retrieves Optics concept + citations
    const scienceRes = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({
          question: 'விழி ஏற்பமைவுத் திறன் குற்றபாட்டைச் சரி செய்ய உதவுவது',
          mode: 'simple',
        }),
      }),
    );
    expect(scienceRes.status).toBe(200);
    const scienceJson = (await scienceRes.json()) as {
      data: { subject: string; replyText: string; citations: Array<{ chapterTitle: string }> };
    };
    expect(scienceJson.data.subject).toBe('Science');
    expect(scienceJson.data.citations[0]?.chapterTitle).toContain('ஒளியியல்');

    // 2. subject: 'auto' for an English poem question -> infers English and responds in English only
    const englishRes = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c10Cookie },
        body: JSON.stringify({
          question: 'What is the rhyme scheme of the poem Life?',
          mode: 'simple',
          subject: 'auto',
        }),
      }),
    );
    expect(englishRes.status).toBe(200);
    const englishJson = (await englishRes.json()) as {
      data: { subject: string; tamilPart?: string; replyText: string };
    };
    expect(englishJson.data.subject).toBe('English');
    expect(englishJson.data.tamilPart).toBeUndefined();

    // 3. Cross-subject retrieval even without explicit subject keyword in question
    const matchedAuto = await findMatchingKnowledgeConcept({
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '10',
      medium: 'tamil',
      subject: 'auto',
      question: 'Bifocal lens old age vision defect',
    });
    expect(matchedAuto).not.toBeNull();
    expect(matchedAuto!.concept.subjectName).toBe('Science');
  });
});
