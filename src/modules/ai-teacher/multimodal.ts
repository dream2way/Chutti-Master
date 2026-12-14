import type { ClassLevel, SourceCitation, TutorMode } from '@/types/domain';
import { getServerEnv, isOpenAiConfigured, isSupabaseAdminConfigured } from '@/config/env';
import type { SessionPayload } from '@/lib/auth/session';
import {
  generateGeminiEnglishFeedback,
  generateGeminiHomeworkResponse,
  type EnglishPracticeTrack,
} from '@/lib/ai/gemini';
import { generateOpenAiEnglishFeedback } from '@/lib/ai/openai';
import {
  checkGradeAndStudyScope,
  inferSubjectFromQuestion,
  isAutoSubject,
} from '@/lib/ai/grade-scope';
import { checkStudentInputSafety } from '@/lib/ai/safety';
import {
  ensureSupabaseUserProfile,
  resetVerifiedSupabaseProfiles,
} from '@/lib/database/ensure-profile';
import {
  assertLocalDevDatabaseFallback,
  supabaseRestFetch,
} from '@/lib/database/supabase';
import { ForbiddenError } from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';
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
  track: EnglishPracticeTrack;
  encouragement: string;
  positiveCorrections: string[];
  improvedVersion?: string;
  pronunciationTip: string;
  vocabularyNote: string;
  tamilEncouragement?: string;
  confidenceBadge: string;
  provider?: 'gemini' | 'openai' | 'deterministic';
  safetyBlocked?: boolean;
}

export interface EnglishPracticeHistoryEntry {
  id: string;
  track: EnglishPracticeTrack;
  promptTitle: string;
  responseText: string;
  encouragement: string;
  improvedVersion?: string;
  confidenceBadge: string;
  provider?: 'gemini' | 'openai' | 'deterministic';
  createdAt: string;
}

const localEnglishPracticeHistory = new Map<string, EnglishPracticeHistoryEntry[]>();

