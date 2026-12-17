import { getServerEnv, isGeminiConfigured } from '@/config/env';
import type { ClassLevel, Medium, TutorMode } from '@/types/domain';
import type { CurriculumChunkRecord } from '@/modules/curriculum/repository';
import {
  buildTtsCacheHash,
  getPersistentTtsAudio,
  savePersistentTtsAudio,
} from '@/modules/curriculum/knowledge-bank';
import { buildTutorSystemPrompt, type TutorResponseStyle } from './prompt-builder';

export interface GeminiTutorCompletion {
  replyText: string;
  tamilPart?: string;
  modelName: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostInr: number;
}

const textRateLimitedUntil = new Map<string, number>();

function cleanDisplayFormatting(text: string): string {
  // Convert short **key answer** spans to ==key answer== when no ==...== markers are present
  const normalizedHighlights = text.includes('==')
    ? text
    : text.replace(/\*\*([^*\n]{1,90})\*\*/g, '==$1==');

  return normalizedHighlights
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^---+\s*$/gm, '')
    .replace(/^\*\s+/gm, '• ')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\\angle\s*/g, '∠')
    .replace(/\\times\b/g, '×')
    .replace(/\\div\b/g, '÷')
    .replace(/\^\\circ|\^\{\\circ\}|\\circ/g, '°')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isEnglishProseLine(line: string): boolean {
  if (/[\u0B80-\u0BFF]/.test(line)) return false;
  // Pure formulas / numbers like "(a + b)² = a² + 2ab + b²" or "5² = 25" belong to the active section
  const englishWords = line.match(/[A-Za-z]{2,}/g) ?? [];
  return englishWords.length >= 3;
}

export function splitTamilAndEnglish(rawText: string): { replyText: string; tamilPart?: string } {
  const cleaned = cleanDisplayFormatting(rawText);

  // 1. Prefer explicit [தமிழ்] / [English] section markers when present
  const markerMatch = cleaned.match(
    /(?:^|\n)\[?\s*(?:தமிழ்(?:\s*விளக்கம்)?|Tamil(?:\s*Explanation)?)\s*\]?\s*:?\s*\n([\s\S]*?)\n+\[?\s*(?:English(?:\s*Explanation|\s*Summary)?)\s*\]?\s*:?\s*\n([\s\S]*)$/i,
  );
  if (markerMatch) {
    const tamilSection = markerMatch[1].trim();
    const englishSection = markerMatch[2].trim();
    return {
      tamilPart: tamilSection || undefined,
      replyText: englishSection || tamilSection,
    };
  }

  const lines = cleaned
    .replace(/^\[?\s*(?:தமிழ்(?:\s*விளக்கம்)?|Tamil(?:\s*Explanation)?)\s*\]?\s*:?\s*$/gim, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const hasAnyTamil = lines.some((l) => /[\u0B80-\u0BFF]/.test(l));
  if (!hasAnyTamil) {
    return { replyText: lines.join('\n') };
  }

  // 2. Keep inline formulas/numbers inside the Tamil block; only switch when English prose starts
  const tamilSectionLines: string[] = [];
  const englishSectionLines: string[] = [];
  let inEnglishSection = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const hasTamil = /[\u0B80-\u0BFF]/.test(line);

    if (/^\[?\s*English(?:\s*Explanation|\s*Summary)?\s*\]?\s*:?$/i.test(line)) {
      inEnglishSection = true;
      continue;
    }

    if (!inEnglishSection) {
      if (hasTamil) {
        tamilSectionLines.push(line);
      } else if (isEnglishProseLine(line)) {
        // Check if Tamil resumes later (bilingual heading inside Tamil section) vs English section start
        const remainingHasTamilProse = lines.slice(i + 1).some((l) => /[\u0B80-\u0BFF]/.test(l));
        if (remainingHasTamilProse) {
          tamilSectionLines.push(line);
        } else {
          inEnglishSection = true;
          englishSectionLines.push(line);
        }
      } else {
        // Short math formula / calculation line stays in place inside Tamil section
        tamilSectionLines.push(line);
      }
    } else if (hasTamil) {
      tamilSectionLines.push(line);
    } else {
      englishSectionLines.push(line);
    }
  }

  if (tamilSectionLines.length > 0 && englishSectionLines.length > 0) {
    return {
      tamilPart: tamilSectionLines.join('\n'),
      replyText: englishSectionLines.join('\n'),
    };
  }

  return {
    tamilPart: tamilSectionLines.join('\n') || undefined,
    replyText: englishSectionLines.join('\n'),
  };
}

