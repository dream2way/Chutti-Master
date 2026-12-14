import type { ClassLevel, SourceCitation, TutorMode } from '@/types/domain';
import { getServerEnv, isOpenAiConfigured } from '@/config/env';
import type { SessionPayload } from '@/lib/auth/session';
import { generateGeminiHomeworkResponse } from '@/lib/ai/gemini';
import { checkGradeAndStudyScope } from '@/lib/ai/grade-scope';
import { checkStudentInputSafety } from '@/lib/ai/safety';
import { ForbiddenError } from '@/lib/security/api-response';
import { validateAndStoreHomeworkImage } from '@/lib/storage/media';
import { retrievePermittedChunks } from '@/modules/curriculum/repository';
import { getStudentProfileForViewer } from '@/modules/users/profile-service';
import { askAiTeacher } from './service';

export interface HomeworkPhotoResult {
  requestId: string;
  mediaId: string;
  retainedUntil: string;
  extractedQuestion: string;
  stepByStepExplanation: string;
  visualDiagramHint: string;
  citations: SourceCitation[];
  evidenceNote: string;
  safetyBlocked?: boolean;
  outOfGradeScope?: boolean;
}

export interface VoiceTutorResult {
  requestId: string;
  modeUsed: TutorMode;
  gradeLevel?: ClassLevel;
  transcript: string;
  replyText: string;
  spokenSummary: string;
  tamilPart?: string;
  citations: SourceCitation[];
  evidenceNote?: string;
  safetyBlocked?: boolean;
  outOfGradeScope?: boolean;
}

export interface EnglishPracticeFeedback {
  requestId: string;
  track: 'speaking' | 'pronunciation' | 'vocabulary' | 'grammar';
  encouragement: string;
  positiveCorrections: string[];
  pronunciationTip: string;
  vocabularyNote: string;
  confidenceBadge: string;
  safetyBlocked?: boolean;
}

export async function solveHomeworkPhoto(
  session: SessionPayload,
  input: {
    subject: string;
    mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
    fileName: string;
    base64Data: string;
    promptNote?: string;
  },
  requestId: string,
): Promise<HomeworkPhotoResult> {
  if (!session.roles.includes('student')) {
    throw new ForbiddenError('Only logged-in students can use the AI Teacher.');
  }
  const { profile } = await getStudentProfileForViewer(session.userId, session, requestId);

  if (input.promptNote) {
    const safety = checkStudentInputSafety(input.promptNote);
    if (!safety.safe) {
      return {
        requestId,
        mediaId: 'blocked',
        retainedUntil: new Date().toISOString(),
        extractedQuestion: 'Safety check triggered',
        stepByStepExplanation: safety.redirectMessage!,
        visualDiagramHint: '',
        citations: [],
        evidenceNote: 'Blocked by age-appropriate safety filter.',
        safetyBlocked: true,
      };
    }
  }

  const gradeScope = checkGradeAndStudyScope({
    question: input.promptNote || input.fileName,
    subject: input.subject,
    classLevel: profile.classLevel,
    medium: profile.medium,
    subjectGroup: profile.subjectGroup,
  });

  if (!gradeScope.allowed) {
    return {
      requestId,
      mediaId: 'blocked',
      retainedUntil: new Date().toISOString(),
      extractedQuestion: input.promptNote?.trim() || input.fileName,
      stepByStepExplanation: gradeScope.refusalMessage!,
      visualDiagramHint: '',
      citations: [],
      evidenceNote: 'Outside enrolled grade study scope. Outside-grade or non-study knowledge is not provided.',
      outOfGradeScope: true,
    };
  }

  const media = await validateAndStoreHomeworkImage({
    ownerUserId: session.userId,
    mimeType: input.mimeType,
    base64Data: input.base64Data,
    requestId,
  });

  const { chunks, citations } = await retrievePermittedChunks({
    boardCode: profile.boardCode,
    academicYear: profile.academicYear,
    classLevel: profile.classLevel,
    medium: profile.medium,
    subject: input.subject,
    question: input.promptNote || input.fileName,
  });

  let extractedQuestion =
    input.promptNote?.trim() ||
    `Homework image "${input.fileName}" (${input.subject}, Class ${profile.classLevel})`;
  let stepByStepExplanation = '';

  try {
    const geminiHomework = await generateGeminiHomeworkResponse({
      classLevel: profile.classLevel,
      medium: profile.medium,
      subject: input.subject,
      mimeType: input.mimeType,
      base64Data: input.base64Data,
      promptNote: input.promptNote,
    });
    if (geminiHomework) {
      stepByStepExplanation = geminiHomework;
    }
  } catch {
    // Fallback to OpenAI / deterministic preview below
  }

  if (!stepByStepExplanation && isOpenAiConfigured()) {
    try {
      const env = getServerEnv();
      const dataUri = input.base64Data.startsWith('data:')
        ? input.base64Data
        : `data:${input.mimeType};base64,${input.base64Data}`;

      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.openAiApiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          max_tokens: 450,
          messages: [
            {
              role: 'system',
              content: `You are Chutti Master AI helping a Class ${profile.classLevel} (${profile.medium} medium) student with a homework photo in ${input.subject}. Extract the question and explain step by step using hint-first encouragement. Do not fabricate textbook citations.`,
            },
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: input.promptNote || 'Please extract this homework question and guide me step by step.',
                },
                { type: 'image_url', image_url: { url: dataUri } },
              ],
            },
          ],
        }),
      });

      if (res.ok) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = json.choices?.[0]?.message?.content?.trim();
        if (content) {
          stepByStepExplanation = content;
        }
      }
    } catch {
      // Fallback safely below
    }
  }

  if (!stepByStepExplanation) {
    extractedQuestion = input.promptNote?.trim()
      ? input.promptNote.trim()
      : `Extracted homework problem from ${input.fileName} (${input.subject})`;
    stepByStepExplanation =
      chunks.length > 0
        ? `Step 1: Identify the given values from your photo. Step 2: Apply the Class ${profile.classLevel} ${input.subject} rule (${chunks[0].content}). Step 3: Check each line carefully before writing your final answer.`
        : `Step 1: Read what the question asks you to find. Step 2: List the known values from your image. Step 3: Solve one small step at a time and verify your units or signs.`;
  }

  return {
    requestId,
    mediaId: media.id,
    retainedUntil: media.retainedUntil,
    extractedQuestion,
    stepByStepExplanation,
    visualDiagramHint: `Tip: Sketch a quick labelled box or step diagram for ${input.subject} to make each relationship clear.`,
    citations,
    evidenceNote:
      citations.length > 0
        ? `Image stored privately (auto-expires ${media.retainedUntil.slice(0, 10)}) with ${citations.length} cleared textbook citation(s).`
        : `Image stored privately (auto-expires ${media.retainedUntil.slice(0, 10)}). No textbook citation attached.`,
  };
}