export function resetLocalEnglishPracticeHistory(): void {
  localEnglishPracticeHistory.clear();
  resetVerifiedSupabaseProfiles();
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

  let effectiveSubject = input.subject;
  if (isAutoSubject(effectiveSubject)) {
    effectiveSubject =
      inferSubjectFromQuestion(input.promptNote || input.fileName, gradeScope.eligibleSubjects) ??
      effectiveSubject;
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
    subject: effectiveSubject,
    question: input.promptNote || input.fileName,
    eligibleSubjects: gradeScope.eligibleSubjects,
  });

  if (isAutoSubject(effectiveSubject)) {
    effectiveSubject = chunks[0]?.subjectName ?? 'All Grade Subjects';
  }

  let extractedQuestion =
    input.promptNote?.trim() ||
    `Homework image "${input.fileName}" (${effectiveSubject}, Class ${profile.classLevel})`;
  let stepByStepExplanation = '';

  try {
    const geminiHomework = await generateGeminiHomeworkResponse({
      classLevel: profile.classLevel,
      medium: profile.medium,
      subject: effectiveSubject,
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
      const gradeLabel = profile.classLevel === 'UKG' ? 'UKG' : `Class ${profile.classLevel}`;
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
          max_tokens: 900,
          messages: [
            {
              role: 'system',
              content: `You are Chutti Master AI helping a ${gradeLabel} (${profile.medium} medium) student with a homework photo in ${effectiveSubject}. Only answer if the question fits ${gradeLabel} ${effectiveSubject}; otherwise politely refuse as outside ${gradeLabel} studies. Extract the question and explain step by step using hint-first encouragement. Do not fabricate textbook citations.`,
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

  if (stepByStepExplanation && !input.promptNote?.trim()) {
    const firstLine = stepByStepExplanation.split('\n')[0]?.trim() ?? '';
    if (firstLine.length > 6 && firstLine.length <= 180) {
      extractedQuestion = firstLine;
    }
  }

  if (!stepByStepExplanation) {
    extractedQuestion = input.promptNote?.trim()
      ? input.promptNote.trim()
      : `Extracted homework problem from ${input.fileName} (${effectiveSubject})`;
    stepByStepExplanation =
      chunks.length > 0
        ? `Step 1: Identify the given values from your photo. Step 2: Apply the Class ${profile.classLevel} ${effectiveSubject} rule (${chunks[0].content}). Step 3: Check each line carefully before writing your final answer.`
        : `Step 1: Read what the question asks you to find. Step 2: List the known values from your image. Step 3: Solve one small step at a time and verify your units or signs.`;
  }

  return {
    requestId,
    mediaId: media.id,
    retainedUntil: media.retainedUntil,
    extractedQuestion,
    stepByStepExplanation,
    visualDiagramHint: `Tip: Sketch a quick labelled box or step diagram for ${effectiveSubject} to make each relationship clear.`,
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

function buildImprovedSentence(text: string): string {
  const normalized = text.replace(/\s+/g, ' ').replace(/\bi\b/g, 'I').trim();
  if (!normalized) return text;
  const capitalized = normalized.charAt(0).toUpperCase() + normalized.slice(1);
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
}

function pickPronunciationWord(text: string): string {
  const longWords = text.match(/\b[A-Za-z]{6,}\b/g);
  if (longWords && longWords.length > 0) {
    return longWords[0].toLowerCase();
  }
  return 'practice';
}

function breakIntoSyllableHint(word: string): string {
  return word.replace(/([aeiouy][^aeiouy])(?=[aeiouy])/gi, '$1-');
}

function buildTrackAwareFallbackFeedback(params: {
  studentName: string;
  track: EnglishPracticeTrack;
  promptTitle: string;
  text: string;
  wordCount: number;
}): Omit<EnglishPracticeFeedback, 'requestId' | 'safetyBlocked'> {
  const { studentName, track, promptTitle, text, wordCount } = params;
  const corrections: string[] = [];

  if (!/^[A-Z]/.test(text)) {
    corrections.push('Start your first sentence with a capital letter for crisp presentation.');
  }
  if (!/[.!?]$/.test(text)) {
    corrections.push('End your closing sentence with a full stop (.) or question mark (?).');
  }
  if (/\bi\b/.test(text)) {
    corrections.push('Always write the pronoun "I" with a capital letter.');
  }
  if (/\s{2,}/.test(text)) {
    corrections.push('Keep a single space between words so your writing looks neat.');
  }
  if (wordCount < 8) {
    corrections.push('Try adding one extra detail ("because..." or "for example...") to build fluency.');
  }

  const targetWord = pickPronunciationWord(text);
  const syllableHint = breakIntoSyllableHint(targetWord);

  const trackConfig: Record<
    EnglishPracticeTrack,
    {
      defaultCorrection: string;
      pronunciationTip: string;
      vocabularyNote: string;
      tamilEncouragement: string;
      badge: string;
    }
  > = {
    speaking: {
      defaultCorrection: 'Natural flow and confident idea sharing — keep speaking full sentences!',
      pronunciationTip: `Speaking rhythm tip: Pause briefly after commas and stress key action verbs cleanly (e.g., "${syllableHint}").`,
      vocabularyNote:
        'Vocabulary boost (தமிழ் பொருள்): "Describe" = விவரி (explain in detail), "Curious" = ஆர்வமுள்ள (eager to learn).',
      tamilEncouragement: `அருமை ${studentName}! தயக்கமின்றி ஆங்கிலத்தில் பேசும் உங்கள் முயற்சி மிகவும் சிறப்பாக உள்ளது.`,
      badge: wordCount >= 12 ? 'Fluent Builder' : 'Confident Speaker',
    },
    pronunciation: {
      defaultCorrection: 'Clear word selection — practise saying each syllable evenly without rushing the ending sounds.',
      pronunciationTip: `Pronunciation focus: Break longer words slowly like "${syllableHint}" and pronounce final consonants (-t, -d, -s) clearly.`,
      vocabularyNote:
        'Vocabulary boost (தமிழ் பொருள்): "Articulate" = தெளிவாகப் பேசு (speak clearly), "Rhythm" = தாள நயம் (steady pace).',
      tamilEncouragement: `நன்று ${studentName}! சொற்களை நிதானமாகவும் தெளிவாகவும் உச்சரிக்கும் போது உங்கள் ஆங்கிலம் இன்னும் அழகாகும்.`,
      badge: 'Clear Speaker',
    },
    vocabulary: {
      defaultCorrection: 'Good word choice! Connect ideas with linkers like "moreover", "however", or "especially" to sound expressive.',
      pronunciationTip: `Word-stress tip: When using rich words like "${syllableHint}", keep the main stress steady on the strong syllable.`,
      vocabularyNote:
        'Vocabulary boost (தமிழ் பொருள்): "Perseverance" = விடாமுயற்சி (steady effort), "Observe" = கூர்ந்து கவனி (notice carefully).',
      tamilEncouragement: `சபாஷ் ${studentName}! புதிய ஆங்கிலச் சொற்களைத் தினமும் பயன்படுத்தி உங்கள் சொற்களஞ்சியத்தை வளர்க்கலாம்.`,
      badge: 'Vocab Explorer',
    },
    grammar: {
      defaultCorrection: 'Clean tense consistency and sentence structure — well written!',
      pronunciationTip: `Sentence pause tip: Read your edited sentence aloud and pause at every full stop; practise "${syllableHint}" smoothly.`,
      vocabularyNote:
        'Vocabulary boost (தமிழ் பொருள்): "Precise" = துல்லியமான (exact and clear), "Clause" = சொற்றொடர் பகுதி (part of a sentence).',
      tamilEncouragement: `மிக நன்று ${studentName}! இலக்கணச் சுத்தத்துடன் வாக்கியங்களை அமைக்கும் திறன் உங்களிடம் வளர்ந்து வருகிறது.`,
      badge: 'Grammar Star',
    },
  };

  const config = trackConfig[track];
  if (corrections.length === 0) {
    corrections.push(config.defaultCorrection);
  }

  return {
    track,
    encouragement: `Great effort, ${studentName}! You shared ${wordCount} words on "${promptTitle}". Every practice turn builds your fluency.`,
    positiveCorrections: corrections.slice(0, 3),
    improvedVersion: buildImprovedSentence(text),
    pronunciationTip: config.pronunciationTip,
    vocabularyNote: config.vocabularyNote,
    tamilEncouragement: config.tamilEncouragement,
    confidenceBadge: config.badge,
    provider: 'deterministic',
  };
}

function recordLocalEnglishPracticeTurn(
  studentUserId: string,
  entry: EnglishPracticeHistoryEntry,
): void {
  const existing = localEnglishPracticeHistory.get(studentUserId) ?? [];
  localEnglishPracticeHistory.set(studentUserId, [entry, ...existing].slice(0, 30));
}

export async function evaluateEnglishPractice(
  session: SessionPayload,
  input: {
    track: EnglishPracticeTrack;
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
      provider: 'deterministic',
      safetyBlocked: true,
    };
  }

  const { profile } = await getStudentProfileForViewer(session.userId, session, requestId);
  const text = input.responseText.trim();
  const words = text.split(/\s+/).filter(Boolean);

  let aiProvider: 'gemini' | 'openai' | null = null;
  let aiResult = await generateGeminiEnglishFeedback({
    studentName: profile.fullName,
    classLevel: profile.classLevel,
    medium: profile.medium,
    track: input.track,
    promptTitle: input.promptTitle,
    responseText: text,
  });
  if (aiResult) {
    aiProvider = 'gemini';
  } else {
    aiResult = await generateOpenAiEnglishFeedback({
      studentName: profile.fullName,
      classLevel: profile.classLevel,
      medium: profile.medium,
      track: input.track,
      promptTitle: input.promptTitle,
      responseText: text,
    });
    if (aiResult) {
      aiProvider = 'openai';
    }
  }

  const feedbackPayload: EnglishPracticeFeedback = aiResult && aiProvider
    ? {
        requestId,
        track: input.track,
        encouragement: aiResult.encouragement.toLowerCase().includes(profile.fullName.toLowerCase())
          ? aiResult.encouragement
          : `${profile.fullName}, ${aiResult.encouragement}`,
        positiveCorrections: aiResult.positiveCorrections,
        improvedVersion: aiResult.improvedVersion,
        pronunciationTip: aiResult.pronunciationTip,
        vocabularyNote: aiResult.vocabularyNote,
        tamilEncouragement: aiResult.tamilEncouragement,
        confidenceBadge: aiResult.confidenceBadge,
        provider: aiProvider,
      }
    : {
        requestId,
        ...buildTrackAwareFallbackFeedback({
          studentName: profile.fullName,
          track: input.track,
          promptTitle: input.promptTitle,
          text,
          wordCount: words.length,
        }),
      };

  const entry: EnglishPracticeHistoryEntry = {
    id: `eng-${requestId}`,
    track: input.track,
    promptTitle: input.promptTitle,
    responseText: text,
    encouragement: feedbackPayload.encouragement,
    improvedVersion: feedbackPayload.improvedVersion,
    confidenceBadge: feedbackPayload.confidenceBadge,
    provider: feedbackPayload.provider,
    createdAt: new Date().toISOString(),
  };
  recordLocalEnglishPracticeTurn(session.userId, entry);

  if (isSupabaseAdminConfigured()) {
    try {
      await ensureSupabaseUserProfile(session, requestId);
      await supabaseRestFetch('learning_events', {
        method: 'POST',
        useServiceRole: true,
        prefer: 'return=minimal',
        body: {
          student_user_id: session.userId,
          event_type: 'english_practice',
          subject_name: 'English',
          metadata: {
            id: entry.id,
            track: entry.track,
            promptTitle: entry.promptTitle,
            responseText: entry.responseText,
            encouragement: entry.encouragement,
            improvedVersion: entry.improvedVersion,
            confidenceBadge: entry.confidenceBadge,
            provider: entry.provider,
            wordCount: words.length,
          },
        },
      });
    } catch (error) {
      logServerEvent('warn', 'english_practice.supabase_persist_failed', {
        requestId,
        studentUserId: session.userId,
        reason: error instanceof Error ? error.message : 'unknown',
      });
    }
  } else {
    assertLocalDevDatabaseFallback('English practice history');
  }

  return feedbackPayload;
}

export async function listEnglishPracticeHistory(
  session: SessionPayload,
  requestId: string,
): Promise<{ turns: EnglishPracticeHistoryEntry[]; totalSessions: number }> {
  if (!session.roles.includes('student') && !session.roles.includes('super_admin')) {
    throw new ForbiddenError('Only logged-in students can view English practice history.');
  }

  if (isSupabaseAdminConfigured()) {
    try {
      const res = await supabaseRestFetch<
        Array<{
          id: string;
          metadata?: {
            id?: unknown;
            track?: unknown;
            promptTitle?: unknown;
            responseText?: unknown;
            encouragement?: unknown;
            improvedVersion?: unknown;
            confidenceBadge?: unknown;
            provider?: unknown;
          };
          created_at?: string;
        }>
      >(
        `learning_events?select=id,metadata,created_at&student_user_id=eq.${encodeURIComponent(session.userId)}&event_type=eq.english_practice&order=created_at.desc&limit=20`,
        { method: 'GET', useServiceRole: true },
      );

      if (Array.isArray(res.data)) {
        const turns: EnglishPracticeHistoryEntry[] = res.data
          .filter((row) => row.metadata && typeof row.metadata.promptTitle === 'string')
          .map((row) => {
            const meta = row.metadata!;
            const rawTrack = meta.track;
            const track: EnglishPracticeTrack =
              rawTrack === 'pronunciation' || rawTrack === 'vocabulary' || rawTrack === 'grammar'
                ? rawTrack
                : 'speaking';
            const rawProvider = meta.provider;
            const provider =
              rawProvider === 'gemini' || rawProvider === 'openai' || rawProvider === 'deterministic'
                ? rawProvider
                : undefined;

            return {
              id: typeof meta.id === 'string' ? meta.id : row.id,
              track,
              promptTitle: String(meta.promptTitle),
              responseText: typeof meta.responseText === 'string' ? meta.responseText : '',
              encouragement: typeof meta.encouragement === 'string' ? meta.encouragement : '',
              improvedVersion:
                typeof meta.improvedVersion === 'string' ? meta.improvedVersion : undefined,
              confidenceBadge:
                typeof meta.confidenceBadge === 'string' ? meta.confidenceBadge : 'Fluent Builder',
              provider,
              createdAt: row.created_at || new Date().toISOString(),
            };
          });
        return { turns, totalSessions: turns.length };
      }
    } catch (error) {
      logServerEvent('warn', 'english_practice.supabase_read_failed', {
        requestId,
        studentUserId: session.userId,
        reason: error instanceof Error ? error.message : 'unknown',
      });
    }
    assertLocalDevDatabaseFallback('English practice history');
  } else {
    assertLocalDevDatabaseFallback('English practice history');
  }

  const localTurns = localEnglishPracticeHistory.get(session.userId) ?? [];
  return {
    turns: localTurns.slice(0, 20),
    totalSessions: localTurns.length,
  };
}