export async function generateGeminiTutorResponse(params: {
  question: string;
  subject: string;
  mode: TutorMode;
  classLevel: ClassLevel;
  medium: Medium;
  preferredLanguage: 'Tamil + English' | 'Tamil' | 'English';
  slowLearningMode: boolean;
  chunks: CurriculumChunkRecord[];
  responseStyle?: TutorResponseStyle;
  previousAnswer?: string;
  poemFirst?: boolean;
  preferredModel?: string;
  maxOutputTokens?: number;
}): Promise<GeminiTutorCompletion | null> {
  if (!isGeminiConfigured()) {
    return null;
  }

  const env = getServerEnv();
  const configuredPrimary =
    params.preferredModel && params.preferredModel !== 'gemini-3.8-flash' && !params.preferredModel.startsWith('gpt-')
      ? params.preferredModel
      : env.geminiModel || 'gemini-3.8-flash';
  const primaryModel = configuredPrimary;
  const tutorModels = Array.from(
    new Set(
      params.responseStyle === 'answer_first'
        ? [
            'gemini-3.1-flash-lite',
            'gemini-3-flash-preview',
            primaryModel,
            'gemini-3.5-flash',
            'gemini-3.5-flash-lite',
            'gemini-3.8-flash',
          ]
        : [
            primaryModel,
            'gemini-3.8-flash',
            'gemini-3.5-flash',
            'gemini-3.5-flash-lite',
            'gemini-3.1-flash-lite',
            'gemini-3-flash-preview',
          ],
    ),
  );
  const systemPrompt = buildTutorSystemPrompt(params);

  let response: Response | null = null;
  let usedModel = primaryModel;
  const now = Date.now();
  for (const modelName of tutorModels) {
    if ((textRateLimitedUntil.get(modelName) ?? 0) > now) {
      continue;
    }

    const genConfig: Record<string, unknown> = {
      temperature: params.responseStyle === 'answer_first' ? 0.2 : 0.35,
      maxOutputTokens:
        params.responseStyle === 'answer_first'
          ? 420
          : Math.max(300, Math.min(2048, params.maxOutputTokens ?? 2048)),
    };
    if (!modelName.includes('flash-lite') && !modelName.includes('preview')) {
      genConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    const controller = new AbortController();
    const timeoutMs = modelName.includes('flash-lite') ? 9000 : 11000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const attemptRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: systemPrompt }],
            },
            contents: [
              {
                role: 'user',
                parts: [{ text: `Subject: ${params.subject}\nQuestion: ${params.question}` }],
              },
            ],
            generationConfig: genConfig,
          }),
        },
      );
      response = attemptRes;
      usedModel = modelName;
      if (attemptRes.status === 429) {
        textRateLimitedUntil.set(modelName, Date.now() + 10 * 60 * 1000);
        continue;
      }
      if ([500, 502, 503].includes(attemptRes.status)) {
        textRateLimitedUntil.set(modelName, Date.now() + 2 * 60 * 1000);
        continue;
      }
      if (attemptRes.ok || attemptRes.status !== 404) {
        break;
      }
    } catch {
      textRateLimitedUntil.set(modelName, Date.now() + 2 * 60 * 1000);
      continue;
    } finally {
      clearTimeout(timer);
    }
  }

  if (!response || !response.ok) {
    throw new Error(`Gemini provider error (${response?.status ?? 503})`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
    };
  };

  const rawText = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  const promptTokens = data.usageMetadata?.promptTokenCount ?? 0;
  const completionTokens = data.usageMetadata?.candidatesTokenCount ?? 0;
  const estimatedCostInr = Number(
    ((promptTokens * 0.00001 + completionTokens * 0.00004)).toFixed(4),
  );

  const { replyText, tamilPart } = splitTamilAndEnglish(rawText);

  return {
    replyText,
    tamilPart,
    modelName: usedModel,
    promptTokens,
    completionTokens,
    estimatedCostInr,
  };
}

