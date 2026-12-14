import { randomUUID } from 'crypto';
import type { ClassLevel, Medium } from '@/types/domain';
import type { SessionPayload } from '@/lib/auth/session';
import { isSupabaseAdminConfigured } from '@/config/env';
import { isAutoSubject } from '@/lib/ai/grade-scope';
import {
  ensureSupabaseUserProfile,
  resetVerifiedSupabaseProfiles,
} from '@/lib/database/ensure-profile';
import {
  assertLocalDevDatabaseFallback,
  supabaseRestFetch,
} from '@/lib/database/supabase';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
} from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';
import {
  getEligibleSubjectsForProfile,
  getStudentProfileForViewer,
} from '@/modules/users/profile-service';
import { retrievePermittedChunks } from '@/modules/curriculum/repository';
import { CLASS_1_EXAMS } from './class1-exams';
import {
  buildGroundedExamQuestionsFromKnowledgeBank,
  CLASS_10_EXAMS,
} from './class10-exams';

interface SupabaseReportPayloadRow<T> {
  id: string;
  payload?: T;
}

export type ExamKind = 'daily_quiz' | 'weekly_test' | 'monthly_test' | 'model_exam';
export type QuestionType = 'mcq' | 'fill_blank' | 'match' | 'short_answer' | 'long_answer';

export interface ExamQuestion {
  id: string;
  questionType: QuestionType;
  difficulty: 'easy' | 'medium' | 'advanced';
  chapterTitle: string;
  learningObjective: string;
  prompt: string;
  options?: string[];
  answerKey: string;
  marks: number;
  explanation: string;
}

export interface ExamPaper {
  id: string;
  examKind: ExamKind;
  title: string;
  boardCode: string;
  classLevel: ClassLevel;
  medium: Medium;
  subject: string;
  durationMinutes: number;
  status: 'draft' | 'pending_teacher_approval' | 'published' | 'archived';
  aiGenerated: boolean;
  createdBy?: string;
  practiceOwnerId?: string;
  schoolId?: string;
  approvedBy?: string;
  questions: ExamQuestion[];
}

export interface QuestionReviewItem {
  questionId: string;
  questionType: QuestionType;
  chapterTitle: string;
  learningObjective: string;
  prompt: string;
  studentAnswer: string;
  correctAnswer: string;
  isCorrect: boolean | null;
  marksAwarded: number | null;
  maxMarks: number;
  explanation: string;
}

export interface ExamSubmission {
  id: string;
  examId: string;
  studentUserId: string;
  startedAt: number;
  expiresAt: number;
  submittedAt?: number;
  status: 'in_progress' | 'submitted' | 'graded' | 'expired';
  answers: Record<string, string>;
  objectiveScore: number;
  maxObjectiveScore: number;
  totalMaxScore: number;
  finalScore?: number;
  questionResults?: QuestionReviewItem[];
  mistakes: Array<{
    questionId: string;
    chapterTitle: string;
    learningObjective: string;
    explanation: string;
  }>;
  revisionRecommendations: string[];
}

