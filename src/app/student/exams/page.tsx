'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Clock3, Lock, Play, RotateCcw, Save, Sparkles, XCircle } from 'lucide-react';
import type { UserRole } from '@/types/domain';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Card';
import { Alert } from '@/components/ui/Feedback';
import { SelectField, TextareaField, TextField } from '@/components/ui/Input';
import { ProgressBar } from '@/components/ui/Progress';

interface ExamSummary {
  id: string;
  examKind: 'daily_quiz' | 'weekly_test' | 'monthly_test' | 'model_exam';
  title: string;
  classLevel?: string;
  subject: string;
  durationMinutes: number;
  practiceOwnerId?: string;
  questionCount: number;
  totalMarks: number;
}

interface ActiveQuestion {
  id: string;
  questionType: 'mcq' | 'fill_blank' | 'match' | 'short_answer' | 'long_answer';
  difficulty: 'easy' | 'medium' | 'advanced';
  chapterTitle: string;
  learningObjective: string;
  prompt: string;
  options?: string[];
  marks: number;
}

interface ActiveAttempt {
  submissionId: string;
  exam: {
    id: string;
    title: string;
    subject: string;
    durationMinutes: number;
    questions: ActiveQuestion[];
  };
  expiresAtMs: number;
}

interface QuestionReviewItem {
  questionId: string;
  questionType: 'mcq' | 'fill_blank' | 'match' | 'short_answer' | 'long_answer';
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

interface SubmissionSummary {
  submissionId?: string;
  objectiveScore: number;
  maxObjectiveScore: number;
  totalMaxScore: number;
  pendingTeacherReview: boolean;
  mistakes: Array<{
    questionId: string;
    chapterTitle: string;
    learningObjective: string;
    explanation: string;
  }>;
  questionResults?: QuestionReviewItem[];
  revisionRecommendations: string[];
}

interface ExamHistoryEntry {
  submissionId: string;
  examId: string;
  examTitle: string;
  examKind?: 'daily_quiz' | 'weekly_test' | 'monthly_test' | 'model_exam';
  subject: string;
  status: 'in_progress' | 'submitted' | 'graded' | 'expired';
  objectiveScore: number;
  maxObjectiveScore: number;
  totalMaxScore: number;
  finalScore?: number;
  teacherNotes?: string;
  startedAt: string;
  submittedAt?: string;
  answers?: Record<string, string>;
  questionResults?: QuestionReviewItem[];
  mistakes?: Array<{
    questionId: string;
    chapterTitle: string;
    learningObjective: string;
    explanation: string;
  }>;
  revisionRecommendations?: string[];
}

interface InProgressAttemptEntry {
  submissionId: string;
  examId: string;
  examTitle: string;
  subject: string;
  examKind?: 'daily_quiz' | 'weekly_test' | 'monthly_test' | 'model_exam';
  startedAt: string;
  expiresAt: string;
  remainingSeconds: number;
  answeredCount: number;
  totalQuestions: number;
}

function QuestionReviewList({
  items,
  subject,
}: {
  items: QuestionReviewItem[];
  subject: string;
}) {
  if (items.length === 0) return null;
  return (
    <ul className="space-y-2.5">
      {items.map((item, idx) => (
        <li
          key={item.questionId}
          className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[var(--text)]">
              Q{idx + 1} · {item.chapterTitle}
            </span>
            {item.isCorrect === true ? (
              <Badge tone="success">
                <CheckCircle2 size={12} aria-hidden="true" /> Correct ({item.marksAwarded ?? item.maxMarks}/{item.maxMarks})
              </Badge>
            ) : item.isCorrect === false ? (
              <Badge tone="danger">
                <XCircle size={12} aria-hidden="true" /> Needs review (0/{item.maxMarks})
              </Badge>
            ) : (
              <Badge tone="warning">Teacher review ({item.maxMarks} marks)</Badge>
            )}
          </div>
          <p className="mt-1.5 font-semibold text-[var(--text)]">{item.prompt}</p>
          <p className="mt-1 text-[var(--muted)]">
            <strong>Your answer:</strong> {item.studentAnswer}
          </p>
          {item.isCorrect === false ? (
            <p className="mt-0.5 text-[var(--green)]">
              <strong>Correct answer:</strong> {item.correctAnswer}
            </p>
          ) : null}
          <p className="mt-1 text-[var(--muted)]">{item.explanation}</p>
          <Link
            href={`/student/ai-teacher?subject=${encodeURIComponent(subject === 'All Subjects' ? 'auto' : subject)}&chapter=${encodeURIComponent(item.chapterTitle)}`}
            className="mt-2 inline-flex text-[11px] font-bold text-[var(--blue)] hover:underline"
          >
            Revise with AI Teacher →
          </Link>
        </li>
      ))}
    </ul>
  );
}

interface EligibleSubjectForQuiz {
  id: string;
  name: string;
  chapters: Array<{ id: string; number: number; title: string }>;
}

export default function PracticeExamsPage() {
  const [authLoading, setAuthLoading] = useState(true);
  const [isStudentAuthenticated, setIsStudentAuthenticated] = useState(false);
  const [sessionCheckError, setSessionCheckError] = useState<string | null>(null);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState<ActiveAttempt | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const answersRef = useRef<Record<string, string>>({});
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [autosaveStatus, setAutosaveStatus] = useState<string | null>(null);
  const [result, setResult] = useState<SubmissionSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submittingRef = useRef(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<string>('All');
  const [selectedKind, setSelectedKind] = useState<string>('all');
  const [history, setHistory] = useState<ExamHistoryEntry[]>([]);
  const [inProgress, setInProgress] = useState<InProgressAttemptEntry[]>([]);
  const [listNowMs, setListNowMs] = useState(() => Date.now());
  const [expandedSubmissionId, setExpandedSubmissionId] = useState<string | null>(null);

  const [eligibleSubjects, setEligibleSubjects] = useState<EligibleSubjectForQuiz[]>([]);
  const [practiceSubject, setPracticeSubject] = useState('auto');
  const [practiceChapter, setPracticeChapter] = useState('');
  const [practiceCount, setPracticeCount] = useState('4');
  const [practiceBusy, setPracticeBusy] = useState(false);
  const autoStartedExamRef = useRef(false);
  const skipNextAutosaveRef = useRef(true);

  function updateAnswer(questionId: string, value: string) {
    const next = { ...answersRef.current, [questionId]: value };
    answersRef.current = next;
    setAnswers(next);
  }

  async function loadExams(silent = false) {
    if (!silent) {
      setLoading(true);
    }
    setSessionCheckError(null);
    let authed = false;
    try {
      const sessionRes = await fetch('/api/v1/auth/session', { cache: 'no-store' });
      if (!sessionRes.ok) {
        setSessionCheckError('Unable to verify your student session right now.');
        return;
      }
      const sessionJson = (await sessionRes.json()) as {
        ok?: boolean;
        data?: {
          authenticated: boolean;
          user: { fullName: string; roles: UserRole[] } | null;
        };
      };
      const user = sessionJson.data?.user;
      if (!sessionJson.data?.authenticated || !user || !user.roles.includes('student')) {
        setIsStudentAuthenticated(false);
        return;
      }
      authed = true;
      setIsStudentAuthenticated(true);
      setAuthLoading(false);

      const [examsRes, histRes, eligRes] = await Promise.all([
        fetch('/api/v1/exams', { cache: 'no-store' }),
        fetch('/api/v1/exams/submissions', { cache: 'no-store' }),
        fetch('/api/v1/curriculum/eligible', { cache: 'no-store' }),
      ]);
      const json = (await examsRes.json()) as {
        ok: boolean;
        data?: { exams: ExamSummary[] };
        error?: { message?: string };
      };
      const warnings: string[] = [];
      if (examsRes.ok && json.ok && json.data) {
        setExams(json.data.exams);
      } else {
        warnings.push(json.error?.message || 'Unable to load available exams.');
      }
      if (histRes.ok) {
        const histJson = (await histRes.json()) as {
          ok: boolean;
          data?: {
            submissions: ExamHistoryEntry[];
            inProgressAttempts?: InProgressAttemptEntry[];
          };
        };
        if (histJson.ok && histJson.data) {
          setHistory(histJson.data.submissions);
          setInProgress(histJson.data.inProgressAttempts ?? []);
          setListNowMs(Date.now());
        }
      } else {
        warnings.push('Unable to load your saved quiz history.');
      }
      if (eligRes.ok) {
        const eligJson = (await eligRes.json()) as {
          ok: boolean;
          data?: { subjects: EligibleSubjectForQuiz[] };
        };
        if (eligJson.ok && Array.isArray(eligJson.data?.subjects)) {
          setEligibleSubjects(eligJson.data.subjects);
        }
      } else {
        warnings.push('Unable to load eligible subjects for custom practice quizzes.');
      }
      if (warnings.length > 0) {
        setError(warnings.join(' '));
      }
    } catch {
      if (!authed) {
        setSessionCheckError('Network error while checking your student session.');
      } else {
        setError('Unable to load available exams.');
      }
    } finally {
      setAuthLoading(false);
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadExams();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || loading || !isStudentAuthenticated) return;
    const params = new URLSearchParams(window.location.search);
    const reqSubject = params.get('subject')?.trim();
    const reqExamId = params.get('examId')?.trim();
    if (reqSubject) {
      const reqLower = reqSubject.toLowerCase();
      if (reqLower === 'auto' || reqLower === 'all' || reqLower === 'all subjects') {
        setSelectedSubject('All');
        setPracticeSubject('auto');
      } else {
        const matchedExamSubject = exams.find(
          (e) => e.subject.toLowerCase() === reqLower,
        )?.subject;
        const matchedEligible = eligibleSubjects.find(
          (s) => s.name.toLowerCase() === reqLower,
        )?.name;
        if (matchedExamSubject) {
          setSelectedSubject(matchedExamSubject);
        } else if (matchedEligible) {
          setSelectedSubject(matchedEligible);
        }
        setPracticeSubject(matchedEligible ?? 'auto');
      }
    }
    if (reqExamId && !autoStartedExamRef.current && !attempt) {
      autoStartedExamRef.current = true;
      void startExam(reqExamId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, isStudentAuthenticated]);

  useEffect(() => {
    if (attempt || inProgress.length === 0) return;
    const interval = setInterval(() => {
      const now = Date.now();
      setListNowMs(now);
      const anyExpired = inProgress.some((item) => new Date(item.expiresAt).getTime() <= now);
      if (anyExpired) {
        void loadExams(true);
      }
    }, 15000);
    return () => clearInterval(interval);
  }, [attempt, inProgress]);

  useEffect(() => {
    if (!attempt || result) return;
    let autoSubmitted = false;
    const interval = setInterval(() => {
      const left = Math.max(0, Math.floor((attempt.expiresAtMs - Date.now()) / 1000));
      setRemainingSeconds(left);
      if (left === 0 && !autoSubmitted) {
        autoSubmitted = true;
        void handleSubmit();
      }
    }, 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, result]);

  useEffect(() => {
    if (!attempt || result) return;
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = setTimeout(() => {
      autosaveTimerRef.current = null;
      void handleAutosave(true);
    }, 1200);
    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, attempt, result]);

  async function startExam(examId: string) {
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/exams/${examId}/start`, { method: 'POST' });
      const json = (await res.json()) as {
        ok: boolean;
        data?: {
          submissionId: string;
          exam: ActiveAttempt['exam'];
          answers?: Record<string, string>;
          expiresAt: string;
        };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setError(json.error?.message || 'Unable to start exam.');
        setBusy(false);
        return;
      }
      const expiresAtMs = new Date(json.data.expiresAt).getTime();
      const restoredAnswers = json.data.answers ?? {};
      const restoredCount = Object.values(restoredAnswers).filter((v) => v.trim().length > 0).length;
      skipNextAutosaveRef.current = true;
      answersRef.current = restoredAnswers;
      setAttempt({
        submissionId: json.data.submissionId,
        exam: json.data.exam,
        expiresAtMs,
      });
      setAnswers(restoredAnswers);
      setRemainingSeconds(Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000)));
      setAutosaveStatus(
        restoredCount > 0
          ? `Resumed ${restoredCount} saved answer(s) from your account`
          : 'Timer started on server · Answers auto-save to your account',
      );
    } catch {
      setError('Network error while starting exam.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAutosave(silent = false) {
    if (!attempt || result || submittingRef.current) return;
    if (!silent) {
      setAutosaveStatus('Saving your quiz answers...');
    }
    try {
      const res = await fetch(`/api/v1/exams/${attempt.exam.id}/autosave`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submissionId: attempt.submissionId, answers: answersRef.current }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { savedAt: string; answeredCount?: number };
        error?: { message?: string };
      };
      if (res.ok && json.ok) {
        setAutosaveStatus(`Saved to your account at ${new Date().toLocaleTimeString()}`);
      } else if (!silent) {
        setError(json.error?.message || 'Autosave failed.');
      }
    } catch {
      if (!silent) {
        setError('Network error during autosave.');
      }
    }
  }

  async function handleExitPreview() {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (attempt && !result && Object.keys(answersRef.current).length > 0) {
      await handleAutosave(true);
    }
    setAttempt(null);
    setResult(null);
    answersRef.current = {};
    setAnswers({});
    void loadExams(true);
  }

  async function handleSubmit() {
    if (!attempt || submittingRef.current || result) return;
    submittingRef.current = true;
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/exams/${attempt.exam.id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submissionId: attempt.submissionId, answers: answersRef.current }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: SubmissionSummary;
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setError(json.error?.message || 'Unable to submit exam.');
        if (res.status === 409) {
          setAttempt(null);
          void loadExams(true);
        }
      } else {
        setResult(json.data);
        setInProgress((prev) => prev.filter((p) => p.submissionId !== attempt.submissionId));
        void loadExams(true);
      }
    } catch {
      setError('Network error while submitting exam.');
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  async function handleGeneratePracticeQuiz() {
    const chosenSubject = practiceSubject || 'auto';
    setError(null);
    setPracticeBusy(true);
    try {
      const payload: {
        subject: string;
        chapterNumber?: number;
        questionCount: number;
      } = {
        subject: chosenSubject,
        questionCount: Number(practiceCount) || 4,
      };
      if (chosenSubject !== 'auto' && practiceChapter) {
        payload.chapterNumber = Number(practiceChapter);
      }
      const res = await fetch('/api/v1/exams/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { exam: ExamSummary };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setError(json.error?.message || 'Unable to create custom practice quiz.');
        return;
      }
      await loadExams(true);
      await startExam(json.data.exam.id);
    } catch {
      setError('Network error while generating custom practice quiz.');
    } finally {
      setPracticeBusy(false);
    }
  }

  const minutesLeft = Math.floor(remainingSeconds / 60);
  const secondsPart = String(remainingSeconds % 60).padStart(2, '0');
  const subjectOptions = ['All', ...Array.from(new Set(exams.map((e) => e.subject)))];
  const kindOptions = [
    { id: 'all', label: 'All Types' },
    { id: 'daily_quiz', label: 'Daily Quiz' },
    { id: 'weekly_test', label: 'Weekly Test' },
    { id: 'monthly_test', label: 'Monthly Test' },
    { id: 'model_exam', label: 'Model Exam' },
  ];
  const activePracticeSubjectObj = eligibleSubjects.find((s) => s.name === practiceSubject);
  const filteredExams = exams.filter(
    (exam) =>
      (selectedSubject.toLowerCase() === 'all' ||
        exam.subject.toLowerCase() === selectedSubject.toLowerCase()) &&
      (selectedKind === 'all' || exam.examKind === selectedKind),
  );
  const liveInProgress = inProgress.filter(
    (item) => new Date(item.expiresAt).getTime() > listNowMs,
  );

  if (authLoading) {
    return (
      <div className="py-10">
        <Panel title="Checking student session">
          <p className="text-sm text-[var(--muted)]">
            Verifying your student login and loading your enrolled grade exams...
          </p>
        </Panel>
      </div>
    );
  }

  if (sessionCheckError) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <Panel title="Connection Notice">
          <div className="space-y-4">
            <Alert tone="danger" title="Session verification error">
              {sessionCheckError}
            </Alert>
            <Button onClick={() => void loadExams()}>Retry</Button>
          </div>
        </Panel>
      </div>
    );
  }

  if (!isStudentAuthenticated) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <Panel title="Student Login Required for Practice &amp; Exams">
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-[var(--blue-soft)] p-4">
              <Lock className="mt-0.5 shrink-0 text-[var(--blue)]" size={20} aria-hidden="true" />
              <div className="text-sm leading-relaxed">
                <p className="font-bold text-[var(--text)]">
                  Practice &amp; Exams unlock after student sign-in.
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Sign in with your student account to access grade-locked quizzes, automatic answer
                  saving, and stored quiz review history.
                </p>
              </div>
            </div>
            <Link
              href="/login?next=/student/exams"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--blue)] px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:opacity-95"
            >
              Sign in as Student
            </Link>
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="BUILD YOUR CONFIDENCE"
        title="Practice &amp; Exams"
        description="Server-timed daily quizzes, weekly tests, and model exams with autosave and mistake analysis."
        action={<Badge tone="info">Server-side timer &amp; scoring</Badge>}
      />

      {error ? (
        <Alert tone="danger" title="Exam notice" className="mb-5">
          {error}
        </Alert>
      ) : null}

      {result && attempt ? (
        <Panel title={`Results · ${attempt.exam.title}`}>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--blue-soft)] p-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                  {result.maxObjectiveScore > 0 ? 'Objective score' : 'Descriptive submission'}
                </div>
                <div className="text-2xl font-extrabold">
                  {result.maxObjectiveScore > 0
                    ? `${result.objectiveScore} / ${result.maxObjectiveScore}`
                    : `${result.totalMaxScore} marks`}
                </div>
              </div>
              {result.pendingTeacherReview ? (
                <Badge tone="warning">Descriptive answers queued for teacher approval</Badge>
              ) : (
                <Badge tone="success">Graded complete ({result.totalMaxScore} marks)</Badge>
              )}
            </div>

            {result.questionResults && result.questionResults.length > 0 ? (
              <div>
                <h3 className="mb-2 text-sm font-bold">Saved Question-by-Question Review</h3>
                <QuestionReviewList
                  items={result.questionResults}
                  subject={attempt.exam.subject}
                />
              </div>
            ) : result.mistakes.length > 0 ? (
              <div>
                <h3 className="mb-2 text-sm font-bold">Mistake &amp; concept analysis</h3>
                <ul className="space-y-2.5">
                  {result.mistakes.map((m) => (
                    <li
                      key={m.questionId}
                      className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-xs"
                    >
                      <div className="font-bold">
                        {m.chapterTitle} · {m.learningObjective}
                      </div>
                      <p className="mt-1 text-[var(--muted)]">{m.explanation}</p>
                      <Link
                        href={`/student/ai-teacher?subject=${encodeURIComponent(attempt.exam.subject)}&chapter=${encodeURIComponent(m.chapterTitle)}`}
                        className="mt-2 inline-flex text-[11px] font-bold text-[var(--blue)] hover:underline"
                      >
                        Revise with AI Teacher →
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div>
              <h3 className="mb-2 text-sm font-bold">Smart Revision recommendations</h3>
              <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--muted)]">
                {result.revisionRecommendations.map((rec) => (
                  <li key={rec}>{rec}</li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setAttempt(null);
                  setResult(null);
                }}
              >
                <RotateCcw size={14} aria-hidden="true" /> Back to exam list
              </Button>
              <Link
                href="/student/ai-teacher"
                className="inline-flex min-h-10 items-center rounded-xl bg-[var(--blue)] px-4 text-xs font-bold text-white"
              >
                Revise with AI Teacher
              </Link>
            </div>
          </div>
        </Panel>
      ) : attempt ? (
        <Panel
          title={attempt.exam.title}
          actionNode={
            <div className="flex items-center gap-2">
              <Badge tone="info">
                <Clock3 size={12} aria-hidden="true" /> {minutesLeft}:{secondsPart}
              </Badge>
              <Button size="sm" variant="secondary" onClick={() => void handleAutosave()}>
                <Save size={13} aria-hidden="true" /> Autosave
              </Button>
            </div>
          }
        >
          {autosaveStatus ? (
            <p className="mb-4 text-[11px] text-[var(--muted)]">{autosaveStatus}</p>
          ) : null}

          <div className="mb-4">
            <ProgressBar
              value={
                (Object.keys(answers).filter((k) => answers[k]?.trim()).length /
                  Math.max(attempt.exam.questions.length, 1)) *
                100
              }
              label="Questions answered"
            />
          </div>

          <div className="space-y-6">
            {attempt.exam.questions.map((q, idx) => (
              <div
                key={q.id}
                className="rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-4"
              >
                <div className="mb-2 flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
                  <span>
                    Q{idx + 1} · {q.chapterTitle} ({q.marks} marks)
                  </span>
                  <Badge tone="neutral">{q.questionType.replace('_', ' ')}</Badge>
                </div>
                <p className="mb-3 text-sm font-bold">{q.prompt}</p>

                {q.options && q.options.length > 0 ? (
                  <div className="space-y-2">
                    {q.options.map((opt) => (
                      <label
                        key={opt}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs ${
                          answers[q.id] === opt
                            ? 'border-[var(--blue)] bg-[var(--blue-soft)] font-semibold'
                            : 'border-[var(--line)] bg-[var(--surface)]'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          checked={answers[q.id] === opt}
                          onChange={() => updateAnswer(q.id, opt)}
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                ) : q.questionType === 'fill_blank' || q.questionType === 'match' ? (
                  <TextField
                    label="Your answer"
                    value={answers[q.id] ?? ''}
                    onChange={(e) => updateAnswer(q.id, e.target.value)}
                  />
                ) : (
                  <TextareaField
                    label="Written answer (reviewed by teacher)"
                    rows={3}
                    value={answers[q.id] ?? ''}
                    onChange={(e) => updateAnswer(q.id, e.target.value)}
                  />
                )}
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap justify-between gap-3">
            <Button variant="secondary" onClick={() => void handleExitPreview()}>
              Exit preview
            </Button>
            <Button onClick={() => void handleSubmit()} disabled={busy}>
              {busy ? 'Submitting...' : 'Submit for evaluation'}
            </Button>
          </div>
        </Panel>
      ) : (
        <div>
          {!loading && liveInProgress.length > 0 ? (
            <Panel
              title="Resume Unfinished Quiz (Saved Automatically)"
              className="mb-5"
              actionNode={<Badge tone="warning">{liveInProgress.length} active</Badge>}
            >
              <ul className="space-y-2.5">
                {liveInProgress.map((item) => {
                  const minsLeft = Math.max(
                    1,
                    Math.ceil((new Date(item.expiresAt).getTime() - listNowMs) / 60000),
                  );
                  return (
                    <li
                      key={item.submissionId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-3 text-xs"
                    >
                      <div>
                        <strong className="text-sm">{item.examTitle}</strong>
                        <p className="mt-0.5 text-[var(--muted)]">
                          {item.subject} · {item.answeredCount}/{item.totalQuestions} answered ·{' '}
                          {minsLeft} min remaining
                        </p>
                      </div>
                      <Button size="sm" onClick={() => void startExam(item.examId)} disabled={busy}>
                        <Play size={13} aria-hidden="true" /> Resume quiz
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ) : null}

          {eligibleSubjects.length > 0 ? (
            <Panel
              title="Instant Chapter &amp; Subject Practice Quiz"
              className="mb-5"
              actionNode={<Badge tone="info">Auto-graded · Saved to account</Badge>}
            >
              <div className="grid gap-3 sm:grid-cols-4 sm:items-end">
                <SelectField
                  label="Subject (optional)"
                  value={practiceSubject}
                  onChange={(e) => {
                    setPracticeSubject(e.target.value);
                    setPracticeChapter('');
                  }}
                >
                  <option value="auto">All Subjects (Mixed · Auto)</option>
                  {eligibleSubjects.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  label="Chapter / Unit (optional)"
                  value={practiceChapter}
                  disabled={practiceSubject === 'auto'}
                  onChange={(e) => setPracticeChapter(e.target.value)}
                >
                  <option value="">
                    {practiceSubject === 'auto'
                      ? 'All subjects & chapters (Mixed)'
                      : 'All chapters (Mixed revision)'}
                  </option>
                  {(activePracticeSubjectObj?.chapters ?? []).map((ch) => (
                    <option key={ch.id} value={String(ch.number)}>
                      Ch. {ch.number}: {ch.title}
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  label="Questions"
                  value={practiceCount}
                  onChange={(e) => setPracticeCount(e.target.value)}
                >
                  <option value="4">4 questions (~8 min)</option>
                  <option value="6">6 questions (~12 min)</option>
                </SelectField>
                <Button
                  onClick={() => void handleGeneratePracticeQuiz()}
                  disabled={practiceBusy || busy}
                >
                  <Sparkles size={14} aria-hidden="true" />
                  {practiceBusy ? 'Building quiz...' : 'Start Practice Quiz'}
                </Button>
              </div>
            </Panel>
          ) : null}

          {!loading && exams.length > 0 ? (
            <div className="mb-5 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {subjectOptions.map((subj) => (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => setSelectedSubject(subj)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      selectedSubject === subj
                        ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                        : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--fg)]'
                    }`}
                  >
                    {subj}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {kindOptions.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => setSelectedKind(k.id)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                      selectedKind === k.id
                        ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                        : 'border-[var(--line)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--fg)]'
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {loading ? (
              <Panel>
                <p className="text-xs text-[var(--muted)]">Loading assessments...</p>
              </Panel>
            ) : filteredExams.length === 0 ? (
              <Panel className="sm:col-span-2 lg:col-span-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[var(--muted)]">
                    {exams.length === 0
                      ? 'No pre-built assessments are published for your class yet — use Instant Practice Quiz above to generate a grade-locked quiz anytime.'
                      : 'No exams match the selected subject or type filter.'}
                  </p>
                  {exams.length > 0 ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setSelectedSubject('All');
                        setSelectedKind('all');
                      }}
                    >
                      Show all exams
                    </Button>
                  ) : null}
                </div>
              </Panel>
            ) : (
              filteredExams.map((exam) => {
                const activeForExam = liveInProgress.find((p) => p.examId === exam.id);
                const latestAttempt = history.find((h) => h.examId === exam.id);
                const completedForExam =
                  exam.examKind !== 'daily_quiz' ? latestAttempt : undefined;
                return (
                  <Panel key={exam.id} className="flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="info">{exam.examKind.replace('_', ' ')}</Badge>
                          {exam.classLevel ? (
                            <Badge tone="neutral">Class {exam.classLevel}</Badge>
                          ) : null}
                          {exam.practiceOwnerId ? (
                            <Badge tone="warning">Custom Practice</Badge>
                          ) : null}
                        </div>
                        <span className="text-xs font-semibold text-[var(--muted)]">
                          {exam.durationMinutes} min
                        </span>
                      </div>
                      <h2 className="mt-3 text-base font-bold">{exam.title}</h2>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        {exam.subject} · {exam.questionCount} questions · {exam.totalMarks} marks
                      </p>
                    </div>
                    {completedForExam ? (
                      <Button
                        variant="secondary"
                        className="mt-4 w-full"
                        onClick={() => {
                          setExpandedSubmissionId(completedForExam.submissionId);
                          document
                            .getElementById('stored-quiz-history')
                            ?.scrollIntoView({ behavior: 'smooth' });
                        }}
                      >
                        {completedForExam.status === 'expired'
                          ? 'Expired · View attempt'
                          : `Completed (${completedForExam.finalScore ?? completedForExam.objectiveScore}/${completedForExam.totalMaxScore}) · View review`}
                      </Button>
                    ) : (
                      <Button
                        className="mt-4 w-full"
                        onClick={() => void startExam(exam.id)}
                        disabled={busy}
                      >
                        <Play size={14} aria-hidden="true" />{' '}
                        {activeForExam
                          ? 'Resume timed attempt'
                          : latestAttempt
                            ? `Retake (Last: ${latestAttempt.finalScore ?? latestAttempt.objectiveScore}/${latestAttempt.totalMaxScore})`
                            : 'Start timed attempt'}
                      </Button>
                    )}
                  </Panel>
                );
              })
            )}
          </div>

          {!loading && history.length > 0 ? (
            <div id="stored-quiz-history" className="mt-6">
              <Panel
                title="Stored Quiz &amp; Exam History"
                actionNode={<Badge tone="success">{history.length} saved attempt(s)</Badge>}
              >
                <ul className="space-y-3">
                  {history.map((item) => {
                    const isExpanded = expandedSubmissionId === item.submissionId;
                    const storedReviews = item.questionResults ?? [];
                    return (
                      <li
                        key={item.submissionId}
                        className="rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-4 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <strong className="text-sm">{item.examTitle}</strong>
                            <p className="mt-0.5 text-[var(--muted)]">
                              {item.subject}
                              {item.submittedAt
                                ? ` · Saved ${new Date(item.submittedAt).toLocaleString()}`
                                : ''}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold">
                              {item.finalScore ?? item.objectiveScore} / {item.totalMaxScore} marks
                            </span>
                            <Badge
                              tone={
                                item.status === 'graded'
                                  ? 'success'
                                  : item.status === 'expired'
                                    ? 'danger'
                                    : 'warning'
                              }
                            >
                              {item.status === 'graded'
                                ? 'Graded'
                                : item.status === 'expired'
                                  ? 'Expired'
                                  : 'Awaiting teacher review'}
                            </Badge>
                            {storedReviews.length > 0 ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  setExpandedSubmissionId(isExpanded ? null : item.submissionId)
                                }
                              >
                                {isExpanded ? (
                                  <>
                                    <ChevronUp size={13} aria-hidden="true" /> Hide review
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown size={13} aria-hidden="true" /> View stored answers (
                                    {storedReviews.length})
                                  </>
                                )}
                              </Button>
                            ) : null}
                          </div>
                        </div>
                        {item.teacherNotes ? (
                          <p className="mt-2 rounded-xl bg-[var(--surface)] px-3 py-2 text-[var(--muted)]">
                            <strong>Teacher feedback:</strong> {item.teacherNotes}
                          </p>
                        ) : null}
                        {isExpanded && storedReviews.length > 0 ? (
                          <div className="mt-3 space-y-3 border-t border-[var(--line)] pt-3">
                            <QuestionReviewList items={storedReviews} subject={item.subject} />
                            {item.revisionRecommendations &&
                            item.revisionRecommendations.length > 0 ? (
                              <div className="rounded-xl bg-[var(--surface)] p-3">
                                <div className="mb-1 font-bold">Revision recommendations</div>
                                <ul className="list-disc space-y-1 pl-4 text-[var(--muted)]">
                                  {item.revisionRecommendations.map((rec) => (
                                    <li key={rec}>{rec}</li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </Panel>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