export async function generateGeminiHomeworkResponse(params: {
  classLevel: ClassLevel;
  medium: Medium;
  subject: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  base64Data: string;
  promptNote?: string;
}): Promise<string | null> {
  if (!isGeminiConfigured()) {
    return null;
  }

  const env = getServerEnv();
  const primaryModel = env.geminiModel || 'gemini-3.8-flash';
  const homeworkModels = Array.from(
    new Set([
      primaryModel,
      'gemini-3.8-flash',
      'gemini-3.5-flash',
      'gemini-3.1-flash-lite',
    ]),
  );
  const gradeLabel = params.classLevel === 'UKG' ? 'UKG' : `Class ${params.classLevel}`;
  const cleanBase64 = params.base64Data.replace(/^data:[^;]+;base64,/, '');
  const now = Date.now();

  for (const modelName of homeworkModels) {
    if ((textRateLimitedUntil.get(modelName) ?? 0) > now) {
      continue;
    }

    const genConfig: Record<string, unknown> = {
      temperature: 0.3,
      maxOutputTokens: 1500,
    };
    if (!modelName.includes('flash-lite') && !modelName.includes('preview')) {
      genConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: `You are Chutti Master AI helping a ${gradeLabel} (${params.medium} medium) student with a homework photo in ${params.subject}. Only answer if the question fits ${gradeLabel} ${params.subject}; otherwise politely refuse as outside ${gradeLabel} studies. Explain step by step using hint-first encouragement and do not fabricate textbook citations.`,
                },
              ],
            },
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text:
                      params.promptNote ||
                      'Please extract this homework question and guide me step by step.',
                  },
                  {
                    inlineData: {
                      mimeType: params.mimeType,
                      data: cleanBase64,
                    },
                  },
                ],
              },
            ],
            generationConfig: genConfig,
          }),
        },
      );

      if (response.status === 429) {
        textRateLimitedUntil.set(modelName, Date.now() + 10 * 60 * 1000);
        continue;
      }
      if (!response.ok) {
        if ([404, 500, 502, 503].includes(response.status)) {
          continue;
        }
        return null;
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const extracted =
        data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? '')
          .join('')
          .trim() || null;
      if (extracted) {
        return extracted;
      }
    } catch {
      continue;
    }
  }

  return null;
}

function wrapPcmAsWav(pcmBuffer: Buffer, sampleRate = 24000): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

const GEMINI_TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-3.1-flash-tts-preview',
  'gemini-2.5-flash-preview-tts',
] as const;

const ttsRateLimitedUntil = new Map<string, number>();
const ttsAudioCache = new Map<string, { audioBuffer: Buffer; mimeType: string; modelUsed: string }>();

function trimSpeechInput(text: string, maxChars = 1500): string {
  const normalized = text.replace(/==/g, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) return normalized;
  const sliced = normalized.slice(0, maxChars);
  const lastStop = Math.max(sliced.lastIndexOf('.'), sliced.lastIndexOf('!'), sliced.lastIndexOf('?'));
  return lastStop > 120 ? sliced.slice(0, lastStop + 1) : sliced;
}

