'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, BookOpenText, CalendarPlus, Check, ChevronRight, ClipboardCheck, Volume2, VolumeX } from 'lucide-react';
import type { Medium } from '@/types/domain';
import {
  CLASS_8_SUBJECTS,
  filterSubjectsByMedium,
  type ChapterItem,
  type SubjectDetail,
} from '@/modules/curriculum/data';
import { playAudioSpeechWithFallback, stopBrowserSpeech } from '@/lib/voice/browser-speech';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Card';
import { ModalDialog } from '@/components/ui/Dialog';
import { Alert, EmptyState } from '@/components/ui/Feedback';
import { ProgressBar } from '@/components/ui/Progress';

interface LessonConceptCard {
  conceptSlug: string;
  chapterNumber: number;
  chapterTitleTa: string;
  chapterTitleEn: string;
  conceptTitleTa: string;
  conceptTitleEn: string;
  keywords: string[];
  explanationTa: string;
  explanationEn: string;
  workedExampleTa?: string | null;
  workedExampleEn?: string | null;
  quickCheckTa?: string | null;
  quickCheckEn?: string | null;
  pageStart: number;
  pageEnd: number;
  subjectName: string;
  textbookTitle: string;
}

export default function LearningPage() {
  const router = useRouter();
  const [subjects, setSubjects] = useState<SubjectDetail[]>(CLASS_8_SUBJECTS);
  const [scopeNotice, setScopeNotice] = useState('TN State Board · Class 8 · 2026–27');
  const [mediumFilter, setMediumFilter] = useState<'all' | Medium>('all');
  const [selectedSubject, setSelectedSubject] = useState<SubjectDetail | null>(null);
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [progressLoaded, setProgressLoaded] = useState(false);
  const [savingChapterId, setSavingChapterId] = useState<string | null>(null);

  const [activeChapter, setActiveChapter] = useState<ChapterItem | null>(null);
  const [concepts, setConcepts] = useState<LessonConceptCard[]>([]);
  const [conceptsLoading, setConceptsLoading] = useState(false);
  const [lessonLang, setLessonLang] = useState<'bilingual' | 'tamil' | 'english'>('bilingual');
  const [speakingSlug, setSpeakingSlug] = useState<string | null>(null);
  const [addedTaskSlugs, setAddedTaskSlugs] = useState<Set<string>>(new Set());
  const [addingTaskSlug, setAddingTaskSlug] = useState<string | null>(null);
  const [unitFilter, setUnitFilter] = useState('');
  const [quickCheckInputs, setQuickCheckInputs] = useState<Record<string, string>>({});
  const [revealedQuickChecks, setRevealedQuickChecks] = useState<Set<string>>(new Set());
  const [launchingQuiz, setLaunchingQuiz] = useState(false);
  const [readerError, setReaderError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  const stopReaderAudio = useCallback(() => {
    stopBrowserSpeech();
    setSpeakingSlug(null);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/v1/curriculum/eligible', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/v1/progress', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(
        ([currJson, progJson]: [
          { ok?: boolean; data?: { subjects: SubjectDetail[]; scopeNotice: string } } | null,
          { ok?: boolean; data?: { completedChapterIds?: string[] } } | null,
        ]) => {
          if (!active) return;
          if (currJson?.ok && currJson.data) {
            setSubjects(currJson.data.subjects);
            setScopeNotice(currJson.data.scopeNotice);
            if (typeof window !== 'undefined') {
              const requestedSubjectId = new URLSearchParams(window.location.search).get('subject');
              if (requestedSubjectId) {
                const matched = currJson.data.subjects.find((s) => s.id === requestedSubjectId);
                if (matched) setSelectedSubject(matched);
              }
            }
          }
          if (progJson?.ok && Array.isArray(progJson.data?.completedChapterIds)) {
            setCompletedIds(new Set(progJson.data.completedChapterIds));
            setProgressLoaded(true);
          }
        },
      )
      .catch(() => undefined);
    return () => {
      active = false;
      stopReaderAudio();
    };
  }, [stopReaderAudio]);

  async function toggleChapterCompleted(chapterId: string, currentlyCompleted: boolean) {
    setSavingChapterId(chapterId);
    setPageError(null);
    try {
      const res = await fetch('/api/v1/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chapterId, completed: !currentlyCompleted }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { completedChapterIds: string[] };
        error?: { message?: string };
      };
      if (res.ok && json.ok && json.data) {
        setCompletedIds(new Set(json.data.completedChapterIds));
        setProgressLoaded(true);
      } else {
        setPageError(json.error?.message || 'Unable to save chapter progress.');
      }
    } catch {
      setPageError('Network error while saving chapter progress.');
    } finally {
      setSavingChapterId(null);
    }
  }

  async function loadChapterConcepts(subjectName: string, chapter: ChapterItem) {
    stopReaderAudio();
    setActiveChapter(chapter);
    setConceptsLoading(true);
    setReaderError(null);
    try {
      const url = `/api/v1/curriculum/concepts?subject=${encodeURIComponent(subjectName)}&chapter=${chapter.number}`;
      const res = await fetch(url, { cache: 'no-store' });
      const json = (await res.json()) as {
        ok?: boolean;
        data?: { concepts: LessonConceptCard[] };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setReaderError(json.error?.message || 'Unable to load lesson notes right now.');
        setConcepts([]);
      } else {
        setConcepts(json.data.concepts);
      }
    } catch {
      setReaderError('Network error while loading textbook concept notes.');
      setConcepts([]);
    } finally {
      setConceptsLoading(false);
    }
  }

  async function handleSpeakConcept(concept: LessonConceptCard) {
    if (speakingSlug === concept.conceptSlug) {
      stopReaderAudio();
      return;
    }

    const segments: Array<{ text?: string; lang: 'en-IN' | 'ta-IN' }> = [];
    if (lessonLang !== 'english' && concept.explanationTa) {
      segments.push({
        text: `${concept.conceptTitleTa}. ${concept.explanationTa}`,
        lang: 'ta-IN',
      });
    }
    if (lessonLang !== 'tamil' && concept.explanationEn) {
      segments.push({
        text: `${concept.conceptTitleEn}. ${concept.explanationEn}`,
        lang: 'en-IN',
      });
    }

    setSpeakingSlug(concept.conceptSlug);
    await playAudioSpeechWithFallback(segments, {
      onStart: () => setSpeakingSlug(concept.conceptSlug),
      onEnd: () => setSpeakingSlug(null),
    });
  }

  async function handleAddConceptToPlan(concept: LessonConceptCard, subjectName: string) {
    if (addingTaskSlug === concept.conceptSlug || addedTaskSlugs.has(concept.conceptSlug)) return;
    setAddingTaskSlug(concept.conceptSlug);
    const rawTitle = `Revise ${concept.conceptTitleEn || concept.conceptTitleTa}`.trim();
    const safeTitle = rawTitle.length <= 116 ? rawTitle : `${rawTitle.slice(0, 113).trimEnd()}...`;
    try {
      const res = await fetch('/api/v1/study-plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: safeTitle,
          subject: subjectName,
          durationMinutes: 20,
        }),
      });
      if (res.ok) {
        setAddedTaskSlugs((prev) => new Set(prev).add(concept.conceptSlug));
      } else {
        setReaderError('Unable to add concept revision to study planner.');
      }
    } catch {
      setReaderError('Network error while adding to study planner.');
    } finally {
      setAddingTaskSlug(null);
    }
  }

  async function handlePracticeChapterQuiz() {
    if (!selectedSubject || !activeChapter || launchingQuiz) return;
    setLaunchingQuiz(true);
    setReaderError(null);
    try {
      const res = await fetch('/api/v1/exams/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: selectedSubject.name,
          chapterNumber: activeChapter.number,
          questionCount: 4,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        data?: { exam?: { id: string } };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data?.exam?.id) {
        setReaderError(json.error?.message || 'Unable to launch chapter practice quiz.');
        return;
      }
      closeModal();
      router.push(`/student/exams?subject=${encodeURIComponent(selectedSubject.name)}&examId=${encodeURIComponent(json.data.exam.id)}`);
    } catch {
      setReaderError('Network error while launching chapter practice quiz.');
    } finally {
      setLaunchingQuiz(false);
    }
  }

  function closeModal() {
    stopReaderAudio();
    setSelectedSubject(null);
    setActiveChapter(null);
    setConcepts([]);
    setUnitFilter('');
    setReaderError(null);
  }

  const subjectsWithLiveProgress = subjects.map((subject) => {
    const total = Math.max(subject.chaptersTotal, subject.chapters.length, 1);
    const liveCompleted = subject.chapters.filter((ch) =>
      progressLoaded ? completedIds.has(ch.id) : ch.completed || completedIds.has(ch.id),
    ).length;
    const chaptersCompleted = progressLoaded
      ? Math.min(total, liveCompleted)
      : Math.min(total, Math.max(subject.chaptersCompleted, liveCompleted));
    const progressPercent = Math.min(100, Math.round((chaptersCompleted / total) * 100));
    return {
      ...subject,
      chaptersTotal: total,
      chaptersCompleted,
      progressPercent,
    };
  });

  const visibleSubjects = filterSubjectsByMedium(subjectsWithLiveProgress, mediumFilter);

  return (
    <div>
      <PageHeader
        eyebrow="YOUR CURRICULUM"
        title="My Learning"
        description="Lessons matched to your board, class, medium, and academic year — with grounded bilingual textbook notes."
        action={<Badge tone="info">{scopeNotice}</Badge>}
      />

      {pageError ? (
        <Alert tone="danger" title="Progress error" className="mb-5">
          {pageError}
        </Alert>
      ) : null}

      <Panel className="mb-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-bold">Eligible subjects</h2>
            <p className="text-xs text-[var(--muted)]">
              Curriculum access is strictly filtered from your verified student profile.
            </p>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter subjects by medium">
            {(
              [
                { id: 'all', label: 'All subjects' },
                { id: 'english', label: 'English medium' },
                { id: 'tamil', label: 'Tamil' },
              ] as const
            ).map((opt) => (
              <Button
                key={opt.id}
                size="sm"
                variant={mediumFilter === opt.id ? 'primary' : 'secondary'}
                aria-pressed={mediumFilter === opt.id}
                onClick={() => setMediumFilter(opt.id)}
              >
                {opt.label}
              </Button>
            ))}
          </div>
        </div>
      </Panel>

      {visibleSubjects.length === 0 ? (
        <EmptyState
          icon="📚"
          title="No subjects match this filter"
          description="Try showing all subjects to see your eligible curriculum."
          action={
            <Button variant="secondary" onClick={() => setMediumFilter('all')}>
              Show all subjects
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleSubjects.map((subject) => (
            <Panel key={subject.id} className="flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-2xl" aria-hidden="true">{subject.icon}</span>
                  <Badge tone={subject.medium === 'tamil' ? 'warning' : 'info'}>
                    {subject.medium === 'tamil' ? 'Tamil' : 'English'}
                  </Badge>
                </div>
                <h2 className="mt-3 text-base font-bold">{subject.name}</h2>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {subject.chaptersTotal} chapters · {subject.chaptersCompleted} completed
                </p>
                <div className="mt-3">
                  <ProgressBar value={subject.progressPercent} label={`${subject.name} progress`} />
                  <div className="mt-1.5 flex justify-between text-xs text-[var(--muted)]">
                    <span>Course progress</span>
                    <strong className="text-[var(--text)]">{subject.progressPercent}%</strong>
                  </div>
                </div>
              </div>
              <Button
                variant="secondary"
                className="mt-4 w-full"
                onClick={() => {
                  setActiveChapter(null);
                  setConcepts([]);
                  setSelectedSubject(subject);
                }}
              >
                Open subject <ChevronRight size={14} aria-hidden="true" />
              </Button>
            </Panel>
          ))}
        </div>
      )}

      <Panel title="How learning works" className="mt-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl bg-[var(--blue-soft)] p-4">
            <div className="text-xl" aria-hidden="true">📚</div>
            <div className="mt-2 text-sm font-bold">1. Learn</div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Read bilingual chapter notes with audio explanations and textbook page citations.
            </p>
          </div>
          <div className="rounded-xl bg-[var(--blue-soft)] p-4">
            <div className="text-xl" aria-hidden="true">✍️</div>
            <div className="mt-2 text-sm font-bold">2. Practice</div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Try worked examples, quick checks, and hint-first AI Teacher support.
            </p>
          </div>
          <div className="rounded-xl bg-[var(--blue-soft)] p-4">
            <div className="text-xl" aria-hidden="true">🏆</div>
            <div className="mt-2 text-sm font-bold">3. Master</div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Mark completed chapters, queue revision tasks, and track personal growth.
            </p>
          </div>
        </div>
      </Panel>

      <ModalDialog
        open={selectedSubject !== null}
        onClose={closeModal}
        title={
          selectedSubject
            ? activeChapter
              ? `${selectedSubject.icon} ${selectedSubject.name} — Ch. ${activeChapter.number}`
              : `${selectedSubject.icon} ${selectedSubject.name} — Chapters`
            : 'Subject'
        }
        footer={
          <>
            <Button variant="secondary" onClick={closeModal}>
              Close
            </Button>
            {selectedSubject && activeChapter ? (
              <Button
                variant="secondary"
                disabled={launchingQuiz}
                onClick={() => void handlePracticeChapterQuiz()}
              >
                <ClipboardCheck size={14} aria-hidden="true" />
                {launchingQuiz ? 'Starting quiz...' : 'Practice Chapter Quiz'}
              </Button>
            ) : null}
            <Link
              href={
                selectedSubject
                  ? `/student/ai-teacher?subject=${encodeURIComponent(selectedSubject.name)}${activeChapter ? `&chapter=${encodeURIComponent(activeChapter.title)}` : ''}`
                  : '/student/ai-teacher'
              }
              className="inline-flex min-h-11 items-center rounded-xl bg-[var(--blue)] px-4 py-2 text-sm font-semibold text-white"
            >
              Ask AI Teacher
            </Link>
          </>
        }
      >
        {selectedSubject && activeChapter ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  stopReaderAudio();
                  setActiveChapter(null);
                  setConcepts([]);
                }}
              >
                <ArrowLeft size={13} aria-hidden="true" /> Back to all chapters
              </Button>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lesson language">
                {(
                  [
                    { id: 'bilingual', label: 'Tamil + English' },
                    { id: 'tamil', label: 'தமிழ்' },
                    { id: 'english', label: 'English' },
                  ] as const
                ).map((opt) => (
                  <Button
                    key={opt.id}
                    size="sm"
                    variant={lessonLang === opt.id ? 'primary' : 'ghost'}
                    onClick={() => {
                      stopReaderAudio();
                      setLessonLang(opt.id);
                    }}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            </div>

            {readerError ? (
              <Alert tone="danger" title="Could not load notes">
                {readerError}
              </Alert>
            ) : conceptsLoading ? (
              <p className="text-xs text-[var(--muted)]">
                Loading grounded textbook notes for Chapter {activeChapter.number}...
              </p>
            ) : concepts.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">
                No bundled concept notes found yet for this chapter. Use Ask AI Teacher below for interactive step-by-step explanations.
              </p>
            ) : (
              <div className="space-y-4">
                {concepts.length > 3 ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="search"
                      aria-label="Filter units in this section"
                      placeholder="Filter units or keywords in this chapter..."
                      value={unitFilter}
                      onChange={(e) => setUnitFilter(e.target.value)}
                      className="cm-input text-xs"
                    />
                  </div>
                ) : null}
                {concepts
                  .filter((c) => {
                    const q = unitFilter.trim().toLowerCase();
                    if (!q) return true;
                    return `${c.conceptTitleTa} ${c.conceptTitleEn} ${c.chapterTitleTa} ${c.chapterTitleEn} ${c.keywords.join(' ')}`
                      .toLowerCase()
                      .includes(q);
                  })
                  .map((concept) => {
                  const isSpeakingThis = speakingSlug === concept.conceptSlug;
                  const isAdded = addedTaskSlugs.has(concept.conceptSlug);
                  const isRevealed = revealedQuickChecks.has(concept.conceptSlug);
                  return (
                    <article
                      key={concept.conceptSlug}
                      className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge tone="info">
                          {concept.textbookTitle} · pp. {concept.pageStart}–{concept.pageEnd}
                        </Badge>
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            size="sm"
                            variant={isSpeakingThis ? 'danger' : 'secondary'}
                            onClick={() => void handleSpeakConcept(concept)}
                          >
                            {isSpeakingThis ? (
                              <>
                                <VolumeX size={12} aria-hidden="true" /> Stop audio
                              </>
                            ) : (
                              <>
                                <Volume2 size={12} aria-hidden="true" /> Listen
                              </>
                            )}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={isAdded || addingTaskSlug === concept.conceptSlug}
                            onClick={() => void handleAddConceptToPlan(concept, selectedSubject.name)}
                          >
                            {isAdded ? (
                              <>
                                <Check size={12} aria-hidden="true" /> In Plan
                              </>
                            ) : (
                              <>
                                <CalendarPlus size={12} aria-hidden="true" /> Add to Plan
                              </>
                            )}
                          </Button>
                        </div>
                      </div>

                      {lessonLang !== 'english' && concept.conceptTitleTa ? (
                        <h3 lang="ta" className="text-sm font-bold text-[var(--blue)]">
                          {concept.conceptTitleTa}
                        </h3>
                      ) : null}
                      {lessonLang !== 'tamil' && concept.conceptTitleEn ? (
                        <h3 className="text-sm font-bold text-[var(--text)]">
                          {concept.conceptTitleEn}
                        </h3>
                      ) : null}

                      {concept.keywords.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {concept.keywords.slice(0, 6).map((kw) => (
                            <Badge key={kw} tone="neutral">
                              {kw}
                            </Badge>
                          ))}
                        </div>
                      ) : null}

                      {lessonLang !== 'english' && concept.explanationTa ? (
                        <p lang="ta" className="leading-relaxed text-[var(--text)]">
                          {concept.explanationTa}
                        </p>
                      ) : null}
                      {lessonLang !== 'tamil' && concept.explanationEn ? (
                        <p className="leading-relaxed text-[var(--muted)]">
                          {concept.explanationEn}
                        </p>
                      ) : null}

                      {(concept.workedExampleTa || concept.workedExampleEn) ? (
                        <div className="rounded-xl bg-[var(--blue-soft)] p-3 space-y-1">
                          <div className="font-bold text-[var(--blue)]">Worked Example</div>
                          {lessonLang !== 'english' && concept.workedExampleTa ? (
                            <p lang="ta" className="text-[var(--text)]">{concept.workedExampleTa}</p>
                          ) : null}
                          {lessonLang !== 'tamil' && concept.workedExampleEn ? (
                            <p className="text-[var(--muted)]">{concept.workedExampleEn}</p>
                          ) : null}
                        </div>
                      ) : null}

                      {(concept.quickCheckTa || concept.quickCheckEn) ? (
                        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2">
                          <div className="font-bold text-[var(--text)]">Quick Check</div>
                          {lessonLang !== 'english' && concept.quickCheckTa ? (
                            <p lang="ta" className="text-[var(--text)]">{concept.quickCheckTa}</p>
                          ) : null}
                          {lessonLang !== 'tamil' && concept.quickCheckEn ? (
                            <p className="text-[var(--muted)]">{concept.quickCheckEn}</p>
                          ) : null}
                          <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
                            <input
                              type="text"
                              aria-label={`Quick check answer for ${concept.conceptTitleEn}`}
                              placeholder="Type your short answer to test recall..."
                              value={quickCheckInputs[concept.conceptSlug] ?? ''}
                              onChange={(e) =>
                                setQuickCheckInputs((prev) => ({
                                  ...prev,
                                  [concept.conceptSlug]: e.target.value,
                                }))
                              }
                              className="cm-input flex-1 text-xs"
                            />
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setRevealedQuickChecks((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(concept.conceptSlug)) {
                                    next.delete(concept.conceptSlug);
                                  } else {
                                    next.add(concept.conceptSlug);
                                  }
                                  return next;
                                })
                              }
                            >
                              {isRevealed ? 'Hide Answer' : 'Check Answer'}
                            </Button>
                          </div>
                          {isRevealed ? (
                            <div className="rounded-lg bg-[var(--blue-soft)] p-2.5 text-xs space-y-1">
                              <div className="font-bold text-[var(--blue)]">Grounded Textbook Answer</div>
                              {lessonLang !== 'english' && (concept.workedExampleTa || concept.explanationTa) ? (
                                <p lang="ta" className="text-[var(--text)]">
                                  {(concept.workedExampleTa || concept.explanationTa).slice(0, 340)}
                                </p>
                              ) : null}
                              {lessonLang !== 'tamil' && (concept.workedExampleEn || concept.explanationEn) ? (
                                <p className="text-[var(--muted)]">
                                  {(concept.workedExampleEn || concept.explanationEn).slice(0, 340)}
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : selectedSubject ? (
          <ul className="divide-y divide-[var(--line)]">
            {selectedSubject.chapters.map((ch) => {
              const isCompleted = progressLoaded
                ? completedIds.has(ch.id)
                : ch.completed || completedIds.has(ch.id);
              return (
                <li key={ch.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">
                      Chapter {ch.number}: {ch.title}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {isCompleted ? (
                        <Badge tone="success">Completed</Badge>
                      ) : ch.needsSupport ? (
                        <Badge tone="warning">Needs extra practice</Badge>
                      ) : (
                        <Badge tone="neutral">In progress</Badge>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void loadChapterConcepts(selectedSubject.name, ch)}
                      >
                        <BookOpenText size={13} aria-hidden="true" /> Read Notes
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={savingChapterId === ch.id}
                        onClick={() => void toggleChapterCompleted(ch.id, isCompleted)}
                      >
                        {isCompleted ? 'Mark incomplete' : 'Mark complete'}
                      </Button>
                      <Link
                        href={`/student/ai-teacher?subject=${encodeURIComponent(selectedSubject.name)}&chapter=${encodeURIComponent(ch.title)}`}
                        className="inline-flex min-h-9 items-center rounded-lg border border-[var(--line)] bg-[var(--blue-soft)] px-2.5 py-1 text-xs font-bold text-[var(--blue)] hover:bg-[var(--blue-badge)]"
                      >
                        Ask AI
                      </Link>
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Topics: {ch.topics.join(' · ')}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : null}
      </ModalDialog>
    </div>
  );
}
