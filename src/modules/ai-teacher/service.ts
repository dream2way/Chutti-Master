import { randomUUID } from 'crypto';
import type { ClassLevel, SourceCitation, TutorMode } from '@/types/domain';
import type { SessionPayload } from '@/lib/auth/session';
import { isSupabaseAdminConfigured } from '@/config/env';
import {
  checkGradeAndStudyScope,
  inferSubjectFromQuestion,
  isAutoSubject,
} from '@/lib/ai/grade-scope';
import type { TutorResponseStyle } from '@/lib/ai/prompt-builder';
import { generateGeminiTutorResponse } from '@/lib/ai/gemini';
import { generateOpenAiTutorResponse } from '@/lib/ai/openai';
import { checkStudentInputSafety } from '@/lib/ai/safety';
import {
  ensureSupabaseUserProfile,
  resetVerifiedSupabaseProfiles,
} from '@/lib/database/ensure-profile';
import {
  assertLocalDevDatabaseFallback,
  supabaseRestFetch,
} from '@/lib/database/supabase';
import { ForbiddenError, NotFoundError } from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';

export const DEFAULT_CHAT_RETENTION_DAYS = 30;

export interface AiConversationTurn {
  id: string;
  userId: string;
  subject: string;
  mode: TutorMode;
  question: string;
  replyText: string;
  tamilPart?: string;
  citations: SourceCitation[];
  retainedUntil: string;
  createdAt: string;
}

const localConversationStore: AiConversationTurn[] = [];

const TAMIL_SUBJECT_LABELS: Record<string, string> = {
  Mathematics: 'கணிதம்',
  Science: 'அறிவியல்',
  'Social Science': 'சமூக அறிவியல்',
  English: 'ஆங்கிலம்',
  Tamil: 'தமிழ்',
};

interface SupabaseConversationRow {
  id: string;
  student_user_id: string;
  subject_name: string;
  tutor_mode: TutorMode;
  title?: string | null;
  retained_until?: string | null;
  created_at: string;
  messages?: Array<{
    id: string;
    role: string;
    content: string;
    language?: string | null;
    created_at: string;
  }>;
}

function parseAssistantMessageContent(raw: string): {
  replyText: string;
  tamilPart?: string;
  citations: SourceCitation[];
} {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      'replyText' in parsed &&
      typeof (parsed as { replyText?: unknown }).replyText === 'string'
    ) {
      const obj = parsed as {
        replyText: string;
        tamilPart?: unknown;
        citations?: unknown;
      };
      return {
        replyText: obj.replyText,
        tamilPart: typeof obj.tamilPart === 'string' ? obj.tamilPart : undefined,
        citations: Array.isArray(obj.citations) ? (obj.citations as SourceCitation[]) : [],
      };
    }
  } catch {
    // Fallback for plain text assistant message rows
  }
  return { replyText: raw, citations: [] };
}
import { getPlatformAiConfigAsync } from '@/modules/admin/admin-service';
import { retrievePermittedChunks } from '@/modules/curriculum/repository';
import { findMatchingKnowledgeConcept } from '@/modules/curriculum/knowledge-bank';
import { getStudentProfileForViewer } from '@/modules/users/profile-service';

export interface AiTeacherReplyResult {
  requestId: string;
  modeUsed: TutorMode;
  subject: string;
  gradeLevel?: ClassLevel;
  replyText: string;
  spokenSummary: string;
  tamilPart?: string;
  citations: SourceCitation[];
  evidenceNote?: string;
  safetyBlocked?: boolean;
  outOfGradeScope?: boolean;
  awaitingExplanationPrompt?: boolean;
  highlightedAnswers?: string[];
  provider: 'gemini' | 'openai' | 'grounded_preview';
  usage: {
    promptTokens: number;
    completionTokens: number;
  };
}

const FOLLOW_UP_EXPLANATION_REGEX =
  /^(?:yes|yeah|yep|yup|ok|okay|please|sure|yes[,\s]+(?:please\s+)?explain(?:\s+(?:it|this|that|please|more|step\s*by\s*step|in\s+detail))?|explain(?:\s+(?:it|this|that|please|more|step\s*by\s*step|in\s+detail))?|need\s+(?:an?\s+)?explain(?:ation)?|i\s+need\s+(?:an?\s+)?explain(?:ation)?|give\s+(?:me\s+)?(?:the\s+)?explanation|full\s+explanation|step\s*by\s*step|why|how|tell\s+me\s+(?:why|how)|ஆமாம்|ஆம்|சரி|விளக்கம்(?:\s+வேண்டும்)?|விளக்குங்கள்|முழு\s+விளக்கம்|தெளிவாக\s+சொல்லுங்கள்|விளக்கம்\s+தேவை)[.!?\s]*$/i;