export async function generateGeminiTtsAudio(params: {
  text: string;
  language: 'ta-IN' | 'en-IN';
  slow?: boolean;
}): Promise<{ audioBuffer: Buffer; mimeType: string; modelUsed: string } | null> {
  if (!isGeminiConfigured()) {
    return null;
  }

  const speechText = trimSpeechInput(params.text, 1500);
  if (!speechText) {
    return null;
  }

  const cacheKey = `${params.language}|${params.slow ? 'slow' : 'normal'}|${speechText}`;
  const cached = ttsAudioCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const dbHash = buildTtsCacheHash(params.language, Boolean(params.slow), speechText);
  const persistentHit = await getPersistentTtsAudio(dbHash);
  if (persistentHit) {
    if (ttsAudioCache.size >= 64) {
      const oldestKey = ttsAudioCache.keys().next().value;
      if (oldestKey) ttsAudioCache.delete(oldestKey);
    }
    ttsAudioCache.set(cacheKey, persistentHit);
    return persistentHit;
  }

  const env = getServerEnv();
  const hasTamilScript = /[\u0B80-\u0BFF]/.test(speechText);
  // An English directorial cue paired with Tamil script steers tone without being spoken aloud
  const ttsPrompt =
    params.language === 'ta-IN' && hasTamilScript
      ? params.slow
        ? `Speak slowly, softly, and warmly like a patient Tamil school teacher explaining step by step to a student:\n${speechText}`
        : `Speak warmly, gently, and naturally like a caring Tamil school teacher explaining to a student:\n${speechText}`
      : speechText;

  const now = Date.now();
  for (const modelName of GEMINI_TTS_MODELS) {
    const blockedUntil = ttsRateLimitedUntil.get(modelName) ?? 0;
    if (blockedUntil > now) {
      continue;
    }

    const controller = new AbortController();
    const timeoutMs = modelName.includes('3.8') ? 22000 : 60000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text: ttsPrompt }],
              },
            ],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: 'Sulafat',
                  },
                },
              },
            },
          }),
        },
      );

      if (response.status === 429) {
        ttsRateLimitedUntil.set(modelName, Date.now() + 15 * 60 * 1000);
        continue;
      }
      if ([500, 502, 503].includes(response.status)) {
        ttsRateLimitedUntil.set(modelName, Date.now() + 2 * 60 * 1000);
        continue;
      }

      if (!response.ok) {
        continue;
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              inlineData?: { mimeType?: string; data?: string };
            }>;
          };
        }>;
      };

      const inline = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
      if (!inline?.data) {
        continue;
      }

      const rawBuffer = Buffer.from(inline.data, 'base64');
      const rawMime = (inline.mimeType ?? 'audio/wav').toLowerCase();
      const result =
        rawMime.includes('pcm') || rawMime.includes('l16')
          ? {
              audioBuffer: wrapPcmAsWav(rawBuffer),
              mimeType: 'audio/wav',
              modelUsed: modelName,
            }
          : {
              audioBuffer: rawBuffer,
              mimeType: inline.mimeType || 'audio/wav',
              modelUsed: modelName,
            };

      if (ttsAudioCache.size >= 64) {
        const oldestKey = ttsAudioCache.keys().next().value;
        if (oldestKey) ttsAudioCache.delete(oldestKey);
      }
      ttsAudioCache.set(cacheKey, result);
      void savePersistentTtsAudio({
        cacheKey: dbHash,
        language: params.language,
        slow: Boolean(params.slow),
        textPreview: speechText,
        modelUsed: modelName,
        mimeType: result.mimeType,
        audioBuffer: result.audioBuffer,
      });
      return result;
    } catch {
      // Try next available TTS model on timeout or transient network failure
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

export async function transcribeWithGeminiAudio(params: {
  audioBuffer: Buffer;
  mimeType: string;
  language?: string;
}): Promise<string | null> {
  if (!isGeminiConfigured()) {
    return null;
  }

  const env = getServerEnv();
  const primaryModel = env.geminiModel || 'gemini-3.8-flash';
  const normalizedMime = (params.mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
  const sttModels = Array.from(
    new Set([
      'gemini-3.1-flash-lite',
      'gemini-3-flash-preview',
      primaryModel,
      'gemini-3.8-flash',
      'gemini-3.5-flash',
    ]),
  );
  const langHint =
    params.language === 'ta' || params.language === 'ta-in'
      ? 'The student is speaking primarily in Tamil (possibly with English study terms).'
      : params.language === 'en' || params.language === 'en-in'
        ? 'The student is speaking in English.'
        : 'The student may speak in Tamil, English, or mixed Tamil-English.';
  const now = Date.now();

  for (const modelName of sttModels) {
    if ((textRateLimitedUntil.get(modelName) ?? 0) > now) {
      continue;
    }

    const genConfig: Record<string, unknown> = {
      temperature: 0.1,
      maxOutputTokens: 300,
    };
    if (!modelName.includes('flash-lite') && !modelName.includes('preview')) {
      genConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    const controller = new AbortController();
    const timeoutMs = modelName.includes('flash-lite') ? 10000 : 12000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `Transcribe the student's spoken school question verbatim. ${langHint} If the audio is silent or unintelligible, reply only with NO_SPEECH. Return only the exact transcript text with no extra labels or commentary.`,
                  },
                  {
                    inlineData: {
                      mimeType: normalizedMime,
                      data: params.audioBuffer.toString('base64'),
                    },
                  },
                ],
              },
            ],
            generationConfig: genConfig,
          }),
        },
      );

      if (response.status === 429) {
        textRateLimitedUntil.set(modelName, Date.now() + 10 * 60 * 1000);
        continue;
      }
      if (!response.ok) {
        if ([400, 404, 500, 502, 503].includes(response.status)) {
          continue;
        }
        return null;
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const rawTranscript =
        data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? '')
          .join('')
          .trim() ?? '';
      if (/^(NO_SPEECH|SILENCE)$/i.test(rawTranscript)) {
        return '';
      }
      if (rawTranscript) {
        return rawTranscript;
      }
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