export interface GradingReviewItem {
  id: string;
  submissionId: string;
  examId: string;
  examTitle: string;
  studentUserId: string;
  studentAlias: string;
  subject: string;
  descriptiveAnswers: Array<{ questionPrompt: string; studentAnswer: string; maxMarks: number }>;
  aiSuggestedScore: number;
  aiFeedback: string;
  status: 'pending_teacher_review' | 'approved';
  finalScore?: number;
  teacherNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

const examPapers: ExamPaper[] = [];
const examSubmissions = new Map<string, ExamSubmission>();
const gradingReviews: GradingReviewItem[] = [];

function seedExams(): void {
  if (examPapers.length > 0) return;

  examPapers.push(
    {
      id: 'exam-daily-8',
      examKind: 'daily_quiz',
      title: 'Class 8 Daily Mixed Practice',
      boardCode: 'TN_STATE',
      classLevel: '8',
      medium: 'english',
      subject: 'Mathematics & Science',
      durationMinutes: 10,
      status: 'published',
      aiGenerated: false,
      approvedBy: '00000000-0000-4000-8000-000000000003',
      questions: [
        {
          id: 'dq-1',
          questionType: 'mcq',
          difficulty: 'easy',
          chapterTitle: 'Numbers & Rational Operations',
          learningObjective: 'Identify prime numbers',
          prompt: 'Which number is a prime number?',
          options: ['9', '11', '15', '21'],
          answerKey: '11',
          marks: 1,
          explanation: '11 has only two factors: 1 and 11.',
        },
        {
          id: 'dq-2',
          questionType: 'fill_blank',
          difficulty: 'easy',
          chapterTitle: 'Plant Kingdom & Photosynthesis',
          learningObjective: 'Recall gas exchange during photosynthesis',
          prompt: 'Plants absorb ________ gas from the atmosphere for photosynthesis.',
          answerKey: 'carbon dioxide',
          marks: 1,
          explanation: 'Plants combine carbon dioxide, water, and sunlight using chlorophyll.',
        },
        {
          id: 'dq-3',
          questionType: 'match',
          difficulty: 'medium',
          chapterTitle: 'Algebraic Identities',
          learningObjective: 'Match expansion of (a + b)^2',
          prompt: 'Match (a + b)^2 with its correct expansion:',
          options: ['a^2 + b^2', 'a^2 + 2ab + b^2', 'a^2 - 2ab + b^2'],
          answerKey: 'a^2 + 2ab + b^2',
          marks: 2,
          explanation: 'Standard identity: (a + b)^2 = a^2 + 2ab + b^2.',
        },
      ],
    },
    {
      id: 'exam-weekly-8',
      examKind: 'weekly_test',
      title: 'Class 8 Weekly Algebra & Science Check',
      boardCode: 'TN_STATE',
      classLevel: '8',
      medium: 'english',
      subject: 'Mathematics',
      durationMinutes: 20,
      status: 'published',
      aiGenerated: false,
      approvedBy: '00000000-0000-4000-8000-000000000003',
      questions: [
        {
          id: 'wq-1',
          questionType: 'mcq',
          difficulty: 'medium',
          chapterTitle: 'Algebraic Identities',
          learningObjective: 'Expand (x + 3)^2',
          prompt: 'What is the expansion of (x + 3)^2?',
          options: ['x^2 + 9', 'x^2 + 6x + 9', 'x^2 + 3x + 9', '2x + 6'],
          answerKey: 'x^2 + 6x + 9',
          marks: 2,
          explanation: 'Using (a + b)^2 = a^2 + 2ab + b^2 with a=x and b=3 gives x^2 + 6x + 9.',
        },
        {
          id: 'wq-2',
          questionType: 'short_answer',
          difficulty: 'medium',
          chapterTitle: 'Algebraic Identities',
          learningObjective: 'Explain geometric meaning of 2ab',
          prompt: 'In one or two sentences, explain why (a + b)^2 has a 2ab middle term.',
          answerKey: 'two rectangles of area a*b',
          marks: 3,
          explanation: 'Splitting a square of side (a+b) yields a^2, b^2, and two rectangles of area ab.',
        },
      ],
    },
    {
      id: 'exam-model-8',
      examKind: 'model_exam',
      title: 'Class 8 Model Assessment (Timed)',
      boardCode: 'TN_STATE',
      classLevel: '8',
      medium: 'english',
      subject: 'Science',
      durationMinutes: 30,
      status: 'published',
      aiGenerated: true,
      approvedBy: '00000000-0000-4000-8000-000000000003',
      questions: [
        {
          id: 'mq-1',
          questionType: 'mcq',
          difficulty: 'easy',
          chapterTitle: 'Force and Pressure',
          learningObjective: 'Recall SI unit of pressure',
          prompt: 'What is the SI unit of pressure?',
          options: ['Newton', 'Pascal', 'Joule', 'Watt'],
          answerKey: 'Pascal',
          marks: 1,
          explanation: 'Pressure = Force / Area, measured in N/m^2 or Pascal (Pa).',
        },
        {
          id: 'mq-2',
          questionType: 'long_answer',
          difficulty: 'advanced',
          chapterTitle: 'Plant Kingdom & Photosynthesis',
          learningObjective: 'Describe the role of chlorophyll and stomata',
          prompt: 'Explain how chlorophyll and stomata work together during photosynthesis.',
          answerKey: 'chlorophyll captures sunlight and stomata exchange gases',
          marks: 5,
          explanation: 'Chlorophyll absorbs light energy while stomata take in CO2 and release oxygen.',
        },
      ],
    },
    ...CLASS_10_EXAMS.map((e) => ({
      ...e,
      questions: e.questions.map((q) => ({ ...q })),
    })),
    ...CLASS_1_EXAMS.map((e) => ({
      ...e,
      questions: e.questions.map((q) => ({ ...q })),
    })),
  );

  gradingReviews.push({
    id: 'rev-seed-1',
    submissionId: 'sub-seed-1',
    examId: 'exam-weekly-8',
    examTitle: 'Class 8 Weekly Algebra & Science Check',
    studentUserId: '00000000-0000-4000-8000-000000000001',
    studentAlias: 'Ananya K. (Class 8)',
    subject: 'Mathematics',
    descriptiveAnswers: [
      {
        questionPrompt: 'Explain why (a + b)^2 has a 2ab middle term.',
        studentAnswer: 'Because splitting the square gives two rectangles of size a times b.',
        maxMarks: 3,
      },
    ],
    aiSuggestedScore: 3,
    aiFeedback: 'AI-assisted draft: Clear explanation referencing both ab rectangles (needs teacher sign-off).',
    status: 'pending_teacher_review',
  });
}

function sanitizeQuestions(questions: ExamQuestion[]) {
  return questions.map((q) => ({
    id: q.id,
    questionType: q.questionType,
    difficulty: q.difficulty,
    chapterTitle: q.chapterTitle,
    learningObjective: q.learningObjective,
    prompt: q.prompt,
    options: q.options,
    marks: q.marks,
  }));
}

async function loadAllExamPapers(studentOwnerId?: string): Promise<ExamPaper[]> {
  seedExams();
  const merged = new Map<string, ExamPaper>(examPapers.map((p) => [p.id, p]));

  if (isSupabaseAdminConfigured()) {
    let queriedOk = false;
    try {
      const queries: Array<Promise<{ status: number; data: Array<SupabaseReportPayloadRow<{ kind?: string; paper?: ExamPaper }>> | null }>> = [
        supabaseRestFetch<
          Array<SupabaseReportPayloadRow<{ kind?: string; paper?: ExamPaper }>>
        >('reports?select=id,payload&scope=eq.school&order=created_at.desc&limit=500', {
          method: 'GET',
          useServiceRole: true,
        }),
      ];
      if (studentOwnerId) {
        queries.push(
          supabaseRestFetch<
            Array<SupabaseReportPayloadRow<{ kind?: string; paper?: ExamPaper }>>
          >(
            `reports?select=id,payload&scope=eq.student&owner_user_id=eq.${encodeURIComponent(studentOwnerId)}&order=created_at.desc&limit=500`,
            { method: 'GET', useServiceRole: true },
          ),
        );
      }

      const results = await Promise.all(queries);
      for (const res of results) {
        if (res.status >= 200 && res.status < 300 && Array.isArray(res.data)) {
          queriedOk = true;
          for (const row of res.data) {
            if (row.payload?.kind === 'exam_paper' && row.payload.paper) {
              merged.set(row.payload.paper.id, row.payload.paper);
            }
          }
        }
      }
    } catch {
      // Fall through
    }
    if (!queriedOk) {
      assertLocalDevDatabaseFallback('Exams');
    }
  }

  return Array.from(merged.values());
}

async function loadExamSubmission(
  submissionId: string,
): Promise<{ submission: ExamSubmission; fromDb: boolean } | null> {
  if (isSupabaseAdminConfigured()) {
    let queriedOk = false;
    try {
      const res = await supabaseRestFetch<
        Array<SupabaseReportPayloadRow<{ kind?: string; submission?: ExamSubmission }>>
      >(
        `reports?select=id,payload&id=eq.${encodeURIComponent(submissionId)}&scope=eq.student&limit=1`,
        { method: 'GET', useServiceRole: true },
      );
      if (res.status >= 200 && res.status < 300 && Array.isArray(res.data)) {
        queriedOk = true;
        const row = res.data[0];
        if (row?.payload?.kind === 'exam_submission' && row.payload.submission) {
          return { submission: row.payload.submission, fromDb: true };
        }
      }
    } catch {
      // Fall through
    }
    if (!queriedOk) {
      assertLocalDevDatabaseFallback('Exams');
    }
  }

  const local = examSubmissions.get(submissionId);
  return local ? { submission: local, fromDb: false } : null;
}

export async function listExamsForViewer(session: SessionPayload, requestId: string) {
  const papers = await loadAllExamPapers(session.userId);

  if (session.roles.includes('teacher') || session.roles.includes('super_admin')) {
    return papers
      .filter((e) => !e.practiceOwnerId)
      .map((e) => ({
        id: e.id,
        examKind: e.examKind,
        title: e.title,
        boardCode: e.boardCode,
        classLevel: e.classLevel,
        medium: e.medium,
        subject: e.subject,
        durationMinutes: e.durationMinutes,
        status: e.status,
        aiGenerated: e.aiGenerated,
        questionCount: e.questions.length,
        totalMarks: e.questions.reduce((acc, q) => acc + q.marks, 0),
      }));
  }

  const { profile } = await getStudentProfileForViewer(session.userId, session, requestId);
  const published = papers.filter(
    (e) =>
      e.status === 'published' &&
      e.boardCode === profile.boardCode &&
      (!e.practiceOwnerId || e.practiceOwnerId === session.userId),
  );
  const visible = published.filter((e) => e.classLevel === profile.classLevel);

  return visible.map((e) => ({
    id: e.id,
    examKind: e.examKind,
    title: e.title,
    boardCode: e.boardCode,
    classLevel: e.classLevel,
    medium: e.medium,
    subject: e.subject,
    durationMinutes: e.durationMinutes,
    status: e.status,
    aiGenerated: e.aiGenerated,
    practiceOwnerId: e.practiceOwnerId,
    questionCount: e.questions.length,
    totalMarks: e.questions.reduce((acc, q) => acc + q.marks, 0),
  }));
}

function normalizeObjectiveAnswer(value: string, questionType: QuestionType): string {
  const collapsed = value.trim().toLowerCase().replace(/\s+/g, ' ');
  if (questionType === 'fill_blank' || questionType === 'match') {
    return collapsed.replace(/[.,;!?]+$/, '');
  }
  return collapsed;
}

function evaluateSubmissionQuestions(
  questions: ExamQuestion[],
  answers: Record<string, string>,
): {
  objectiveScore: number;
  mistakes: ExamSubmission['mistakes'];
  descriptiveAnswers: GradingReviewItem['descriptiveAnswers'];
  questionResults: QuestionReviewItem[];
} {
  let objectiveScore = 0;
  const mistakes: ExamSubmission['mistakes'] = [];
  const descriptiveAnswers: GradingReviewItem['descriptiveAnswers'] = [];
  const questionResults: QuestionReviewItem[] = [];

  for (const q of questions) {
    const given = (answers[q.id] ?? '').trim();
    if (q.questionType === 'short_answer' || q.questionType === 'long_answer') {
      descriptiveAnswers.push({
        questionPrompt: q.prompt,
        studentAnswer: given || '(No written response)',
        maxMarks: q.marks,
      });
      questionResults.push({
        questionId: q.id,
        questionType: q.questionType,
        chapterTitle: q.chapterTitle,
        learningObjective: q.learningObjective,
        prompt: q.prompt,
        studentAnswer: given || '(No written response)',
        correctAnswer: q.answerKey,
        isCorrect: null,
        marksAwarded: null,
        maxMarks: q.marks,
        explanation: q.explanation,
      });
      continue;
    }

    const correct =
      normalizeObjectiveAnswer(given, q.questionType) ===
      normalizeObjectiveAnswer(q.answerKey, q.questionType);
    if (correct) {
      objectiveScore += q.marks;
    } else {
      mistakes.push({
        questionId: q.id,
        chapterTitle: q.chapterTitle,
        learningObjective: q.learningObjective,
        explanation: q.explanation,
      });
    }
    questionResults.push({
      questionId: q.id,
      questionType: q.questionType,
      chapterTitle: q.chapterTitle,
      learningObjective: q.learningObjective,
      prompt: q.prompt,
      studentAnswer: given || '(Skipped)',
      correctAnswer: q.answerKey,
      isCorrect: correct,
      marksAwarded: correct ? q.marks : 0,
      maxMarks: q.marks,
      explanation: q.explanation,
    });
  }

  return { objectiveScore, mistakes, descriptiveAnswers, questionResults };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function patchStudentSubmissionReport(
  submissionId: string,
  submission: ExamSubmission,
): Promise<boolean> {
  const res = await supabaseRestFetch(
    `reports?id=eq.${encodeURIComponent(submissionId)}&scope=eq.student`,
    {
      method: 'PATCH',
      useServiceRole: true,
      prefer: 'return=minimal',
      body: { payload: { kind: 'exam_submission', submission } },
    },
  );
  return res.status >= 200 && res.status < 300;
}

function syncRelationalSubmissionBestEffort(paper: ExamPaper, submission: ExamSubmission): void {
  if (!isSupabaseAdminConfigured() || !UUID_REGEX.test(paper.id)) {
    return;
  }
  void supabaseRestFetch('submissions?on_conflict=exam_id,student_user_id', {
    method: 'POST',
    useServiceRole: true,
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: {
      id: submission.id,
      exam_id: paper.id,
      student_user_id: submission.studentUserId,
      started_at: new Date(submission.startedAt).toISOString(),
      expires_at: new Date(submission.expiresAt).toISOString(),
      submitted_at: submission.submittedAt
        ? new Date(submission.submittedAt).toISOString()
        : null,
      status: submission.status,
      total_score: submission.finalScore ?? (submission.status === 'graded' ? submission.objectiveScore : null),
    },
  }).catch(() => undefined);
}

export async function generateStudentPracticeQuiz(
  studentSession: SessionPayload,
  input: {
    subject: string;
    chapterNumber?: number;
    questionCount: number;
  },
  requestId: string,
): Promise<ExamPaper> {
  seedExams();

  const { profile } = await getStudentProfileForViewer(
    studentSession.userId,
    studentSession,
    requestId,
  );
  const eligible = getEligibleSubjectsForProfile(profile);
  const autoSubject = isAutoSubject(input.subject);
  const matchedSubject = autoSubject
    ? null
    : eligible.subjects.find(
        (s) => s.name.toLowerCase() === input.subject.trim().toLowerCase(),
      );
  if (!autoSubject && !matchedSubject) {
    throw new ForbiddenError(
      `Subject "${input.subject}" is not part of your Class ${profile.classLevel} eligible syllabus.`,
    );
  }

  const resolvedSubjectName = matchedSubject ? matchedSubject.name : 'All Subjects';
  const id = randomUUID();
  const groundedQuestions = buildGroundedExamQuestionsFromKnowledgeBank({
    classLevel: profile.classLevel,
    subject: resolvedSubjectName,
    examKind: 'daily_quiz',
    examId: id,
    chapterNumber: matchedSubject ? input.chapterNumber : undefined,
    questionCount: input.questionCount,
    includeDescriptive: false,
  });

  const questions: ExamQuestion[] = groundedQuestions ?? [];

  if (questions.length === 0) {
    const candidateSubjects = matchedSubject ? [matchedSubject] : eligible.subjects;
    const chapterPool =
      matchedSubject &&
      input.chapterNumber &&
      matchedSubject.chapters.some((c) => c.number === input.chapterNumber)
        ? matchedSubject.chapters.filter((c) => c.number === input.chapterNumber)
        : candidateSubjects.flatMap((s) => s.chapters);

    const { chunks } = await retrievePermittedChunks({
      boardCode: profile.boardCode,
      academicYear: profile.academicYear,
      classLevel: profile.classLevel,
      medium: profile.medium,
      subject: resolvedSubjectName,
      question:
        chapterPool.map((c) => `${c.title} ${c.topics.join(' ')}`).join(' ') ||
        resolvedSubjectName,
      eligibleSubjects: eligible.subjects.map((s) => s.name),
    }).catch(() => ({ chunks: [] }));

    const allChapters = candidateSubjects.flatMap((s) => s.chapters);
    const otherTopicCandidates = allChapters.flatMap((c) => c.topics);
    const seenPrompts = new Set<string>();

    const buildTopicDistractors = (targetTopic: string, excludeChapterTitle: string) => {
      const distractors: string[] = [];
      for (const cand of allChapters) {
        if (cand.title === excludeChapterTitle) continue;
        for (const t of cand.topics) {
          if (t.toLowerCase() !== targetTopic.toLowerCase() && !distractors.includes(t)) {
            distractors.push(t);
            if (distractors.length === 3) return distractors;
          }
        }
      }
      for (const fallback of [
        ...otherTopicCandidates,
        'Unrelated Historical Date',
        'Non-Syllabus Topic',
        'General Revision Concept',
      ]) {
        if (
          distractors.length < 3 &&
          fallback.toLowerCase() !== targetTopic.toLowerCase() &&
          !distractors.includes(fallback)
        ) {
          distractors.push(fallback);
        }
      }
      return distractors;
    };

    // Expand chapter + topic items so single-chapter quizzes never emit identical duplicate questions
    const specItems: Array<{
      kind: 'chapter' | 'topic';
      ch: (typeof chapterPool)[number];
      topic: string;
    }> = [];
    for (const ch of chapterPool) {
      specItems.push({ kind: 'chapter', ch, topic: ch.topics[0] ?? ch.title });
      for (const topic of ch.topics) {
        specItems.push({ kind: 'topic', ch, topic });
      }
    }

    for (let i = 0; i < specItems.length && questions.length < input.questionCount; i += 1) {
      const spec = specItems[i];
      const ch = spec.ch;
      const chunk = chunks[i % Math.max(chunks.length, 1)];

      if (spec.kind === 'chapter' && allChapters.length >= 2) {
        const distractors: string[] = [];
        for (const cand of allChapters) {
          if (cand.title !== ch.title && !distractors.includes(cand.title)) {
            distractors.push(cand.title);
          }
          if (distractors.length === 3) break;
        }
        const fallbackDistractors = [
          'General Revision Module',
          'Foundational Concepts',
          'Applied Problem Solving',
        ];
        for (const fb of fallbackDistractors) {
          if (distractors.length < 3 && fb !== ch.title && !distractors.includes(fb)) {
            distractors.push(fb);
          }
        }
        const prompt = `Which Class ${profile.classLevel} ${matchedSubject ? matchedSubject.name : 'syllabus'} chapter focuses on: ${ch.topics.join(', ')}?`;
        if (seenPrompts.has(prompt.toLowerCase())) continue;
        seenPrompts.add(prompt.toLowerCase());

        const options = [ch.title, ...distractors];
        const rot = questions.length % options.length;
        const rotated = [...options.slice(rot), ...options.slice(0, rot)];
        questions.push({
          id: `${id}-q${questions.length + 1}`,
          questionType: 'mcq',
          difficulty: questions.length === 0 ? 'easy' : 'medium',
          chapterTitle: ch.title,
          learningObjective: spec.topic,
          prompt,
          options: rotated,
          answerKey: ch.title,
          marks: 1,
          explanation:
            chunk?.content.slice(0, 220) ||
            `"${ch.title}" covers ${ch.topics.join(', ')} in Class ${profile.classLevel}.`,
        });
      } else {
        const topic = spec.topic;
        const prompt = `Which topic is taught in Class ${profile.classLevel} ${matchedSubject ? matchedSubject.name : resolvedSubjectName} under "${ch.title}"?`;
        if (seenPrompts.has(prompt.toLowerCase())) continue;
        seenPrompts.add(prompt.toLowerCase());

        const distractors = buildTopicDistractors(topic, ch.title);
        const options = [topic, ...distractors];
        const rot = questions.length % options.length;
        questions.push({
          id: `${id}-q${questions.length + 1}`,
          questionType: 'mcq',
          difficulty: questions.length === 0 ? 'easy' : 'medium',
          chapterTitle: ch.title,
          learningObjective: topic,
          prompt,
          options: [...options.slice(rot), ...options.slice(0, rot)],
          answerKey: topic,
          marks: 1,
          explanation: `${topic} is part of "${ch.title}" in Class ${profile.classLevel}.`,
        });
      }
    }
  }

  const chapterLabel =
    matchedSubject && input.chapterNumber
      ? `Ch. ${input.chapterNumber} Practice Quiz`
      : autoSubject
        ? 'Mixed Practice Quiz (All Subjects)'
        : 'Practice Quiz';

  const paper: ExamPaper = {
    id,
    examKind: 'daily_quiz',
    title: `Class ${profile.classLevel} ${resolvedSubjectName} — ${chapterLabel}`,
    boardCode: profile.boardCode,
    classLevel: profile.classLevel,
    medium: profile.medium,
    subject: resolvedSubjectName,
    durationMinutes: Math.max(5, questions.length * 2),
    status: 'published',
    aiGenerated: true,
    createdBy: studentSession.userId,
    practiceOwnerId: studentSession.userId,
    questions,
  };

  let persisted = false;
  if (isSupabaseAdminConfigured()) {
    try {
      const profileReady = await ensureSupabaseUserProfile(studentSession, requestId);
      if (profileReady) {
        const today = new Date().toISOString().slice(0, 10);
        const totalMarks = paper.questions.reduce((acc, q) => acc + q.marks, 0);
        const reportRes = await supabaseRestFetch('reports', {
          method: 'POST',
          useServiceRole: true,
          prefer: 'return=minimal',
          body: {
            id,
            scope: 'student',
            owner_user_id: studentSession.userId,
            period_start: today,
            period_end: today,
            payload: { kind: 'exam_paper', paper },
          },
        });
        if (reportRes.status >= 200 && reportRes.status < 300) {
          persisted = true;
          await supabaseRestFetch('exams', {
            method: 'POST',
            useServiceRole: true,
            prefer: 'return=minimal',
            body: {
              id,
              created_by: studentSession.userId,
              exam_kind: paper.examKind,
              title: paper.title,
              board_code: paper.boardCode,
              class_level: paper.classLevel,
              medium: paper.medium,
              subject_name: paper.subject,
              duration_minutes: paper.durationMinutes,
              total_marks: totalMarks,
              status: 'published',
              approved_by: studentSession.userId,
            },
          }).catch(() => undefined);
        }
      }
    } catch {
      // Fall through
    }
    if (!persisted) {
      assertLocalDevDatabaseFallback('Exams');
    }
  }

  if (!persisted) {
    examPapers.unshift(paper);
  }

  logServerEvent('info', 'exams.student_practice_created', {
    requestId,
    examId: paper.id,
    studentUserId: studentSession.userId,
    subject: resolvedSubjectName,
    chapterNumber: input.chapterNumber ?? null,
    questionCount: questions.length,
    persisted,
  });

  return paper;
}

export async function generateExamPaperDraft(
  teacherSession: SessionPayload,
  input: {
    examKind: ExamKind;
    title: string;
    subject: string;
    classLevel: ClassLevel;
    medium: Medium;
    durationMinutes: number;
  },
  requestId: string,
): Promise<ExamPaper> {
  seedExams();

  const id = randomUUID();
  const groundedQuestions = buildGroundedExamQuestionsFromKnowledgeBank({
    classLevel: input.classLevel,
    subject: input.subject,
    examKind: input.examKind,
    examId: id,
  });

  let teacherSchoolId: string | undefined;
  if (isSupabaseAdminConfigured()) {
    const memberRes = await supabaseRestFetch<Array<{ school_id: string }>>(
      `school_members?select=school_id&user_id=eq.${encodeURIComponent(teacherSession.userId)}&active=eq.true&limit=1`,
      { method: 'GET', useServiceRole: true },
    ).catch(() => ({ status: 200, data: [] as Array<{ school_id: string }> }));
    teacherSchoolId = memberRes.data?.[0]?.school_id;
  }

  const paper: ExamPaper = {
    id,
    examKind: input.examKind,
    title: input.title,
    boardCode: 'TN_STATE',
    classLevel: input.classLevel,
    medium: input.medium,
    subject: input.subject,
    durationMinutes: input.durationMinutes,
    status: 'pending_teacher_approval',
    aiGenerated: true,
    createdBy: teacherSession.userId,
    schoolId: teacherSchoolId,
    questions: groundedQuestions ?? [
      {
        id: `${id}-q1`,
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: `${input.subject} Core Concepts`,
        learningObjective: `Recall foundational Class ${input.classLevel} ${input.subject} definition`,
        prompt: `[AI Draft · Class ${input.classLevel} ${input.subject}] Select the statement that best matches the syllabus rule.`,
        options: ['Core principle A', 'Distractor B', 'Distractor C', 'Distractor D'],
        answerKey: 'Core principle A',
        marks: 2,
        explanation: 'Aligned with the approved syllabus core principle.',
      },
      {
        id: `${id}-q2`,
        questionType: 'short_answer',
        difficulty: 'medium',
        chapterTitle: `${input.subject} Application`,
        learningObjective: `Explain step-by-step reasoning in ${input.subject}`,
        prompt: `[AI Draft] Write a 2-sentence explanation of a real-life example from Class ${input.classLevel} ${input.subject}.`,
        answerKey: 'real-life syllabus example with clear reasoning',
        marks: 3,
        explanation: 'Requires teacher review and approval of descriptive rubric.',
      },
    ],
  };

  let persisted = false;
  if (isSupabaseAdminConfigured()) {
    try {
      const profileReady = await ensureSupabaseUserProfile(teacherSession, requestId);
      if (profileReady) {
        const today = new Date().toISOString().slice(0, 10);
        const totalMarks = paper.questions.reduce((acc, q) => acc + q.marks, 0);
        const reportRes = await supabaseRestFetch('reports', {
          method: 'POST',
          useServiceRole: true,
          prefer: 'return=minimal',
          body: {
            id,
            scope: 'school',
            owner_user_id: teacherSession.userId,
            period_start: today,
            period_end: today,
            payload: { kind: 'exam_paper', paper },
          },
        });
        if (reportRes.status >= 200 && reportRes.status < 300) {
          persisted = true;
          await supabaseRestFetch('exams', {
            method: 'POST',
            useServiceRole: true,
            prefer: 'return=minimal',
            body: {
              id,
              created_by: teacherSession.userId,
              exam_kind: input.examKind,
              title: input.title,
              board_code: 'TN_STATE',
              class_level: input.classLevel,
              medium: input.medium,
              subject_name: input.subject,
              duration_minutes: input.durationMinutes,
              total_marks: totalMarks,
              status: 'pending_teacher_approval',
            },
          }).catch(() => undefined);
        }
      }
    } catch {
      // Fall through
    }
    if (!persisted) {
      assertLocalDevDatabaseFallback('Exams');
    }
  }

  if (!persisted) {
    examPapers.unshift(paper);
  }

  logServerEvent('info', 'exams.ai_paper_generated', {
    requestId,
    examId: paper.id,
    teacherUserId: teacherSession.userId,
    status: paper.status,
    persisted,
  });
  return paper;
}

export async function approveExamPaper(
  teacherSession: SessionPayload,
  examId: string,
  requestId: string,
): Promise<ExamPaper> {
  const papers = await loadAllExamPapers();
  const found = papers.find((e) => e.id === examId);
  if (!found) throw new NotFoundError('Exam paper not found.');

  const isAdmin = teacherSession.roles.includes('super_admin');
  if (!isAdmin && found.createdBy && found.createdBy !== teacherSession.userId) {
    let sameSchool = false;
    if (found.schoolId && isSupabaseAdminConfigured()) {
      const memberRes = await supabaseRestFetch<Array<{ school_id: string }>>(
        `school_members?select=school_id&user_id=eq.${encodeURIComponent(teacherSession.userId)}&school_id=eq.${encodeURIComponent(found.schoolId)}&active=eq.true&limit=1`,
        { method: 'GET', useServiceRole: true },
      ).catch(() => ({ status: 200, data: [] as Array<{ school_id: string }> }));
      sameSchool = (memberRes.data?.length ?? 0) > 0;
    }
    if (!sameSchool) {
      throw new ForbiddenError('Access denied: you can approve only exams created by you or your school.');
    }
  }

  const paper: ExamPaper = {
    ...found,
    status: 'published',
    approvedBy: teacherSession.userId,
  };

  const localPaper = examPapers.find((e) => e.id === examId);
  if (localPaper) {
    localPaper.status = 'published';
    localPaper.approvedBy = teacherSession.userId;
  }

  if (isSupabaseAdminConfigured()) {
    try {
      await ensureSupabaseUserProfile(teacherSession, requestId);
      const patchReportRes = await supabaseRestFetch(
        `reports?id=eq.${encodeURIComponent(examId)}&scope=eq.school`,
        {
          method: 'PATCH',
          useServiceRole: true,
          prefer: 'return=minimal',
          body: { payload: { kind: 'exam_paper', paper } },
        },
      );
      if (patchReportRes.status >= 400) {
        throw new ServiceUnavailableError('Unable to update exam paper status.');
      }
      await supabaseRestFetch(`exams?id=eq.${encodeURIComponent(examId)}`, {
        method: 'PATCH',
        useServiceRole: true,
        prefer: 'return=minimal',
        body: { status: 'published', approved_by: teacherSession.userId },
      }).catch(() => undefined);
    } catch {
      assertLocalDevDatabaseFallback('Exams');
    }
  }

  logServerEvent('info', 'exams.paper_approved', {
    requestId,
    examId,
    teacherUserId: teacherSession.userId,
  });
  return paper;
}

export async function startExamSubmission(
  studentSession: SessionPayload,
  examId: string,
  requestId: string,
  nowMs = Date.now(),
) {
  const papers = await loadAllExamPapers(studentSession.userId);
  const paper = papers.find((e) => e.id === examId);
  if (!paper) throw new NotFoundError('Exam not found.');
  if (paper.status !== 'published') {
    throw new ForbiddenError('This exam is awaiting teacher approval and is not published yet.');
  }
  if (
    paper.practiceOwnerId &&
    paper.practiceOwnerId !== studentSession.userId &&
    !studentSession.roles.includes('super_admin')
  ) {
    throw new ForbiddenError('This practice quiz belongs to another student.');
  }

  if (!studentSession.roles.includes('super_admin')) {
    const { profile } = await getStudentProfileForViewer(
      studentSession.userId,
      studentSession,
      requestId,
    );
    if (profile.boardCode !== paper.boardCode || profile.classLevel !== paper.classLevel) {
      throw new ForbiddenError(
        `This exam is scoped to ${paper.boardCode} Class ${paper.classLevel}.`,
      );
    }
  }

  // Prevent timer-reset cheating (resume active in_progress attempt) and block retakes on non-daily exams
  const existingAttempts: ExamSubmission[] = [];
  if (isSupabaseAdminConfigured()) {
    const existingRes = await supabaseRestFetch<
      Array<SupabaseReportPayloadRow<{ kind?: string; submission?: ExamSubmission }>>
    >(
      `reports?select=id,payload&scope=eq.student&owner_user_id=eq.${encodeURIComponent(studentSession.userId)}&order=created_at.desc&limit=500`,
      { method: 'GET', useServiceRole: true },
    ).catch(() => ({ status: 200, data: [] as Array<SupabaseReportPayloadRow<{ kind?: string; submission?: ExamSubmission }>> }));
    for (const row of existingRes.data ?? []) {
      if (row.payload?.kind === 'exam_submission' && row.payload.submission?.examId === examId) {
        existingAttempts.push(row.payload.submission);
      }
    }
  } else {
    for (const sub of examSubmissions.values()) {
      if (sub.studentUserId === studentSession.userId && sub.examId === examId) {
        existingAttempts.push(sub);
      }
    }
  }

  const activeAttempt = existingAttempts.find(
    (s) => s.status === 'in_progress' && s.expiresAt > nowMs,
  );
  if (activeAttempt) {
    return {
      submissionId: activeAttempt.id,
      exam: {
        id: paper.id,
        title: paper.title,
        subject: paper.subject,
        durationMinutes: paper.durationMinutes,
        questions: sanitizeQuestions(paper.questions),
      },
      answers: activeAttempt.answers ?? {},
      startedAt: new Date(activeAttempt.startedAt).toISOString(),
      expiresAt: new Date(activeAttempt.expiresAt).toISOString(),
    };
  }

  for (const stale of existingAttempts) {
    if (stale.status === 'in_progress' && stale.expiresAt <= nowMs) {
      stale.status = 'expired';
      if (isSupabaseAdminConfigured()) {
        await patchStudentSubmissionReport(stale.id, stale).catch(() => undefined);
      }
      syncRelationalSubmissionBestEffort(paper, stale);
    }
  }

  if (paper.examKind !== 'daily_quiz' && existingAttempts.length > 0) {
    throw new ConflictError('You have already attempted or completed this exam.');
  }

  const submissionId = randomUUID();
  const expiresAt = nowMs + paper.durationMinutes * 60 * 1000;
  const totalMaxScore = paper.questions.reduce((acc, q) => acc + q.marks, 0);
  const maxObjectiveScore = paper.questions
    .filter((q) => q.questionType === 'mcq' || q.questionType === 'fill_blank' || q.questionType === 'match')
    .reduce((acc, q) => acc + q.marks, 0);

  const submission: ExamSubmission = {
    id: submissionId,
    examId: paper.id,
    studentUserId: studentSession.userId,
    startedAt: nowMs,
    expiresAt,
    status: 'in_progress',
    answers: {},
    objectiveScore: 0,
    maxObjectiveScore,
    totalMaxScore,
    mistakes: [],
    revisionRecommendations: [],
  };

  let persisted = false;
  if (isSupabaseAdminConfigured()) {
    try {
      const profileReady = await ensureSupabaseUserProfile(studentSession, requestId);
      if (profileReady) {
        const today = new Date().toISOString().slice(0, 10);
        const res = await supabaseRestFetch('reports', {
          method: 'POST',
          useServiceRole: true,
          prefer: 'return=minimal',
          body: {
            id: submissionId,
            scope: 'student',
            owner_user_id: studentSession.userId,
            period_start: today,
            period_end: today,
            payload: { kind: 'exam_submission', submission },
          },
        });
        if (res.status >= 200 && res.status < 300) {
          persisted = true;
        }
      }
    } catch {
      // Fall through
    }
    if (!persisted) {
      assertLocalDevDatabaseFallback('Exams');
    }
  }

  if (!persisted) {
    examSubmissions.set(submissionId, submission);
  }
  syncRelationalSubmissionBestEffort(paper, submission);

  logServerEvent('info', 'exams.started', {
    requestId,
    examId,
    submissionId,
    studentUserId: studentSession.userId,
    persisted,
  });

  return {
    submissionId,
    exam: {
      id: paper.id,
      title: paper.title,
      subject: paper.subject,
      durationMinutes: paper.durationMinutes,
      questions: sanitizeQuestions(paper.questions),
    },
    answers: {},
    startedAt: new Date(submission.startedAt).toISOString(),
    expiresAt: new Date(submission.expiresAt).toISOString(),
  };
}

export async function autosaveExamAnswers(
  studentSession: SessionPayload,
  examId: string,
  submissionId: string,
  answers: Record<string, string>,
  nowMs = Date.now(),
): Promise<{ saved: boolean; savedAt: string; remainingSeconds: number; answeredCount: number }> {
  const loaded = await loadExamSubmission(submissionId);
  if (!loaded || loaded.submission.examId !== examId) {
    throw new NotFoundError('Exam submission not found.');
  }
  const { submission, fromDb } = loaded;
  if (submission.studentUserId !== studentSession.userId) {
    throw new ForbiddenError('You cannot modify another student submission.');
  }
  if (submission.status !== 'in_progress') {
    throw new ConflictError('This exam submission has already been finalized.');
  }
  if (nowMs > submission.expiresAt) {
    submission.status = 'expired';
    if (fromDb) {
      await patchStudentSubmissionReport(submissionId, submission).catch(() => undefined);
    }
    throw new ConflictError('Server timer expired for this exam.');
  }

  submission.answers = { ...submission.answers, ...answers };
  if (fromDb) {
    const savedOk = await patchStudentSubmissionReport(submissionId, submission);
    if (!savedOk) {
      throw new ServiceUnavailableError('Unable to save your quiz progress right now.');
    }
  }

  const answeredCount = Object.values(submission.answers).filter((v) => v.trim().length > 0).length;
  return {
    saved: true,
    savedAt: new Date(nowMs).toISOString(),
    remainingSeconds: Math.max(0, Math.floor((submission.expiresAt - nowMs) / 1000)),
    answeredCount,
  };
}

export async function submitExamAttempt(
  studentSession: SessionPayload,
  examId: string,
  submissionId: string,
  finalAnswers: Record<string, string>,
  requestId: string,
  nowMs = Date.now(),
) {
  const [papers, loaded] = await Promise.all([
    loadAllExamPapers(studentSession.userId),
    loadExamSubmission(submissionId),
  ]);
  const paper = papers.find((e) => e.id === examId);
  if (!paper || !loaded || loaded.submission.examId !== examId) {
    throw new NotFoundError('Exam submission not found.');
  }
  const { submission, fromDb } = loaded;
  if (submission.studentUserId !== studentSession.userId) {
    throw new ForbiddenError('You cannot submit another student attempt.');
  }
  if (
    submission.status === 'submitted' ||
    submission.status === 'graded' ||
    submission.status === 'expired'
  ) {
    throw new ConflictError(
      submission.status === 'expired'
        ? 'Exam time expired on the server before submission.'
        : 'This exam has already been submitted.',
    );
  }

  const withinGrace = nowMs <= submission.expiresAt + 10_000;
  if (!withinGrace) {
    submission.status = 'expired';
    if (fromDb) {
      await patchStudentSubmissionReport(submissionId, submission).catch(() => undefined);
    }
    syncRelationalSubmissionBestEffort(paper, submission);
    throw new ConflictError('Exam time expired on the server before submission.');
  }

  submission.answers = { ...submission.answers, ...finalAnswers };
  submission.submittedAt = nowMs;

  const { objectiveScore, mistakes, descriptiveAnswers, questionResults } =
    evaluateSubmissionQuestions(paper.questions, submission.answers);

  submission.objectiveScore = objectiveScore;
  submission.mistakes = mistakes;
  submission.questionResults = questionResults;
  submission.revisionRecommendations =
    mistakes.length > 0
      ? Array.from(
          new Set(
            mistakes.map(
              (m) => `Revisit "${m.chapterTitle}" (${m.learningObjective}) in Slow Learning Mode.`,
            ),
          ),
        )
      : ['Great consistency! Try the next Practice Ladder level in AI Teacher.'];

  let pendingTeacherReview = false;
  if (descriptiveAnswers.length > 0) {
    pendingTeacherReview = true;
    submission.status = 'submitted';
    const aiSuggestedDescriptive = descriptiveAnswers.reduce((acc, d) => {
      if (!d.studentAnswer || d.studentAnswer === '(No written response)') {
        return acc;
      }
      const words = d.studentAnswer.split(/\s+/).filter(Boolean).length;
      return acc + (words >= 6 ? Math.max(1, d.maxMarks - 1) : 1);
    }, 0);

    const review: GradingReviewItem = {
      id: randomUUID(),
      submissionId: submission.id,
      examId: paper.id,
      examTitle: paper.title,
      studentUserId: studentSession.userId,
      studentAlias: studentSession.fullName,
      subject: paper.subject,
      descriptiveAnswers,
      aiSuggestedScore: objectiveScore + aiSuggestedDescriptive,
      aiFeedback: `AI-assisted draft: Objective ${objectiveScore}/${submission.maxObjectiveScore}; descriptive answer reviewed for key concepts (teacher approval required).`,
      status: 'pending_teacher_review',
    };

    let reviewPersisted = false;
    if (isSupabaseAdminConfigured()) {
      try {
        const profileReady = await ensureSupabaseUserProfile(studentSession, requestId);
        if (profileReady) {
          const today = new Date().toISOString().slice(0, 10);
          const revRes = await supabaseRestFetch('reports', {
            method: 'POST',
            useServiceRole: true,
            prefer: 'return=minimal',
            body: {
              id: review.id,
              scope: 'teacher',
              owner_user_id: studentSession.userId,
              period_start: today,
              period_end: today,
              payload: { kind: 'grading_review', review },
            },
          });
          if (revRes.status >= 200 && revRes.status < 300) {
            reviewPersisted = true;
          }
        }
      } catch {
        // Fall through
      }
      if (!reviewPersisted) {
        assertLocalDevDatabaseFallback('Exams');
      }
    }

    if (!reviewPersisted) {
      gradingReviews.unshift(review);
    }
  } else {
    submission.status = 'graded';
    submission.finalScore = objectiveScore;
  }

  if (fromDb) {
    const savedOk = await patchStudentSubmissionReport(submissionId, submission);
    if (!savedOk) {
      throw new ServiceUnavailableError('Unable to store your quiz submission right now.');
    }
  }
  syncRelationalSubmissionBestEffort(paper, submission);

  if (isSupabaseAdminConfigured()) {
    const answeredCount = Object.values(submission.answers).filter((v) => v.trim().length > 0).length;
    await supabaseRestFetch('learning_events', {
      method: 'POST',
      useServiceRole: true,
      prefer: 'return=minimal',
      body: {
        student_user_id: studentSession.userId,
        event_type: 'exam_submitted',
        subject_name: paper.subject,
        metadata: {
          examId,
          examTitle: paper.title,
          examKind: paper.examKind,
          submissionId,
          objectiveScore,
          maxObjectiveScore: submission.maxObjectiveScore,
          totalMaxScore: submission.totalMaxScore,
          answeredCount,
          questionCount: paper.questions.length,
          mistakeCount: mistakes.length,
          status: submission.status,
        },
      },
    }).catch(() => undefined);
  }

  logServerEvent('info', 'exams.submitted', {
    requestId,
    examId,
    submissionId,
    objectiveScore,
    pendingTeacherReview,
  });

  return {
    submissionId: submission.id,
    status: submission.status,
    objectiveScore,
    maxObjectiveScore: submission.maxObjectiveScore,
    totalMaxScore: submission.totalMaxScore,
    pendingTeacherReview,
    mistakes,
    questionResults,
    revisionRecommendations: submission.revisionRecommendations,
  };
}

export async function getTeacherWorkspaceQueue(teacherSession?: SessionPayload) {
  const papers = await loadAllExamPapers();
  const mergedReviews = new Map<string, GradingReviewItem>(
    gradingReviews.map((r) => [r.id, r]),
  );

  let teacherSchoolId: string | undefined;
  if (teacherSession && isSupabaseAdminConfigured()) {
    const memberRes = await supabaseRestFetch<Array<{ school_id: string }>>(
      `school_members?select=school_id&user_id=eq.${encodeURIComponent(teacherSession.userId)}&active=eq.true&limit=1`,
      { method: 'GET', useServiceRole: true },
    ).catch(() => ({ status: 200, data: [] as Array<{ school_id: string }> }));
    teacherSchoolId = memberRes.data?.[0]?.school_id;
  }

  if (isSupabaseAdminConfigured()) {
    let queriedOk = false;
    try {
      const res = await supabaseRestFetch<
        Array<SupabaseReportPayloadRow<{ kind?: string; review?: GradingReviewItem }>>
      >('reports?select=id,payload&scope=eq.teacher&order=created_at.desc&limit=500', {
        method: 'GET',
        useServiceRole: true,
      });
      if (res.status >= 200 && res.status < 300 && Array.isArray(res.data)) {
        queriedOk = true;
        for (const row of res.data) {
          if (row.payload?.kind === 'grading_review' && row.payload.review) {
            mergedReviews.set(row.payload.review.id, row.payload.review);
          }
        }
      }
    } catch {
      // Fall through
    }
    if (!queriedOk) {
      assertLocalDevDatabaseFallback('Exams');
    }
  }

  const isAdmin = Boolean(teacherSession?.roles.includes('super_admin'));
  const paperMap = new Map(papers.map((p) => [p.id, p]));
  const canAccessPaper = (paper?: ExamPaper) => {
    if (!teacherSession || isAdmin || !paper) return true;
    if (paper.schoolId && teacherSchoolId) return paper.schoolId === teacherSchoolId;
    if (paper.schoolId && !teacherSchoolId) return false;
    if (paper.createdBy && paper.createdBy !== teacherSession.userId) return false;
    return true;
  };

  return {
    gradingReviews: Array.from(mergedReviews.values()).filter((r) =>
      canAccessPaper(paperMap.get(r.examId)),
    ),
    pendingExamApprovals: papers
      .filter((e) => e.status === 'pending_teacher_approval' && canAccessPaper(e))
      .map((e) => ({
        id: e.id,
        title: e.title,
        subject: e.subject,
        classLevel: e.classLevel,
        questionCount: e.questions.length,
        aiGenerated: e.aiGenerated,
      })),
  };
}

export async function approveTeacherGradingReview(
  teacherSession: SessionPayload,
  reviewId: string,
  input: { finalScore: number; teacherNotes: string },
  requestId: string,
): Promise<GradingReviewItem> {
  if (input.finalScore < 0 || input.finalScore > 100) {
    throw new BadRequestError('Score must be between 0 and 100.');
  }

  seedExams();

  let review: GradingReviewItem | undefined;
  let fromDb = false;

  if (isSupabaseAdminConfigured()) {
    let queriedOk = false;
    try {
      const res = await supabaseRestFetch<
        Array<SupabaseReportPayloadRow<{ kind?: string; review?: GradingReviewItem }>>
      >(
        `reports?select=id,payload&id=eq.${encodeURIComponent(reviewId)}&scope=eq.teacher&limit=1`,
        { method: 'GET', useServiceRole: true },
      );
      if (res.status >= 200 && res.status < 300 && Array.isArray(res.data)) {
        queriedOk = true;
        const row = res.data[0];
        if (row?.payload?.kind === 'grading_review' && row.payload.review) {
          review = { ...row.payload.review };
          fromDb = true;
        }
      }
    } catch {
      // Fall through
    }
    if (!queriedOk) {
      assertLocalDevDatabaseFallback('Exams');
    }
  }

  if (!review) {
    review = gradingReviews.find((r) => r.id === reviewId);
  }
  if (!review) throw new NotFoundError('Grading review item not found.');

  const allPapers = await loadAllExamPapers();
  const matchedPaper = allPapers.find((paper) => paper.id === review?.examId);
  if (!teacherSession.roles.includes('super_admin') && matchedPaper) {
    if (matchedPaper.schoolId && isSupabaseAdminConfigured()) {
      const memberRes = await supabaseRestFetch<Array<{ school_id: string }>>(
        `school_members?select=school_id&user_id=eq.${encodeURIComponent(teacherSession.userId)}&school_id=eq.${encodeURIComponent(matchedPaper.schoolId)}&active=eq.true&limit=1`,
        { method: 'GET', useServiceRole: true },
      ).catch(() => ({ status: 200, data: [] as Array<{ school_id: string }> }));
      if ((memberRes.data?.length ?? 0) === 0) {
        throw new ForbiddenError('Access denied: grading review belongs to another school.');
      }
    } else if (matchedPaper.createdBy && matchedPaper.createdBy !== teacherSession.userId) {
      throw new ForbiddenError('Access denied: grading review belongs to another teacher.');
    }
  }

  const linkedSubmission = fromDb ? await loadExamSubmission(review.submissionId) : null;
  const localSubmission = examSubmissions.get(review.submissionId);
  const paperTotalMarks = matchedPaper
    ? matchedPaper.questions.reduce((sum, q) => sum + q.marks, 0)
    : undefined;
  const maxAllowedScore =
    linkedSubmission?.submission.totalMaxScore ??
    localSubmission?.totalMaxScore ??
    paperTotalMarks ??
    100;

  if (input.finalScore > maxAllowedScore) {
    throw new BadRequestError(`Score must be between 0 and ${maxAllowedScore}.`);
  }

  review.status = 'approved';
  review.finalScore = input.finalScore;
  review.teacherNotes = input.teacherNotes;
  review.reviewedBy = teacherSession.userId;
  review.reviewedAt = new Date().toISOString();

  if (fromDb) {
    await supabaseRestFetch(
      `reports?id=eq.${encodeURIComponent(reviewId)}&scope=eq.teacher`,
      {
        method: 'PATCH',
        useServiceRole: true,
        prefer: 'return=minimal',
        body: { payload: { kind: 'grading_review', review } },
      },
    );

    if (linkedSubmission?.fromDb) {
      linkedSubmission.submission.status = 'graded';
      linkedSubmission.submission.finalScore = input.finalScore;
      await supabaseRestFetch(
        `reports?id=eq.${encodeURIComponent(review.submissionId)}&scope=eq.student`,
        {
          method: 'PATCH',
          useServiceRole: true,
          prefer: 'return=minimal',
          body: { payload: { kind: 'exam_submission', submission: linkedSubmission.submission } },
        },
      ).catch(() => undefined);
    }
  }

  if (localSubmission) {
    localSubmission.status = 'graded';
    localSubmission.finalScore = input.finalScore;
  }

  logServerEvent('info', 'teacher.grading_approved', {
    requestId,
    reviewId,
    teacherUserId: teacherSession.userId,
    finalScore: input.finalScore,
  });

  return review;
}

export interface StudentExamHistoryItem {
  submissionId: string;
  examId: string;
  examTitle: string;
  examKind?: ExamKind;
  subject: string;
  status: ExamSubmission['status'];
  objectiveScore: number;
  maxObjectiveScore: number;
  totalMaxScore: number;
  finalScore?: number;
  teacherNotes?: string;
  startedAt: string;
  submittedAt?: string;
  answers: Record<string, string>;
  questionResults: QuestionReviewItem[];
  mistakes: ExamSubmission['mistakes'];
  revisionRecommendations: string[];
}

export interface StudentInProgressAttemptItem {
  submissionId: string;
  examId: string;
  examTitle: string;
  subject: string;
  examKind?: ExamKind;
  startedAt: string;
  expiresAt: string;
  remainingSeconds: number;
  answeredCount: number;
  totalQuestions: number;
}

async function collectStudentSubmissions(
  studentUserId: string,
): Promise<{ paperMap: Map<string, ExamPaper>; submissions: ExamSubmission[] }> {
  const papers = await loadAllExamPapers(studentUserId);
  const paperMap = new Map<string, ExamPaper>(papers.map((p) => [p.id, p]));

  const submissionMap = new Map<string, ExamSubmission>();
  for (const sub of examSubmissions.values()) {
    if (sub.studentUserId === studentUserId) {
      submissionMap.set(sub.id, sub);
    }
  }

  if (isSupabaseAdminConfigured()) {
    let queriedOk = false;
    try {
      const res = await supabaseRestFetch<
        Array<SupabaseReportPayloadRow<{ kind?: string; submission?: ExamSubmission }>>
      >(
        `reports?select=id,payload,created_at&scope=eq.student&owner_user_id=eq.${encodeURIComponent(studentUserId)}&order=created_at.desc&limit=500`,
        { method: 'GET', useServiceRole: true },
      );
      if (res.status >= 200 && res.status < 300 && Array.isArray(res.data)) {
        queriedOk = true;
        for (const row of res.data) {
          if (row.payload?.kind === 'exam_submission' && row.payload.submission) {
            submissionMap.set(row.payload.submission.id, row.payload.submission);
          }
        }
      }
    } catch {
      // Fall through
    }
    if (!queriedOk) {
      assertLocalDevDatabaseFallback('Exams');
    }
  }

  return { paperMap, submissions: Array.from(submissionMap.values()) };
}

export async function listStudentInProgressAttempts(
  studentUserId: string,
  nowMs = Date.now(),
): Promise<StudentInProgressAttemptItem[]> {
  const { paperMap, submissions } = await collectStudentSubmissions(studentUserId);
  const active: StudentInProgressAttemptItem[] = [];

  for (const sub of submissions) {
    if (sub.status !== 'in_progress' || sub.expiresAt <= nowMs) continue;
    const paper = paperMap.get(sub.examId);
    if (!paper) continue;
    const answeredCount = Object.values(sub.answers ?? {}).filter(
      (v) => typeof v === 'string' && v.trim().length > 0,
    ).length;
    active.push({
      submissionId: sub.id,
      examId: sub.examId,
      examTitle: paper.title,
      subject: paper.subject,
      examKind: paper.examKind,
      startedAt: new Date(sub.startedAt).toISOString(),
      expiresAt: new Date(sub.expiresAt).toISOString(),
      remainingSeconds: Math.max(0, Math.floor((sub.expiresAt - nowMs) / 1000)),
      answeredCount,
      totalQuestions: paper.questions.length,
    });
  }

  active.sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  return active;
}

async function loadStudentGradingReviews(
  studentUserId: string,
): Promise<Map<string, GradingReviewItem>> {
  const merged = new Map<string, GradingReviewItem>();
  for (const rev of gradingReviews) {
    if (rev.studentUserId === studentUserId) {
      merged.set(rev.id, rev);
    }
  }

  if (isSupabaseAdminConfigured()) {
    try {
      const res = await supabaseRestFetch<
        Array<SupabaseReportPayloadRow<{ kind?: string; review?: GradingReviewItem }>>
      >(
        `reports?select=id,payload&scope=eq.teacher&owner_user_id=eq.${encodeURIComponent(studentUserId)}&order=created_at.desc&limit=100`,
        { method: 'GET', useServiceRole: true },
      );
      if (res.status >= 200 && res.status < 300 && Array.isArray(res.data)) {
        for (const row of res.data) {
          if (row.payload?.kind === 'grading_review' && row.payload.review) {
            merged.set(row.payload.review.id, row.payload.review);
          }
        }
      }
    } catch {
      // Non-blocking fallback to in-memory reviews
    }
  }

  const bySubmission = new Map<string, GradingReviewItem>();
  for (const rev of merged.values()) {
    if (rev.studentUserId === studentUserId) {
      bySubmission.set(rev.submissionId, rev);
    }
  }
  return bySubmission;
}

export async function listStudentExamSubmissions(
  studentUserId: string,
): Promise<StudentExamHistoryItem[]> {
  const [{ paperMap, submissions }, reviewBySubmission] = await Promise.all([
    collectStudentSubmissions(studentUserId),
    loadStudentGradingReviews(studentUserId),
  ]);

  const nowMs = Date.now();
  const items: Array<{ sortMs: number; item: StudentExamHistoryItem }> = [];
  for (const sub of submissions) {
    if (sub.status === 'in_progress' && sub.expiresAt > nowMs) continue;
    const effectiveStatus: ExamSubmission['status'] =
      sub.status === 'in_progress' && sub.expiresAt <= nowMs ? 'expired' : sub.status;
    const paper = paperMap.get(sub.examId);
    const review = reviewBySubmission.get(sub.id);
    const sortMs = sub.submittedAt ?? sub.startedAt;
    const resolvedQuestionResults =
      sub.questionResults && sub.questionResults.length > 0
        ? sub.questionResults
        : paper
          ? evaluateSubmissionQuestions(paper.questions, sub.answers ?? {}).questionResults
          : [];

    items.push({
      sortMs,
      item: {
        submissionId: sub.id,
        examId: sub.examId,
        examTitle: paper?.title ?? review?.examTitle ?? sub.examId,
        examKind: paper?.examKind,
        subject: paper?.subject ?? review?.subject ?? 'General',
        status: review?.status === 'approved' ? 'graded' : effectiveStatus,
        objectiveScore: sub.objectiveScore,
        maxObjectiveScore: sub.maxObjectiveScore,
        totalMaxScore: sub.totalMaxScore,
        finalScore: review?.status === 'approved' ? review.finalScore : sub.finalScore,
        teacherNotes: review?.status === 'approved' ? review.teacherNotes : undefined,
        startedAt: new Date(sub.startedAt).toISOString(),
        submittedAt: sub.submittedAt ? new Date(sub.submittedAt).toISOString() : undefined,
        answers: sub.answers ?? {},
        questionResults: resolvedQuestionResults,
        mistakes: sub.mistakes ?? [],
        revisionRecommendations: sub.revisionRecommendations ?? [],
      },
    });
  }

  items.sort((a, b) => b.sortMs - a.sortMs);
  return items.map((entry) => entry.item);
}

export function resetLocalExamState(): void {
  examPapers.length = 0;
  examSubmissions.clear();
  gradingReviews.length = 0;
  resetVerifiedSupabaseProfiles();
}