export function isFollowUpExplanationRequest(question: string): boolean {
  const trimmed = question.trim();
  if (!trimmed || trimmed.length > 80) return false;
  return FOLLOW_UP_EXPLANATION_REGEX.test(trimmed);
}

function extractConciseAnswer(
  workedExample?: string | null,
  explanation?: string | null,
  lang: 'en' | 'ta' = 'en',
): string {
  if (workedExample) {
    const answerMatch =
      lang === 'ta'
        ? workedExample.match(/(?:விடை|தீர்வு)\s*:\s*([^\n]+)/)
        : workedExample.match(/(?:Answer|Solution)\s*:\s*([^\n]+)/i);
    if (answerMatch?.[1]?.trim()) {
      return answerMatch[1].trim().slice(0, 260);
    }
  }
  const source = (explanation || workedExample || '').replace(/\s+/g, ' ').trim();
  if (!source) return '';
  const sentences = source.split(/(?<=[.!?।])\s+/);
  const firstOneOrTwo = sentences.slice(0, 2).join(' ').trim();
  return (firstOneOrTwo || source).slice(0, 260);
}

const NEED_EXPLAIN_PROMPT_EN = 'Need an explanation for this answer? (Reply "yes" or "explain")';
const NEED_EXPLAIN_PROMPT_TA = 'இதற்கு முழு விளக்கம் தேவையா? ("ஆம்" அல்லது "விளக்கம்" எனப் பதிலளிக்கவும்)';

function buildSpokenSummary(replyText: string): string {
  return replyText
    .replace(/\[[^\]]+\]\s*/g, '')
    .replace(/==/g, '')
    .replace(/\*\*/g, '')
    .trim()
    .slice(0, 2400);
}

function autoHighlightBlankAnswer(question: string, text: string): string {
  if (!text || text.includes('==')) return text;
  const blankMatch = question.match(/^(.*?)(?:_{2,}|\.{3,}|…+|\[\s*\])(.*)$/);
  if (blankMatch) {
    const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const prefixPattern = blankMatch[1].trim().split(/\s+/).filter(Boolean).slice(-4).map(escapeRe).join('\\s+');
    const suffixPattern = blankMatch[2].trim().split(/\s+/).filter(Boolean).slice(0, 3).map(escapeRe).join('\\s+');
    if (prefixPattern && suffixPattern) {
      const re = new RegExp(`(${prefixPattern}\\s+)([^\\n]{1,80}?)(\\s+${suffixPattern})`, 'i');
      if (re.test(text)) {
        return text.replace(re, '$1==$2==$3');
      }
    }
  }
  const labelledLine = text.match(/^((?:Answer|விடை(?:\s*\([^)]+\))?)\s*:\s*)([^\n]{2,180})/m);
  if (labelledLine) {
    const body = labelledLine[2].trim();
    if (body && !body.includes('==')) {
      return text.replace(labelledLine[0], `${labelledLine[1]}==${body}==`);
    }
  }
  return text;
}

function extractHighlightedAnswers(replyText: string, tamilPart?: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const block of [tamilPart ?? '', replyText]) {
    const matches = block.matchAll(/==([^=\n]{1,160})==/g);
    for (const m of matches) {
      const clean = m[1].trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        found.push(clean);
      }
    }
  }
  return found.slice(0, 4);
}