export type EnglishPracticeTrack = 'speaking' | 'pronunciation' | 'vocabulary' | 'grammar';

export interface GeminiEnglishCoachingResult {
  encouragement: string;
  positiveCorrections: string[];
  improvedVersion: string;
  pronunciationTip: string;
  vocabularyNote: string;
  tamilEncouragement: string;
  confidenceBadge: string;
  modelName: string;
}

export interface EnglishCoachingParams {
  studentName: string;
  classLevel: ClassLevel;
  medium: Medium;
  track: EnglishPracticeTrack;
  promptTitle: string;
  responseText: string;
}

export function buildEnglishCoachPrompt(params: EnglishCoachingParams): {
  systemPrompt: string;
  userPrompt: string;
} {
  const gradeLabel = params.classLevel === 'UKG' ? 'UKG' : `Class ${params.classLevel}`;
  const systemPrompt = [
    `You are Chutti Master AI, a warm and encouraging bilingual (Tamil + English) English speaking & writing coach for a Tamil Nadu Samacheer Kalvi ${gradeLabel} (${params.medium} medium) student named ${params.studentName}.`,
    `Focus strictly on the student's selected practice track: "${params.track}".`,
    'Return valid JSON ONLY (no markdown fences, no extra prose) matching this exact schema:',
    '{',
    '  "encouragement": "Warm 1-2 sentence encouragement addressing the student by name and noticing a specific strength in their response.",',
    '  "positiveCorrections": ["1 to 3 concise, gentle, actionable tips specific to what the student wrote/spoke"],',
    '  "improvedVersion": "Polished, natural, grade-appropriate rewrite of the student\'s response preserving their exact meaning",',
    '  "pronunciationTip": "Practical pronunciation / syllable-stress tip using 1-2 words from the student\'s response or prompt",',
    '  "vocabularyNote": "Vocabulary boost (தமிழ் பொருள்): 2 useful words related to the prompt/response with concise Tamil meanings",',
    '  "tamilEncouragement": "1 warm encouraging sentence written in natural Tamil script",',
    '  "confidenceBadge": "Short 2-3 word positive badge (e.g., Fluent Builder, Clear Speaker, Vocab Explorer, Grammar Star)"',
    '}',
  ].join('\n');

  const userPrompt = [
    `Student: ${params.studentName} (${gradeLabel}, ${params.medium} medium)`,
    `Practice Track: ${params.track}`,
    `Prompt: ${params.promptTitle}`,
    `Student Response: ${params.responseText}`,
  ].join('\n');

  return { systemPrompt, userPrompt };
}

