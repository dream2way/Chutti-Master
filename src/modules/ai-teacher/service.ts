import { randomUUID } from 'crypto';
import type { ClassLevel, SourceCitation, TutorMode } from '@/types/domain';
import type { SessionPayload } from '@/lib/auth/session';
import { isSupabaseAdminConfigured } from '@/config/env';
import { checkGradeAndStudyScope } from '@/lib/ai/grade-scope';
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
  provider: 'gemini' | 'openai' | 'grounded_preview';
  usage: {
    promptTokens: number;
    completionTokens: number;
  };
}

function buildSpokenSummary(replyText: string): string {
  return replyText.replace(/\[[^\]]+\]\s*/g, '').trim().slice(0, 2400);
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

  const safety = checkStudentInputSafety(input.question);
  if (!safety.safe) {
    logServerEvent('warn', 'ai_teacher.safety_blocked', {
      requestId,
      userId: session.userId,
      reason: safety.reason,
    });
    return {
      requestId,
      modeUsed: input.mode,
      subject: input.subject,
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
    question: input.question,
    subject: input.subject,
    classLevel: profile.classLevel,
    medium: profile.medium,
    subjectGroup: profile.subjectGroup,
  });

  if (!gradeScope.allowed) {
    logServerEvent('info', 'ai_teacher.grade_scope_blocked', {
      requestId,
      userId: session.userId,
      classLevel: profile.classLevel,
      subject: input.subject,
      reason: gradeScope.reason,
    });
    const refusalText = gradeScope.refusalMessage!;
    return {
      requestId,
      modeUsed: input.mode,
      subject: input.subject,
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

  const effectiveMode: TutorMode =
    profile.preferences.slowLearningMode && input.mode === 'simple' ? 'slow' : input.mode;

  const [{ chunks: retrievedChunks, citations: retrievedCitations }, matchedConcept] =
    await Promise.all([
      retrievePermittedChunks({
        boardCode: profile.boardCode,
        academicYear: profile.academicYear,
        classLevel: profile.classLevel,
        medium: profile.medium,
        subject: input.subject,
        question: input.question,
      }),
      findMatchingKnowledgeConcept({
        boardCode: profile.boardCode,
        academicYear: profile.academicYear,
        classLevel: profile.classLevel,
        medium: profile.medium,
        subject: input.subject,
        question: input.question,
      }),
    ]);

  const chunks = matchedConcept
    ? [
        {
          id: `concept-${matchedConcept.concept.conceptSlug}`,
          sourceDocumentId: matchedConcept.sourceDocumentId,
          textbookTitle: matchedConcept.textbookTitle,
          edition: profile.academicYear,
          chapterTitle: `${matchedConcept.concept.chapterTitleTa} — ${matchedConcept.concept.conceptTitleTa}`,
          pageNumber: matchedConcept.concept.pageStart,
          licenceStatus: 'cleared' as const,
          workflowStatus: 'published' as const,
          boardCode: profile.boardCode,
          academicYear: profile.academicYear,
          classLevel: profile.classLevel,
          medium: profile.medium,
          subjectName: input.subject,
          content: [
            matchedConcept.concept.explanationTa,
            matchedConcept.concept.workedExampleTa,
            matchedConcept.concept.explanationEn,
            matchedConcept.concept.workedExampleEn,
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
        ...retrievedChunks,
      ]
    : retrievedChunks;

  const citations =
    retrievedCitations.length > 0
      ? retrievedCitations
      : matchedConcept
        ? [
            {
              sourceDocumentId: matchedConcept.sourceDocumentId,
              textbookTitle: matchedConcept.textbookTitle,
              edition: profile.academicYear,
              chapterTitle: matchedConcept.concept.chapterTitleTa,
              pageNumber: matchedConcept.concept.pageStart,
              licenceStatus: 'cleared' as const,
            },
          ]
        : [];

  let replyText = '';
  let tamilPart: string | undefined;
  let provider: 'gemini' | 'openai' | 'grounded_preview' = 'grounded_preview';
  let promptTokens = 0;
  let completionTokens = 0;
  let modelName = 'grounded-preview';
  let estimatedCostInr = 0;

  // 1. Primary AI engine: Paid Gemini Flash
  try {
    const geminiCompletion = await generateGeminiTutorResponse({
      question: input.question,
      subject: input.subject,
      mode: effectiveMode,
      classLevel: profile.classLevel,
      medium: profile.medium,
      preferredLanguage: profile.preferences.preferredExplanationLanguage,
      slowLearningMode: profile.preferences.slowLearningMode,
      chunks,
    });

    if (geminiCompletion) {
      replyText = geminiCompletion.replyText || geminiCompletion.tamilPart || '';
      tamilPart = geminiCompletion.tamilPart;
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
        question: input.question,
        subject: input.subject,
        mode: effectiveMode,
        classLevel: profile.classLevel,
        medium: profile.medium,
        preferredLanguage: profile.preferences.preferredExplanationLanguage,
        slowLearningMode: profile.preferences.slowLearningMode,
        chunks,
      });

      if (liveCompletion) {
        replyText = liveCompletion.replyText || liveCompletion.tamilPart || '';
        tamilPart = liveCompletion.tamilPart;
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
      replyText = [
        `${c.chapterTitleEn} — ${c.conceptTitleEn} (pp. ${c.pageStart}–${c.pageEnd})`,
        c.explanationEn,
        c.workedExampleEn,
        c.quickCheckEn ? `Quick Check: ${c.quickCheckEn}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      if (profile.preferences.preferredExplanationLanguage !== 'English' || /[\u0B80-\u0BFF]/.test(input.question)) {
        const subjectTa = TAMIL_SUBJECT_LABELS[input.subject] ?? input.subject;
        tamilPart = [
          `வகுப்பு ${profile.classLevel} ${subjectTa} · ${c.chapterTitleTa} — ${c.conceptTitleTa}`,
          c.explanationTa,
          c.workedExampleTa,
          c.quickCheckTa ? `பயிற்சிக் கேள்வி: ${c.quickCheckTa}` : '',
        ]
          .filter(Boolean)
          .join('\n\n');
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
      replyText = `[Class ${profile.classLevel} · ${input.subject}] ${modeGuidance[effectiveMode]} Grounded note: ${chunks[0].content}`;
    } else {
      replyText = `[Class ${profile.classLevel} · ${input.subject}] ${modeGuidance[effectiveMode]} I do not yet have a published, licence-cleared textbook passage for this exact topic, so I cannot cite a textbook page for this answer.`;
    }

    const asksInTamil = /[\u0B80-\u0BFF]/.test(input.question);
    if (profile.preferences.preferredExplanationLanguage !== 'English' || asksInTamil) {
      const gradeTamil = profile.classLevel === 'UKG' ? 'UKG' : `வகுப்பு ${profile.classLevel}`;
      const chunkTamilNote =
        chunks.length > 0
          ? ` பாடநூல் ஆதாரம் (${chunks[0].chapterTitle}, பக்கம் ${chunks[0].pageNumber ?? 'N/A'}): ${chunks[0].content}`
          : ' இந்தத் தலைப்புக்கு உரிமம் சரிபார்க்கப்பட்ட பாடநூல் பகுதி இன்னும் இணைக்கப்படவில்லை; உங்கள் வகுப்புப் பாடத்திட்டத்தின் அடிப்படையில் படிப்படியாகக் கற்கலாம்.';
      tamilPart = `${gradeTamil} · ${input.subject} பாடம் — ${tamilModeGuidance[effectiveMode]}${chunkTamilNote}`;
    }
    }
  }

  const evidenceNote =
    citations.length > 0
      ? `Grounded in ${citations.length} licence-cleared published curriculum source(s) for Class ${profile.classLevel} (${profile.medium} medium).`
      : 'No textbook citation attached: no published, licence-cleared chunk matched this subject and curriculum scope yet.';

  const turnId = randomUUID();
  const now = new Date();
  const retainedUntil = new Date(
    now.getTime() + DEFAULT_CHAT_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  const turn: AiConversationTurn = {
    id: turnId,
    userId: session.userId,
    subject: input.subject,
    mode: effectiveMode,
    question: input.question,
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
      try {
        const convRes = await supabaseRestFetch('conversations', {
          method: 'POST',
          useServiceRole: true,
          prefer: 'return=minimal',
          body: {
            id: turnId,
            student_user_id: session.userId,
            subject_name: input.subject,
            tutor_mode: effectiveMode,
            title: input.question.slice(0, 140),
            retained_until: retainedUntil,
          },
        });

        if (convRes.status >= 200 && convRes.status < 300) {
          const msgRes = await supabaseRestFetch('messages', {
            method: 'POST',
            useServiceRole: true,
            prefer: 'return=minimal',
            body: [
              {
                conversation_id: turnId,
                role: 'student',
                content: input.question,
                language: /[\u0B80-\u0BFF]/.test(input.question) ? 'ta' : 'en',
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
        } else {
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

      try {
        const aiReqId = randomUUID();
        const aiReqRes = await supabaseRestFetch('ai_requests', {
          method: 'POST',
          useServiceRole: true,
          prefer: 'return=minimal',
          body: {
            id: aiReqId,
            user_id: session.userId,
            conversation_id: conversationPersisted ? turnId : null,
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
    }
  }

  if (!isSupabaseAdminConfigured() || !conversationPersisted) {
    localConversationStore.unshift(turn);
  }

  return {
    requestId,
    modeUsed: effectiveMode,
    subject: input.subject,
    gradeLevel: profile.classLevel,
    replyText,
    spokenSummary: buildSpokenSummary(replyText),
    tamilPart,
    citations,
    evidenceNote,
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
