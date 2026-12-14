'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { Medium } from '@/types/domain';
import {
  CLASS_8_SUBJECTS,
  filterSubjectsByMedium,
  type SubjectDetail,
} from '@/modules/curriculum/data';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Card';
import { ModalDialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/Feedback';
import { ProgressBar } from '@/components/ui/Progress';

export default function LearningPage() {
  const [subjects, setSubjects] = useState<SubjectDetail[]>(CLASS_8_SUBJECTS);
  const [scopeNotice, setScopeNotice] = useState('TN State Board · Class 8 · 2026–27');
  const [mediumFilter, setMediumFilter] = useState<'all' | Medium>('all');
  const [selectedSubject, setSelectedSubject] = useState<SubjectDetail | null>(null);
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [savingChapterId, setSavingChapterId] = useState<string | null>(null);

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
          }
        },
      )
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function toggleChapterCompleted(chapterId: string, currentlyCompleted: boolean) {
    setSavingChapterId(chapterId);
    try {
      const res = await fetch('/api/v1/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chapterId, completed: !currentlyCompleted }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { completedChapterIds: string[] };
      };
      if (res.ok && json.ok && json.data) {
        setCompletedIds(new Set(json.data.completedChapterIds));
      }
    } finally {
      setSavingChapterId(null);
    }
  }

  const visibleSubjects = filterSubjectsByMedium(subjects, mediumFilter);

  return (
    <div>
      <PageHeader
        eyebrow="YOUR CURRICULUM"
        title="My Learning"
        description="Lessons matched to your board, class, medium, and academic year."
        action={<Badge tone="info">{scopeNotice}</Badge>}
      />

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
                onClick={() => setSelectedSubject(subject)}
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
              Read and understand each chapter with step-by-step explanations.
            </p>
          </div>
          <div className="rounded-xl bg-[var(--blue-soft)] p-4">
            <div className="text-xl" aria-hidden="true">✍️</div>
            <div className="mt-2 text-sm font-bold">2. Practice</div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Try Easy → Medium → Advanced questions with hint-first guidance.
            </p>
          </div>
          <div className="rounded-xl bg-[var(--blue-soft)] p-4">
            <div className="text-xl" aria-hidden="true">🏆</div>
            <div className="mt-2 text-sm font-bold">3. Master</div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Revise concepts that need support and track your personal growth.
            </p>
          </div>
        </div>
      </Panel>

      <ModalDialog
        open={selectedSubject !== null}
        onClose={() => setSelectedSubject(null)}
        title={selectedSubject ? `${selectedSubject.icon} ${selectedSubject.name} — Chapters` : 'Subject'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setSelectedSubject(null)}>
              Close
            </Button>
            <Link
              href={
                selectedSubject
                  ? `/student/ai-teacher?subject=${encodeURIComponent(selectedSubject.name)}`
                  : '/student/ai-teacher'
              }
              className="inline-flex min-h-11 items-center rounded-xl bg-[var(--blue)] px-4 py-2 text-sm font-semibold text-white"
            >
              Ask AI Teacher
            </Link>
          </>
        }
      >
        {selectedSubject ? (
          <ul className="divide-y divide-[var(--line)]">
            {selectedSubject.chapters.map((ch) => {
              const isCompleted = ch.completed || completedIds.has(ch.id);
              return (
                <li key={ch.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">
                      Chapter {ch.number}: {ch.title}
                    </span>
                    <div className="flex items-center gap-2">
                      {isCompleted ? (
                        <Badge tone="success">Completed</Badge>
                      ) : ch.needsSupport ? (
                        <Badge tone="warning">Needs extra practice</Badge>
                      ) : (
                        <Badge tone="neutral">In progress</Badge>
                      )}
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
