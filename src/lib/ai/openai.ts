import { getServerEnv, isOpenAiConfigured } from '@/config/env';
import type { ClassLevel, Medium, TutorMode } from '@/types/domain';
import type { CurriculumChunkRecord } from '@/modules/curriculum/repository';
import { getPlatformAiConfig } from '@/modules/admin/admin-service';
import {
  buildEnglishCoachPrompt,
  parseEnglishCoachingJson,
  splitTamilAndEnglish,
  type EnglishCoachingParams,
  type GeminiEnglishCoachingResult,
} from './gemini';
import { buildTutorSystemPrompt, type TutorResponseStyle } from './prompt-builder';

export interface OpenAiTutorCompletion {
  replyText: string;
  tamilPart?: string;
  modelName: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostInr: number;
}

export async function generateOpenAiTutorResponse(params: {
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
}): Promise<OpenAiTutorCompletion | null> {
  if (!isOpenAiConfigured()) {
    return null;
  }

  const env = getServerEnv();
  const aiConfig = getPlatformAiConfig();
  const modelName = 'gpt-4o-mini';
  const systemPrompt = buildTutorSystemPrompt(params);

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.openAiApiKey}`,
    },
    body: JSON.stringify({
      model: modelName,
      temperature: 0.4,
      max_tokens: Math.max(aiConfig.maxTokensPerTurn, 700),
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Subject: ${params.subject}\nQuestion: ${params.question}` },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenAI provider error (${response.status})`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const rawText = data.choices?.[0]?.message?.content?.trim();
  if (!rawText) {
    throw new Error('OpenAI returned an empty response.');
  }

  const promptTokens = data.usage?.prompt_tokens ?? 0;
  const completionTokens = data.usage?.completion_tokens ?? 0;
  const estimatedCostInr = Number(((promptTokens * 0.000015 + completionTokens * 0.00006)).toFixed(4));
  const { replyText, tamilPart } = splitTamilAndEnglish(rawText);

  return {
    replyText: replyText || tamilPart || rawText,
    tamilPart,
    modelName,
    promptTokens,
    completionTokens,
    estimatedCostInr,
  };
}

export async function generateOpenAiEnglishFeedback(
  params: EnglishCoachingParams,
): Promise<GeminiEnglishCoachingResult | null> {
  if (!isOpenAiConfigured()) {
    return null;
  }

  const env = getServerEnv();
  const modelName = 'gpt-4o-mini';
  const { systemPrompt, userPrompt } = buildEnglishCoachPrompt(params);

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.openAiApiKey}`,
      },
      body: JSON.stringify({
        model: modelName,
        temperature: 0.4,
        max_tokens: 700,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawText = data.choices?.[0]?.message?.content?.trim();
    if (!rawText) {
      return null;
    }

    return parseEnglishCoachingJson(rawText, modelName);
  } catch {
    return null;
  }
}