export function parseEnglishCoachingJson(
  rawText: string,
  modelName: string,
): GeminiEnglishCoachingResult | null {
  const stripped = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const jsonStart = stripped.indexOf('{');
  const jsonEnd = stripped.lastIndexOf('}');
  const candidate = jsonStart >= 0 && jsonEnd > jsonStart ? stripped.slice(jsonStart, jsonEnd + 1) : stripped;

  try {
    const parsed = JSON.parse(candidate) as Record<string, unknown>;
    const str = (key: string) => (typeof parsed[key] === 'string' ? parsed[key].trim() : '');
    const encouragement = str('encouragement');
    const improvedVersion = str('improvedVersion');
    const pronunciationTip = str('pronunciationTip');
    const vocabularyNote = str('vocabularyNote');
    const tamilEncouragement = str('tamilEncouragement');
    const confidenceBadge = str('confidenceBadge') || 'Fluent Builder';
    const rawCorrections = Array.isArray(parsed.positiveCorrections)
      ? parsed.positiveCorrections
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim())
          .slice(0, 3)
      : [];

    if (!encouragement || !improvedVersion || rawCorrections.length === 0) {
      return null;
    }

    return {
      encouragement,
      positiveCorrections: rawCorrections,
      improvedVersion,
      pronunciationTip,
      vocabularyNote,
      tamilEncouragement,
      confidenceBadge,
      modelName,
    };
  } catch {
    return null;
  }
}

export async function generateGeminiEnglishFeedback(
  params: EnglishCoachingParams,
): Promise<GeminiEnglishCoachingResult | null> {
  if (!isGeminiConfigured()) {
    return null;
  }

  const env = getServerEnv();
  const primaryModel = env.geminiModel || 'gemini-3.8-flash';
  const coachModels = Array.from(
    new Set([
      primaryModel,
      'gemini-3.8-flash',
      'gemini-3.5-flash',
      'gemini-3.1-flash-lite',
      'gemini-3-flash-preview',
    ]),
  );
  const { systemPrompt, userPrompt } = buildEnglishCoachPrompt(params);
  const now = Date.now();

  for (const modelName of coachModels) {
    if ((textRateLimitedUntil.get(modelName) ?? 0) > now) {
      continue;
    }

    const genConfig: Record<string, unknown> = {
      temperature: 0.4,
      maxOutputTokens: 700,
      responseMimeType: 'application/json',
    };
    if (!modelName.includes('flash-lite') && !modelName.includes('preview')) {
      genConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    try {
      const attemptRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: genConfig,
          }),
        },
      );

      if (attemptRes.status === 429) {
        textRateLimitedUntil.set(modelName, Date.now() + 10 * 60 * 1000);
        continue;
      }
      if (!attemptRes.ok) {
        if ([404, 500, 502, 503].includes(attemptRes.status)) {
          continue;
        }
        return null;
      }

      const data = (await attemptRes.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim();
      if (!rawText) {
        continue;
      }
      const parsed = parseEnglishCoachingJson(rawText, modelName);
      if (parsed) {
        return parsed;
      }
    } catch {
      // Try next failover model or caller fallback cleanly
    }
  }

  return null;
}
