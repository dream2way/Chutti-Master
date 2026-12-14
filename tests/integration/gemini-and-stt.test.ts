import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { signSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { generateGeminiTtsAudio, generateGeminiTutorResponse } from '@/lib/ai/gemini';
import { resetRateLimitBuckets } from '@/lib/security/rate-limit';
import { GET as sttGet, POST as sttPost } from '@/app/api/v1/ai/stt/route';
import type { UserRole } from '@/types/domain';

const STUDENT_ID = '00000000-0000-4000-8000-000000000001';
const PARENT_ID = '00000000-0000-4000-8000-000000000002';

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

describe('Paid Gemini Flash & gpt-4o-mini-transcribe STT integration', () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalOpenAiKey = process.env.OPENAI_API_KEY;
  const originalFetch = global.fetch;

  beforeEach(() => {
    resetRateLimitBuckets();
  });

  afterEach(() => {
    if (originalGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalGeminiKey;

    if (originalOpenAiKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalOpenAiKey;

    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('calls Gemini Flash generateContent with grade-locked systemInstruction and preserves inline equations in Tamil + English sections', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: 'வகுப்பு 8 கணிதம்: மொத்தப் பரப்பளவு:\n(a + b)² = a² + 2ab + b²\nநடைமுறை உதாரணம்: மொத்தம் 49.\nStep 1: Expand (a + b)(a + b) step by step.',
                  },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await generateGeminiTutorResponse({
      question: 'Explain (a+b)^2',
      subject: 'Mathematics',
      mode: 'simple',
      classLevel: '8',
      medium: 'english',
      preferredLanguage: 'Tamil + English',
      slowLearningMode: false,
      chunks: [],
    });

    expect(result).not.toBeNull();
    expect(result?.modelName).toBe('gemini-3.8-flash');
    expect(result?.tamilPart).toContain('வகுப்பு 8 கணிதம்');
    expect(result?.tamilPart).toContain('(a + b)² = a² + 2ab + b²');
    expect(result?.replyText).toContain('Step 1: Expand');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl] = fetchMock.mock.calls[0] as [string];
    expect(calledUrl).toContain('gemini-3.8-flash:generateContent');
  });

  it('enforces student auth on /api/v1/ai/stt and calls gpt-4o-mini-transcribe when OPENAI_API_KEY is configured', async () => {
    const unauth = await sttGet(new NextRequest('http://localhost:3000/api/v1/ai/stt'));
    expect(unauth.status).toBe(401);

    const parentCookie = await authCookie(PARENT_ID, 'parent@chuttimaster.local', 'Kavitha', ['parent']);
    const parentBlocked = await sttGet(
      new NextRequest('http://localhost:3000/api/v1/ai/stt', { headers: { Cookie: parentCookie } }),
    );
    expect(parentBlocked.status).toBe(403);

    const studentCookie = await authCookie(STUDENT_ID, 'student@chuttimaster.local', 'Ananya', ['student']);

    // Without OPENAI_API_KEY -> browser_stt fallback
    delete process.env.OPENAI_API_KEY;
    const formA = new FormData();
    formA.append('audio', new Blob(['fake-audio'], { type: 'audio/webm' }), 'q.webm');
    const fallbackRes = await sttPost(
      new NextRequest('http://localhost:3000/api/v1/ai/stt', {
        method: 'POST',
        headers: { Cookie: studentCookie },
        body: formA,
      }),
    );
    expect(fallbackRes.status).toBe(200);
    const fallbackJson = (await fallbackRes.json()) as { data: { mode: string } };
    expect(fallbackJson.data.mode).toBe('browser_stt');

    // With OPENAI_API_KEY -> calls gpt-4o-mini-transcribe
    process.env.OPENAI_API_KEY = 'test-openai-key';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ text: 'Class 8 algebra formula சொல்லுங்க' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const formB = new FormData();
    formB.append('audio', new Blob(['fake-audio-bytes'], { type: 'audio/webm' }), 'q.webm');
    formB.append('language', 'ta-IN');
    const liveRes = await sttPost(
      new NextRequest('http://localhost:3000/api/v1/ai/stt', {
        method: 'POST',
        headers: { Cookie: studentCookie },
        body: formB,
      }),
    );
    expect(liveRes.status).toBe(200);
    const liveJson = (await liveRes.json()) as { data: { mode: string; transcript: string } };
    expect(liveJson.data.mode).toBe('gpt-4o-mini-transcribe');
    expect(liveJson.data.transcript).toBe('Class 8 algebra formula சொல்லுங்க');
  });

  it('fails over across Gemini TTS models on 429 and caches Tamil WAV output', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const fakePcm = Buffer.from([1, 2, 3, 4]).toString('base64');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: fakePcm } }],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    const first = await generateGeminiTtsAudio({
      text: 'வணக்கம்! இன்று நாம் நாற்கரத்தைப் படிப்போம்.',
      language: 'ta-IN',
      slow: false,
    });

    expect(first).not.toBeNull();
    expect(first?.mimeType).toBe('audio/wav');
    expect(first?.modelUsed).toBe('gemini-3.8-flash-tts');
    expect(first?.audioBuffer.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [, secondCallInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(String(secondCallInit.body)).toContain('வணக்கம்! இன்று நாம் நாற்கரத்தைப் படிப்போம்.');
    expect(String(secondCallInit.body)).toContain('Sulafat');
    expect(String(secondCallInit.body)).toContain('caring Tamil school teacher');

    // Second identical call returns immediately from cache without hitting Gemini again
    const cached = await generateGeminiTtsAudio({
      text: 'வணக்கம்! இன்று நாம் நாற்கரத்தைப் படிப்போம்.',
      language: 'ta-IN',
      slow: false,
    });
    expect(cached?.modelUsed).toBe('gemini-3.8-flash-tts');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('normalizes webm;codecs=opus MIME for fast Gemini STT and surfaces 503 instead of empty browser_stt on outage', async () => {
    delete process.env.OPENAI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    const studentCookie = await authCookie(STUDENT_ID, 'student@chuttimaster.local', 'Ananya', ['student']);
    const getRes = await sttGet(
      new NextRequest('http://localhost:3000/api/v1/ai/stt', { headers: { Cookie: studentCookie } }),
    );
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as { data: { serverSttAvailable: boolean; model: string } };
    expect(getJson.data.serverSttAvailable).toBe(true);
    expect(getJson.data.model).toBe('gemini-3.1-flash-lite');

    let capturedUrl = '';
    let capturedBody = '';
    global.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      capturedUrl = url;
      capturedBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'What is the rhyme scheme of Life poem?' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const form = new FormData();
    form.append('audio', new Blob(['opus-bytes'], { type: 'audio/webm;codecs=opus' }), 'q.webm');
    form.append('language', 'en-IN');

    const okRes = await sttPost(
      new NextRequest('http://localhost:3000/api/v1/ai/stt', {
        method: 'POST',
        headers: { Cookie: studentCookie },
        body: form,
      }),
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { data: { transcript: string } };
    expect(okJson.data.transcript).toBe('What is the rhyme scheme of Life poem?');
    expect(capturedUrl).toContain('gemini-3.1-flash-lite');
    expect(capturedBody).toContain('"mimeType":"audio/webm"');
    expect(capturedBody).not.toContain('codecs=opus');

    // When all Gemini models fail with 503, return 503 instead of empty browser_stt
    global.fetch = vi.fn().mockImplementation(async () => new Response('busy', { status: 503 })) as unknown as typeof fetch;
    const formFail = new FormData();
    formFail.append('audio', new Blob(['opus-bytes'], { type: 'audio/webm' }), 'q.webm');
    const errRes = await sttPost(
      new NextRequest('http://localhost:3000/api/v1/ai/stt', {
        method: 'POST',
        headers: { Cookie: studentCookie },
        body: formFail,
      }),
    );
    expect(errRes.status).toBe(503);
  });
});
