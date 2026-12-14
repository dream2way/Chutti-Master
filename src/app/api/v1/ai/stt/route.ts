import { getServerEnv, isGeminiConfigured, isOpenAiConfigured } from '@/config/env';
import { transcribeWithGeminiAudio } from '@/lib/ai/gemini';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import {
  BadRequestError,
  ForbiddenError,
  jsonSuccess,
  ServiceUnavailableError,
  withApiHandler,
} from '@/lib/security/api-response';
import { AI_RATE_LIMIT, enforceRateLimit } from '@/lib/security/rate-limit';

const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:use_ai_teacher');
  if (!session.roles.includes('student')) {
    throw new ForbiddenError('Only logged-in students can use AI Teacher voice input.');
  }

  const openAiReady = isOpenAiConfigured();
  const geminiReady = isGeminiConfigured();

  return jsonSuccess(
    {
      serverSttAvailable: openAiReady || geminiReady,
      model: openAiReady
        ? 'gpt-4o-mini-transcribe'
        : geminiReady
          ? 'gemini-3.1-flash-lite'
          : 'browser_stt',
    },
    { status: 200, requestId },
  );
});

export const POST = withApiHandler(async (request, { requestId }) => {
  enforceRateLimit(request, AI_RATE_LIMIT);
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:use_ai_teacher');
  if (!session.roles.includes('student')) {
    throw new ForbiddenError('Only logged-in students can use AI Teacher voice input.');
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    throw new BadRequestError('Multipart form data with an audio file is required.');
  }

  const audio = formData.get('audio');
  if (!(audio instanceof Blob) || audio.size === 0) {
    throw new BadRequestError('Recorded audio clip is empty or missing.');
  }
  if (audio.size > MAX_AUDIO_BYTES) {
    throw new BadRequestError('Audio clip exceeds the 5 MB limit.');
  }

  const rawLang = String(formData.get('language') ?? 'auto').trim().toLowerCase();

  // 1. Primary STT when OpenAI key is configured: gpt-4o-mini-transcribe
  let openAiErrorStatus: number | null = null;
  if (isOpenAiConfigured()) {
    const env = getServerEnv();
    const upstreamForm = new FormData();
    const fileName = audio instanceof File && audio.name ? audio.name : 'question.webm';
    upstreamForm.append('file', audio, fileName);
    upstreamForm.append('model', 'gpt-4o-mini-transcribe');
    upstreamForm.append(
      'prompt',
      'School student asking a Tamil Nadu State Board academic question in Tamil, English, or mixed Tamil-English.',
    );
    if (rawLang === 'ta' || rawLang === 'ta-in') {
      upstreamForm.append('language', 'ta');
    } else if (rawLang === 'en' || rawLang === 'en-in') {
      upstreamForm.append('language', 'en');
    }

    try {
      const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.openAiApiKey}`,
        },
        body: upstreamForm,
      });

      if (response.ok) {
        const json = (await response.json()) as { text?: string };
        return jsonSuccess(
          {
            mode: 'gpt-4o-mini-transcribe',
            transcript: json.text?.trim() ?? '',
          },
          { status: 200, requestId },
        );
      }
      openAiErrorStatus = response.status;
    } catch {
      openAiErrorStatus = 503;
    }
  }

  // 2. Fallback server STT when Gemini key is configured: Gemini Flash multimodal audio
  let geminiAttempted = false;
  if (isGeminiConfigured()) {
    geminiAttempted = true;
    const audioBuffer = Buffer.from(await audio.arrayBuffer());
    const normalizedMime = (audio.type || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const transcript = await transcribeWithGeminiAudio({
      audioBuffer,
      mimeType: normalizedMime,
      language: rawLang,
    });
    if (transcript !== null) {
      return jsonSuccess(
        {
          mode: 'gemini-3.8-flash',
          transcript,
        },
        { status: 200, requestId },
      );
    }
  }

  if (openAiErrorStatus !== null) {
    throw new ServiceUnavailableError(`Speech transcription provider error (${openAiErrorStatus}).`);
  }
  if (geminiAttempted) {
    throw new ServiceUnavailableError('Speech transcription service is busy. Please try again.');
  }

  return jsonSuccess(
    {
      mode: 'browser_stt',
      transcript: '',
    },
    { status: 200, requestId },
  );
});