export async function runVoiceTutorTurn(
  session: SessionPayload,
  input: {
    subject: string;
    transcript: string;
    durationSeconds: number;
    mode: TutorMode;
  },
  requestId: string,
): Promise<VoiceTutorResult> {
  const result = await askAiTeacher(
    session,
    {
      question: input.transcript,
      mode: input.mode,
      subject: input.subject,
    },
    requestId,
  );

  return {
    requestId,
    modeUsed: result.modeUsed,
    gradeLevel: result.gradeLevel,
    transcript: input.transcript,
    replyText: result.replyText,
    spokenSummary: result.spokenSummary,
    tamilPart: result.tamilPart,
    citations: result.citations,
    evidenceNote: result.evidenceNote,
    safetyBlocked: result.safetyBlocked,
    outOfGradeScope: result.outOfGradeScope,
  };
}

export async function evaluateEnglishPractice(
  session: SessionPayload,
  input: {
    track: 'speaking' | 'pronunciation' | 'vocabulary' | 'grammar';
    promptTitle: string;
    responseText: string;
  },
  requestId: string,
): Promise<EnglishPracticeFeedback> {
  const safety = checkStudentInputSafety(input.responseText);
  if (!safety.safe) {
    return {
      requestId,
      track: input.track,
      encouragement: safety.redirectMessage!,
      positiveCorrections: [],
      pronunciationTip: '',
      vocabularyNote: '',
      confidenceBadge: 'Safe Learning',
      safetyBlocked: true,
    };
  }

  const { profile } = await getStudentProfileForViewer(session.userId, session, requestId);
  const text = input.responseText.trim();
  const words = text.split(/\s+/).filter(Boolean);
  const corrections: string[] = [];

  if (!/^[A-Z]/.test(text)) {
    corrections.push('Start your first sentence with a capital letter for crisp presentation.');
  }
  if (!/[.!?]$/.test(text)) {
    corrections.push('End your closing sentence with a full stop (.) or question mark (?).');
  }
  if (words.length < 8) {
    corrections.push('Try adding one extra detail ("because..." or "for example...") to build fluency.');
  }
  if (corrections.length === 0) {
    corrections.push('Clear sentence structure and punctuation — well expressed!');
  }

  return {
    requestId,
    track: input.track,
    encouragement: `Great effort, ${profile.fullName}! You wrote ${words.length} words on "${input.promptTitle}". Every practice turn builds your fluency.`,
    positiveCorrections: corrections,
    pronunciationTip:
      'Pronunciation tip: Speak slightly slower at syllable breaks (e.g., ex-per-i-ment, sci-ence) and stress key action verbs.',
    vocabularyNote:
      'Vocabulary boost (தமிழ் பொருள்): "Observe" = கவனி (notice carefully), "Achieve" = சாதி (reach a goal step by step).',
    confidenceBadge: words.length >= 12 ? 'Fluent Builder' : 'Steady Starter',
  };
}
