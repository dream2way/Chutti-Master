import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerEnv, isGeminiConfigured, isOpenAiConfigured } from '@/config/env';
import { generateGeminiTtsAudio } from '@/lib/ai/gemini';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import {
  ForbiddenError,
  jsonSuccess,
  parseJsonBody,
  withApiHandler,
} from '@/lib/security/api-response';
import { AI_RATE_LIMIT, enforceRateLimit } from '@/lib/security/rate-limit';

const ttsRequestSchema = z.object({
  text: z.string().trim().min(1).max(1800),
  language: z.enum(['ta-IN', 'en-IN']).default('ta-IN'),
  slow: z.boolean().optional().default(false),
});

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:use_ai_teacher');
  if (!session.roles.includes('student')) {
    throw new ForbiddenError('Only logged-in students can use AI Teacher audio.');
  }

  const env = getServerEnv();
  const geminiReady = isGeminiConfigured();
  const googleReady = Boolean(env.googleTtsApiKey);
  const openAiReady = isOpenAiConfigured();

  return jsonSuccess(
    {
      serverTtsAvailable: geminiReady || googleReady || openAiReady,
      provider: geminiReady
        ? 'gemini-flash-tts'
        : googleReady
          ? 'google-wavenet'
          : openAiReady
            ? 'gpt-4o-mini-tts'
            : 'browser_tts',
    },
    { status: 200, requestId },
  );
});

export const POST = withApiHandler(async (request, { requestId }) => {
  enforceRateLimit(request, AI_RATE_LIMIT);
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:use_ai_teacher');
  if (!session.roles.includes('student')) {
    throw new ForbiddenError('Only logged-in students can use AI Teacher audio.');
  }

  const body = await parseJsonBody(request, ttsRequestSchema);
  const env = getServerEnv();

  // 1. Primary fluent neural TTS: Gemini 3.8 Flash TTS (works natively for Tamil & English)
  if (isGeminiConfigured()) {
    try {
      const geminiAudio = await generateGeminiTtsAudio({
        text: body.text,
        language: body.language,
        slow: body.slow,
      });
      if (geminiAudio) {
        return new NextResponse(new Uint8Array(geminiAudio.audioBuffer), {
          status: 200,
          headers: {
            'Content-Type': geminiAudio.mimeType,
            'Cache-Control': 'no-store',
            'X-Request-Id': requestId,
            'X-TTS-Provider': geminiAudio.modelUsed,
          },
        });
      }
    } catch {
      // Fall through to secondary TTS providers cleanly
    }
  }

  // 2. Secondary: Google Cloud WaveNet neural voices when GOOGLE_TTS_API_KEY is configured
  if (env.googleTtsApiKey) {
    const voiceName = body.language === 'ta-IN' ? 'ta-IN-Wavenet-C' : 'en-IN-Wavenet-D';
    const googleRes = await fetch(
      `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(env.googleTtsApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: { text: body.text },
          voice: {
            languageCode: body.language,
            name: voiceName,
          },
          audioConfig: {
            audioEncoding: 'MP3',
            speakingRate: body.slow ? 0.85 : 0.98,
          },
        }),
      },
    );

    if (googleRes.ok) {
      const json = (await googleRes.json()) as { audioContent?: string };
      if (json.audioContent) {
        const audioBuffer = Buffer.from(json.audioContent, 'base64');
        return new NextResponse(audioBuffer, {
          status: 200,
          headers: {
            'Content-Type': 'audio/mpeg',
            'Cache-Control': 'no-store',
            'X-Request-Id': requestId,
          },
        });
      }
    }
  }

  // 3. Fallback: OpenAI warm neural TTS when OPENAI_API_KEY is configured
  if (isOpenAiConfigured()) {
    const instructions =
      body.language === 'ta-IN'
        ? 'Speak fluently and warmly as a caring Tamil school teacher. Pronounce Tamil script clearly with natural cadence.'
        : 'Speak fluently and warmly as an encouraging Indian school teacher with clear, natural pacing.';

    const upstream = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.openAiApiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini-tts',
        voice: 'nova',
        input: body.text,
        instructions,
        response_format: 'mp3',
        speed: body.slow ? 0.85 : 0.98,
      }),
    });

    if (upstream.ok) {
      const audioBuffer = await upstream.arrayBuffer();
      return new NextResponse(audioBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'no-store',
          'X-Request-Id': requestId,
        },
      });
    }
  }

  return jsonSuccess(
    {
      mode: 'browser_tts',
      language: body.language,
      text: body.text,
    },
    { status: 200, requestId },
  );
});