function deduplicateCitations(list: SourceCitation[]): SourceCitation[] {
  const seen = new Set<string>();
  const out: SourceCitation[] = [];
  for (const c of list) {
    const key =
      c.pageNumber !== undefined
        ? `${c.sourceDocumentId}|p${c.pageNumber}`
        : `${c.sourceDocumentId}|${c.chapterTitle.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

export function isPoemTeachingRequest(question: string): boolean {
  const q = question.trim();
  if (!/\b(poem|poetry|sonnet|stanzas?)\b|கவிதை|செய்யுள்|திருக்குறள்/i.test(q)) {
    return false;
  }
  if (
    /(__+|\.\.\.|who is the poet|who wrote|rhyme scheme|rhyming word|poetic device|figure of speech|alliteration|metaphor|simile|personification|repetition|oxymoron|hyperbole|glossary|meaning of|what does the word|whom does|why did|how many lines|one mark|two mark|mcq|choose the correct|fill in)/i.test(
      q,
    )
  ) {
    return false;
  }
  return true;
}

export async function askAiTeacher(
  session: SessionPayload,
  input: {
    question: string;
    mode: TutorMode;
    subject: string;
    chapter?: string;
  },
  requestId: string,
): Promise<AiTeacherReplyResult> {
  if (!session.roles.includes('student')) {
    throw new ForbiddenError('Only logged-in students can use the AI Teacher.');
  }

  const startedAt = Date.now();
  const { profile } = await getStudentProfileForViewer(session.userId, session, requestId);

  const isFollowUpExplain = isFollowUpExplanationRequest(input.question);
  let effectiveQuestion = input.question;
  let effectiveSubject = input.subject;
  let previousAnswer: string | undefined;

  if (isFollowUpExplain) {
    const recentHistory = await listStudentConversationHistory(session.userId);
    const targetTurn = recentHistory.find((t) => !isFollowUpExplanationRequest(t.question));
    if (!targetTurn) {
      const askFirstEn =
        'Please ask your question first! I will give you the direct answer right away, and then explain step by step whenever you say "yes".';
      const askFirstTa =
        'முதலில் உங்கள் கேள்வியைக் கேளுங்கள்! முதலில் நேரடி விடையைச் சொல்லி, நீங்கள் "ஆம்" என்று கேட்டால் முழு விளக்கமும் தருகிறேன்.';
      return {
        requestId,
        modeUsed: input.mode,
        subject: input.subject,
        gradeLevel: profile.classLevel,
        replyText: askFirstEn,
        spokenSummary: askFirstEn,
        tamilPart:
          profile.preferences.preferredExplanationLanguage !== 'English' ? askFirstTa : undefined,
        citations: [],
        awaitingExplanationPrompt: false,
        provider: 'grounded_preview',
        usage: { promptTokens: 0, completionTokens: 0 },
      };
    }
    effectiveQuestion = targetTurn.question;
    effectiveSubject = targetTurn.subject || input.subject;
    previousAnswer = targetTurn.replyText;
  }

  const safety = checkStudentInputSafety(effectiveQuestion);
  if (!safety.safe) {
    logServerEvent('warn', 'ai_teacher.safety_blocked', {
      requestId,
      userId: session.userId,
      reason: safety.reason,
    });
    return {
      requestId,
      modeUsed: input.mode,
      subject: effectiveSubject,
      gradeLevel: profile.classLevel,
      replyText: safety.redirectMessage!,
      spokenSummary: buildSpokenSummary(safety.redirectMessage!),
      citations: [],
      safetyBlocked: true,
      provider: 'grounded_preview',
      usage: { promptTokens: 0, completionTokens: 0 },
    };
  }

  const gradeScope = checkGradeAndStudyScope({
    question: effectiveQuestion,
    subject: effectiveSubject,
    classLevel: profile.classLevel,
    medium: profile.medium,
    subjectGroup: profile.subjectGroup,
  });

  if (!gradeScope.allowed) {
    logServerEvent('info', 'ai_teacher.grade_scope_blocked', {
      requestId,
      userId: session.userId,
      classLevel: profile.classLevel,
      subject: effectiveSubject,
      reason: gradeScope.reason,
    });
    const refusalText = gradeScope.refusalMessage!;
    return {
      requestId,
      modeUsed: input.mode,
      subject: effectiveSubject,
      gradeLevel: profile.classLevel,
      replyText: refusalText,
      spokenSummary: buildSpokenSummary(refusalText),
      tamilPart:
        profile.preferences.preferredExplanationLanguage !== 'English'
          ? gradeScope.tamilRefusal
          : undefined,
      citations: [],
      evidenceNote: `Restricted to ${profile.classLevel === 'UKG' ? 'UKG' : `Class ${profile.classLevel}`} studies only. Outside-grade or non-study knowledge is not provided.`,
      outOfGradeScope: true,
      provider: 'grounded_preview',
      usage: { promptTokens: 0, completionTokens: 0 },
    };
  }

  let resolvedSubject = effectiveSubject;
  if (isAutoSubject(resolvedSubject)) {
    resolvedSubject =
      inferSubjectFromQuestion(effectiveQuestion, gradeScope.eligibleSubjects) ?? resolvedSubject;
  }

  const effectiveMode: TutorMode =
    profile.preferences.slowLearningMode && input.mode === 'simple' ? 'slow' : input.mode;
  const poemFirst = isPoemTeachingRequest(effectiveQuestion);
  const responseStyle: TutorResponseStyle =
    isFollowUpExplain ||
    poemFirst ||
    effectiveMode === 'hint_first' ||
    effectiveMode === 'practice'
      ? 'full_explanation'
      : 'answer_first';

  const [{ chunks: retrievedChunks, citations: retrievedCitations }, matchedConcept] =
    await Promise.all([
      retrievePermittedChunks({
        boardCode: profile.boardCode,
        academicYear: profile.academicYear,
        classLevel: profile.classLevel,
        medium: profile.medium,
        subject: resolvedSubject,
        question: effectiveQuestion,
        eligibleSubjects: gradeScope.eligibleSubjects,
      }),
      findMatchingKnowledgeConcept({
        boardCode: profile.boardCode,
        academicYear: profile.academicYear,
        classLevel: profile.classLevel,
        medium: profile.medium,
        subject: resolvedSubject,
        question: effectiveQuestion,
        eligibleSubjects: gradeScope.eligibleSubjects,
      }),
    ]);

  if (isAutoSubject(resolvedSubject)) {
    resolvedSubject =
      matchedConcept?.concept.subjectName ??
      retrievedChunks[0]?.subjectName ??
      'All Subjects';
  }

  const promptSubject = isAutoSubject(resolvedSubject) ? 'All Grade Subjects' : resolvedSubject;
  const isEnglishSubject = resolvedSubject.trim().toLowerCase() === 'english';
  const explicitlyRequestedTamil =
    /[\u0B80-\u0BFF]/.test(input.question) ||
    /[\u0B80-\u0BFF]/.test(effectiveQuestion) ||
    /\b(in tamil|tamil meaning|explain in tamil|tamil la)\b/i.test(input.question);
  const useEnglishOnlyForSubject = isEnglishSubject && !explicitlyRequestedTamil;
  const effectivePreferredLanguage: 'Tamil + English' | 'Tamil' | 'English' =
    useEnglishOnlyForSubject
      ? 'English'
      : profile.preferences.preferredExplanationLanguage;
  const effectiveMedium = isEnglishSubject ? 'english' : profile.medium;
  const wantsTamil = useEnglishOnlyForSubject
    ? false
    : profile.preferences.preferredExplanationLanguage !== 'English' || explicitlyRequestedTamil;

  const conceptChunk = matchedConcept
    ? {
        id: `concept-${matchedConcept.concept.conceptSlug}`,
        sourceDocumentId: matchedConcept.sourceDocumentId,
        textbookTitle: matchedConcept.textbookTitle,
        edition: profile.academicYear,
        chapterTitle: useEnglishOnlyForSubject
          ? `${matchedConcept.concept.chapterTitleEn} — ${matchedConcept.concept.conceptTitleEn}`
          : `${matchedConcept.concept.chapterTitleTa} — ${matchedConcept.concept.conceptTitleTa}`,
        pageNumber: matchedConcept.concept.pageStart,
        licenceStatus: 'cleared' as const,
        workflowStatus: 'published' as const,
        boardCode: profile.boardCode,
        academicYear: profile.academicYear,
        classLevel: profile.classLevel,
        medium: effectiveMedium,
        subjectName: resolvedSubject,
        content: useEnglishOnlyForSubject
          ? [
              matchedConcept.concept.explanationEn,
              matchedConcept.concept.workedExampleEn,
              matchedConcept.concept.quickCheckEn,
            ]
              .filter(Boolean)
              .join('\n\n')
          : [
              matchedConcept.concept.explanationTa,
              matchedConcept.concept.workedExampleTa,
              matchedConcept.concept.explanationEn,
              matchedConcept.concept.workedExampleEn,
            ]
              .filter(Boolean)
              .join('\n\n'),
      }
    : null;

  const chunks = conceptChunk
    ? poemFirst && retrievedChunks.length > 0
      ? [...retrievedChunks, conceptChunk]
      : [conceptChunk, ...retrievedChunks]
    : retrievedChunks;

  const rawCitations =
    retrievedCitations.length > 0 || matchedConcept
      ? [
          ...(matchedConcept
            ? [
                {
                  sourceDocumentId: matchedConcept.sourceDocumentId,
                  textbookTitle: matchedConcept.textbookTitle,
                  edition: profile.academicYear,
                  chapterTitle: useEnglishOnlyForSubject
                    ? matchedConcept.concept.chapterTitleEn
                    : matchedConcept.concept.chapterTitleTa,
                  pageNumber: matchedConcept.concept.pageStart,
                  licenceStatus: 'cleared' as const,
                },
              ]
            : []),
          ...retrievedCitations,
        ]
      : [];
  const citations = deduplicateCitations(rawCitations);

  let replyText = '';
  let tamilPart: string | undefined;
  let provider: 'gemini' | 'openai' | 'grounded_preview' = 'grounded_preview';
  let promptTokens = 0;
  let completionTokens = 0;
  let modelName = 'grounded-preview';
  let estimatedCostInr = 0;

  const promptChunks =
    responseStyle === 'answer_first'
      ? chunks.slice(0, 2).map((c) => ({ ...c, content: c.content.slice(0, 1400) }))
      : chunks;

  const platformAiCfg = await getPlatformAiConfigAsync();

  // 1. Primary AI engine: Gemini Flash
  try {
    const geminiCompletion = await generateGeminiTutorResponse({
      question: effectiveQuestion,
      subject: promptSubject,
      mode: effectiveMode,
      classLevel: profile.classLevel,
      medium: effectiveMedium,
      preferredLanguage: effectivePreferredLanguage,
      slowLearningMode: profile.preferences.slowLearningMode,
      chunks: promptChunks,
      responseStyle,
      previousAnswer,
      poemFirst,
      preferredModel: platformAiCfg.defaultModel,
      maxOutputTokens: platformAiCfg.maxTokensPerTurn,
    });

    if (geminiCompletion) {
      replyText = geminiCompletion.replyText || geminiCompletion.tamilPart || '';
      tamilPart = wantsTamil ? geminiCompletion.tamilPart : undefined;
      provider = 'gemini';
      promptTokens = geminiCompletion.promptTokens;
      completionTokens = geminiCompletion.completionTokens;
      modelName = geminiCompletion.modelName;
      estimatedCostInr = geminiCompletion.estimatedCostInr;
    }
  } catch (error) {
    logServerEvent('warn', 'ai_teacher.gemini_fallback', {
      requestId,
      message: error instanceof Error ? error.message : 'Gemini call failed',
    });
  }

  // 2. Fallback AI engine: OpenAI
  if (!replyText) {
    try {
      const liveCompletion = await generateOpenAiTutorResponse({
        question: effectiveQuestion,
        subject: promptSubject,
        mode: effectiveMode,
        classLevel: profile.classLevel,
        medium: effectiveMedium,
        preferredLanguage: effectivePreferredLanguage,
        slowLearningMode: profile.preferences.slowLearningMode,
        chunks: promptChunks,
        responseStyle,
        previousAnswer,
        poemFirst,
      });

      if (liveCompletion) {
        replyText = liveCompletion.replyText || liveCompletion.tamilPart || '';
        tamilPart = wantsTamil ? liveCompletion.tamilPart : undefined;
        provider = 'openai';
        promptTokens = liveCompletion.promptTokens;
        completionTokens = liveCompletion.completionTokens;
        modelName = liveCompletion.modelName;
        estimatedCostInr = liveCompletion.estimatedCostInr;
      }
    } catch (error) {
      logServerEvent('warn', 'ai_teacher.openai_fallback', {
        requestId,
        message: error instanceof Error ? error.message : 'OpenAI call failed',
      });
    }
  }

  if (!replyText) {
    if (matchedConcept) {
      const c = matchedConcept.concept;
      if (responseStyle === 'answer_first') {
        const shortEn = extractConciseAnswer(c.workedExampleEn, c.explanationEn, 'en');
        replyText = [`Answer: ${shortEn}`, NEED_EXPLAIN_PROMPT_EN].filter(Boolean).join('\n\n');

        if (wantsTamil) {
          const shortTa = extractConciseAnswer(c.workedExampleTa, c.explanationTa, 'ta');
          tamilPart = [`விடை: ${shortTa}`, NEED_EXPLAIN_PROMPT_TA].filter(Boolean).join('\n\n');
        }
      } else {
        replyText = [
          `${c.chapterTitleEn} — ${c.conceptTitleEn} (pp. ${c.pageStart}–${c.pageEnd})`,
          poemFirst && retrievedChunks[0]
            ? `Full Poem Passage:\n${retrievedChunks[0].content}`
            : '',
          c.explanationEn,
          c.workedExampleEn,
          c.quickCheckEn ? `Quick Check: ${c.quickCheckEn}` : '',
        ]
          .filter(Boolean)
          .join('\n\n');

        if (wantsTamil) {
          const subjectTa = TAMIL_SUBJECT_LABELS[resolvedSubject] ?? resolvedSubject;
          tamilPart = [
            `வகுப்பு ${profile.classLevel} ${subjectTa} · ${c.chapterTitleTa} — ${c.conceptTitleTa}`,
            c.explanationTa,
            c.workedExampleTa,
            c.quickCheckTa ? `பயிற்சிக் கேள்வி: ${c.quickCheckTa}` : '',
          ]
            .filter(Boolean)
            .join('\n\n');
        }
      }
      provider = 'grounded_preview';
      modelName = 'chutti-knowledge-bank-v1';
    } else {
      const modeGuidance: Record<TutorMode, string> = {
        simple:
          'Step 1: Identify the core concept in your question. Step 2: Connect it to a simple everyday example before solving.',
        slow:
          'Slow Learning Mode: Let us take one small step at a time. Read the key term first, and tell me which step feels unclear.',
        hint_first:
          'Hint-First Mode: Look at the relationship between the quantities given in your question before jumping to the final answer — what rule connects them?',
        practice:
          'Practice Ladder: Start with a 1-step Easy check, then try a Medium variation before attempting the full exercise.',
      };

      const tamilModeGuidance: Record<TutorMode, string> = {
        simple:
          'படி 1: உங்கள் கேள்வியின் அடிப்படைக் கருத்தை முதலில் புரிந்துகொள்ளுங்கள். படி 2: அன்றாட வாழ்க்கை உதாரணத்துடன் இணைத்து எளிமையாகத் தீர்வு காணலாம்.',
        slow:
          'மெதுவாகக் கற்கும் முறை: ஒவ்வொரு சிறிய படியாகப் பார்ப்போம். முதலில் முக்கியச் சொல்லைப் படியுங்கள்; எந்தப் படி புரியவில்லை என்று சொல்லுங்கள்.',
        hint_first:
          'குறிப்பு முறை: உடனே முழு விடையைப் பார்க்காமல், கேள்வியில் உள்ள அளவுகளுக்கு இடையிலான தொடர்பைச் சிந்தித்துப் பாருங்கள்.',
        practice:
          'பயிற்சி நிலை: முதலில் எளிய கேள்வியில் தொடங்கி, பிறகு நடுத்தர மற்றும் உயர் நிலைப் பயிற்சிகளுக்குச் செல்லலாம்.',
      };

      if (chunks.length > 0) {
        if (responseStyle === 'answer_first') {
          const shortChunk = extractConciseAnswer(null, chunks[0].content, 'en');
          replyText = `Answer: ${shortChunk}\n\n${NEED_EXPLAIN_PROMPT_EN}`;
        } else {
          replyText = `[Class ${profile.classLevel} · ${promptSubject}] ${modeGuidance[effectiveMode]} Grounded note: ${chunks[0].content}`;
        }
      } else {
        replyText = `[Class ${profile.classLevel} · ${promptSubject}] ${modeGuidance[effectiveMode]} I do not yet have a published, licence-cleared textbook passage for this exact topic, so I cannot cite a textbook page for this answer.`;
      }

      if (wantsTamil) {
        const gradeTamil = profile.classLevel === 'UKG' ? 'UKG' : `வகுப்பு ${profile.classLevel}`;
        const subjectLabelTa = TAMIL_SUBJECT_LABELS[resolvedSubject] ?? promptSubject;
        if (chunks.length > 0) {
          if (responseStyle === 'answer_first') {
            const shortChunkTa = extractConciseAnswer(null, chunks[0].content, 'ta');
            tamilPart = `விடை (${chunks[0].chapterTitle}): ${shortChunkTa}\n\n${NEED_EXPLAIN_PROMPT_TA}`;
          } else {
            tamilPart = `${gradeTamil} · ${subjectLabelTa} பாடம் — ${tamilModeGuidance[effectiveMode]} பாடநூல் ஆதாரம் (${chunks[0].chapterTitle}, பக்கம் ${chunks[0].pageNumber ?? 'N/A'}): ${chunks[0].content}`;
          }
        } else {
          tamilPart = `${gradeTamil} · ${subjectLabelTa} பாடம் — ${tamilModeGuidance[effectiveMode]} இந்தத் தலைப்புக்கு உரிமம் சரிபார்க்கப்பட்ட பாடநூல் பகுதி இன்னும் இணைக்கப்படவில்லை; உங்கள் வகுப்புப் பாடத்திட்டத்தின் அடிப்படையில் படிப்படியாகக் கற்கலாம்.`;
        }
      }
    }
  } else if (responseStyle === 'answer_first') {
    if (!/need an? explanation|want an? explanation/i.test(replyText)) {
      replyText = `${replyText.trim()}\n\n${NEED_EXPLAIN_PROMPT_EN}`;
    }
    if (tamilPart && !/விளக்கம் தேவையா|விளக்கம் வேண்டுமா/.test(tamilPart)) {
      tamilPart = `${tamilPart.trim()}\n\n${NEED_EXPLAIN_PROMPT_TA}`;
    }
  }

  if (responseStyle === 'answer_first') {
    replyText = autoHighlightBlankAnswer(effectiveQuestion, replyText);
    if (tamilPart) {
      tamilPart = autoHighlightBlankAnswer(effectiveQuestion, tamilPart);
    }
  }
  const highlightedAnswers = extractHighlightedAnswers(replyText, tamilPart);

  const evidenceNote =
    citations.length > 0
      ? `Grounded in ${citations.length} licence-cleared published curriculum source(s) for Class ${profile.classLevel} (${profile.medium} medium).`
      : 'No textbook citation attached: no published, licence-cleared chunk matched this subject and curriculum scope yet.';

  const turnId = randomUUID();
  const now = new Date();
  const retainedUntil = new Date(
    now.getTime() + DEFAULT_CHAT_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  const storedQuestion = isFollowUpExplain ? `Explain: ${effectiveQuestion}` : effectiveQuestion;

  const turn: AiConversationTurn = {
    id: turnId,
    userId: session.userId,
    subject: resolvedSubject,
    mode: effectiveMode,
    question: storedQuestion,
    replyText,
    tamilPart,
    citations,
    retainedUntil,
    createdAt: now.toISOString(),
  };

  let conversationPersisted = false;

  if (isSupabaseAdminConfigured()) {
    const profileReady = await ensureSupabaseUserProfile(session, requestId);

    if (profileReady) {
      let convCreated = false;
      try {
        const convRes = await supabaseRestFetch('conversations', {
          method: 'POST',
          useServiceRole: true,
          prefer: 'return=minimal',
          body: {
            id: turnId,
            student_user_id: session.userId,
            subject_name: resolvedSubject,
            tutor_mode: effectiveMode,
            title: storedQuestion.slice(0, 140),
            retained_until: retainedUntil,
          },
        });
        convCreated = convRes.status >= 200 && convRes.status < 300;
        if (!convCreated) {
          logServerEvent('warn', 'ai_teacher.conversation_persist_failed', {
            requestId,
            turnId,
            status: convRes.status,
          });
        }
      } catch (error) {
        logServerEvent('warn', 'ai_teacher.conversation_persist_failed', {
          requestId,
          turnId,
          message: error instanceof Error ? error.message : 'Conversation persistence failed',
        });
      }

      const persistMessages = async () => {
        if (!convCreated) return;
        try {
          const msgRes = await supabaseRestFetch('messages', {
            method: 'POST',
            useServiceRole: true,
            prefer: 'return=minimal',
            body: [
              {
                conversation_id: turnId,
                role: 'student',
                content: storedQuestion,
                language: /[\u0B80-\u0BFF]/.test(storedQuestion) ? 'ta' : 'en',
              },
              {
                conversation_id: turnId,
                role: 'assistant',
                content: JSON.stringify({ replyText, tamilPart, citations }),
                language: tamilPart ? 'ta+en' : 'en',
              },
            ],
          });
          if (msgRes.status >= 200 && msgRes.status < 300) {
            conversationPersisted = true;
          } else {
            logServerEvent('warn', 'ai_teacher.messages_persist_failed', {
              requestId,
              turnId,
              status: msgRes.status,
            });
          }
        } catch (error) {
          logServerEvent('warn', 'ai_teacher.conversation_persist_failed', {
            requestId,
            turnId,
            message: error instanceof Error ? error.message : 'Messages persistence failed',
          });
        }
      };

      const persistTelemetry = async () => {
        try {
          const aiReqId = randomUUID();
          const aiReqRes = await supabaseRestFetch('ai_requests', {
            method: 'POST',
            useServiceRole: true,
            prefer: 'return=minimal',
            body: {
              id: aiReqId,
              user_id: session.userId,
              conversation_id: convCreated ? turnId : null,
              request_type: 'tutor_text',
              provider,
              model_name: modelName,
              status: 'completed',
              latency_ms: Date.now() - startedAt,
            },
          });

          if (aiReqRes.status >= 200 && aiReqRes.status < 300) {
            const usageRes = await supabaseRestFetch('ai_usage_events', {
              method: 'POST',
              useServiceRole: true,
              prefer: 'return=minimal',
              body: {
                ai_request_id: aiReqId,
                user_id: session.userId,
                prompt_tokens: promptTokens,
                completion_tokens: completionTokens,
                estimated_cost_inr: estimatedCostInr,
              },
            });
            if (usageRes.status < 200 || usageRes.status >= 300) {
              logServerEvent('warn', 'ai_teacher.usage_event_persist_failed', {
                requestId,
                aiReqId,
                status: usageRes.status,
              });
            }
          } else {
            logServerEvent('warn', 'ai_teacher.ai_request_persist_failed', {
              requestId,
              aiReqId,
              status: aiReqRes.status,
            });
          }
        } catch (error) {
          logServerEvent('warn', 'ai_teacher.telemetry_persist_failed', {
            requestId,
            message: error instanceof Error ? error.message : 'Telemetry persistence failed',
          });
        }
      };

      await Promise.all([persistMessages(), persistTelemetry()]);
    }
  }

  if (!isSupabaseAdminConfigured() || !conversationPersisted) {
    localConversationStore.unshift(turn);
  }

  return {
    requestId,
    modeUsed: effectiveMode,
    subject: resolvedSubject,
    gradeLevel: profile.classLevel,
    replyText,
    spokenSummary: buildSpokenSummary(replyText),
    tamilPart,
    citations,
    evidenceNote,
    awaitingExplanationPrompt: responseStyle === 'answer_first',
    highlightedAnswers: highlightedAnswers.length > 0 ? highlightedAnswers : undefined,
    provider,
    usage: { promptTokens, completionTokens },
  };
}

export async function listStudentConversationHistory(
  userId: string,
): Promise<AiConversationTurn[]> {
  const nowIso = new Date().toISOString();

  if (isSupabaseAdminConfigured()) {
    try {
      const res = await supabaseRestFetch<SupabaseConversationRow[]>(
        `conversations?select=id,student_user_id,subject_name,tutor_mode,title,retained_until,created_at,messages(id,role,content,language,created_at)&student_user_id=eq.${encodeURIComponent(userId)}&retained_until=gt.${encodeURIComponent(nowIso)}&order=created_at.desc&limit=50`,
        { method: 'GET', useServiceRole: true },
      );

      if (res.status >= 200 && res.status < 300 && Array.isArray(res.data)) {
        return res.data.map((row) => {
          const msgs = Array.isArray(row.messages) ? row.messages : [];
          const studentMsg = msgs.find((m) => m.role === 'student');
          const assistantMsg = msgs.find((m) => m.role === 'assistant');
          const parsedAssistant = assistantMsg
            ? parseAssistantMessageContent(assistantMsg.content)
            : { replyText: '', citations: [] as SourceCitation[] };

          return {
            id: row.id,
            userId: row.student_user_id,
            subject: row.subject_name,
            mode: row.tutor_mode,
            question: studentMsg?.content ?? row.title ?? '',
            replyText: parsedAssistant.replyText,
            tamilPart: parsedAssistant.tamilPart,
            citations: parsedAssistant.citations,
            retainedUntil: row.retained_until ?? nowIso,
            createdAt: row.created_at,
          };
        });
      }
    } catch {
      // Fall through to non-production guard below
    }
    assertLocalDevDatabaseFallback('AI conversations');
  }

  const nowMs = Date.now();
  return localConversationStore.filter(
    (turn) => turn.userId === userId && new Date(turn.retainedUntil).getTime() > nowMs,
  );
}

export async function deleteStudentConversationTurn(
  userId: string,
  turnId: string,
  requestId: string,
): Promise<{ deleted: boolean; id: string }> {
  if (isSupabaseAdminConfigured()) {
    let queriedOk = false;
    try {
      const lookup = await supabaseRestFetch<Array<{ id: string; student_user_id: string }>>(
        `conversations?select=id,student_user_id&id=eq.${encodeURIComponent(turnId)}&limit=1`,
        { method: 'GET', useServiceRole: true },
      );

      if (lookup.status >= 200 && lookup.status < 300 && Array.isArray(lookup.data)) {
        queriedOk = true;
        if (lookup.data.length > 0) {
          if (lookup.data[0].student_user_id !== userId) {
            throw new ForbiddenError('You can delete only your own conversation history.');
          }
          const delRes = await supabaseRestFetch(
            `conversations?id=eq.${encodeURIComponent(turnId)}&student_user_id=eq.${encodeURIComponent(userId)}`,
            { method: 'DELETE', useServiceRole: true, prefer: 'return=minimal' },
          );
          if (delRes.status >= 200 && delRes.status < 300) {
            const localIdx = localConversationStore.findIndex((t) => t.id === turnId);
            if (localIdx !== -1) {
              localConversationStore.splice(localIdx, 1);
            }
            logServerEvent('info', 'ai_teacher.turn_deleted', { requestId, userId, turnId });
            return { deleted: true, id: turnId };
          }
          queriedOk = false;
        }
      }
    } catch (error) {
      if (error instanceof ForbiddenError) {
        throw error;
      }
    }

    if (queriedOk) {
      const localIdx = localConversationStore.findIndex((t) => t.id === turnId);
      if (localIdx === -1) {
        throw new NotFoundError('Conversation entry not found.');
      }
    } else {
      assertLocalDevDatabaseFallback('AI conversations');
    }
  }

  const idx = localConversationStore.findIndex((t) => t.id === turnId);
  if (idx === -1) {
    throw new NotFoundError('Conversation entry not found.');
  }
  if (localConversationStore[idx].userId !== userId) {
    throw new ForbiddenError('You can delete only your own conversation history.');
  }
  localConversationStore.splice(idx, 1);
  logServerEvent('info', 'ai_teacher.turn_deleted', { requestId, userId, turnId });
  return { deleted: true, id: turnId };
}

export async function purgeStudentConversationHistory(
  userId: string,
  requestId: string,
): Promise<{ deletedCount: number }> {
  if (isSupabaseAdminConfigured()) {
    try {
      const delRes = await supabaseRestFetch<Array<{ id: string }>>(
        `conversations?student_user_id=eq.${encodeURIComponent(userId)}`,
        { method: 'DELETE', useServiceRole: true, prefer: 'return=representation' },
      );

      if (delRes.status >= 200 && delRes.status < 300) {
        let deletedCount = Array.isArray(delRes.data) ? delRes.data.length : 0;
        for (let i = localConversationStore.length - 1; i >= 0; i -= 1) {
          if (localConversationStore[i].userId === userId) {
            localConversationStore.splice(i, 1);
            deletedCount += 1;
          }
        }
        logServerEvent('info', 'ai_teacher.history_purged', {
          requestId,
          userId,
          deletedCount,
        });
        return { deletedCount };
      }
    } catch {
      // Fall through to non-production guard below
    }
    assertLocalDevDatabaseFallback('AI conversations');
  }

  let deletedCount = 0;
  for (let i = localConversationStore.length - 1; i >= 0; i -= 1) {
    if (localConversationStore[i].userId === userId) {
      localConversationStore.splice(i, 1);
      deletedCount += 1;
    }
  }
  logServerEvent('info', 'ai_teacher.history_purged', { requestId, userId, deletedCount });
  return { deletedCount };
}

export function resetLocalConversationHistory(): void {
  localConversationStore.length = 0;
  resetVerifiedSupabaseProfiles();
}
