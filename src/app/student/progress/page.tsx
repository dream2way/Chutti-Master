'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BookOpen, Heart, Star, Trophy } from 'lucide-react';
import { CLASS_8_SUBJECTS } from '@/modules/curriculum/data';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Panel, StatCard } from '@/components/ui/Card';
import { Alert } from '@/components/ui/Feedback';
import { ProgressBar } from '@/components/ui/Progress';

interface ProgressState {
  lessonsCompletedCount: number;
  practiceSessionsCount: number;
  badgesCount: number;
  streakDays: number;
  subjects: Array<{
    id: string;
    name: string;
    icon: string;
    progressPercent: number;
  }>;
  supportTopics: Array<{
    subjectId: string;
    subjectName: string;
    icon: string;
    topic: string;
  }>;
  badges: Array<{
    id: string;
    title: string;
    description: string;
    unlocked: boolean;
  }>;
}

const FALLBACK_PROGRESS: ProgressState = {
  lessonsCompletedCount: 24,
  practiceSessionsCount: 16,
  badgesCount: 2,
  streakDays: 5,
  subjects: CLASS_8_SUBJECTS.map((s) => ({
    id: s.id,
    name: s.name,
    icon: s.icon,
    progressPercent: s.progressPercent,
  })),
  supportTopics: CLASS_8_SUBJECTS.filter((s) => Boolean(s.needsSupportTopic)).map((s) => ({
    subjectId: s.id,
    subjectName: s.name,
    icon: s.icon,
    topic: s.needsSupportTopic!,
  })),
  badges: [
    {
      id: 'badge-first-step',
      title: 'Curious Questioner',
      description: 'Asked step-by-step doubts with the AI Teacher',
      unlocked: true,
    },
    {
      id: 'badge-steady-5',
      title: '5-Day Study Rhythm',
      description: 'Maintained a calm daily learning streak',
      unlocked: true,
    },
  ],
};

export default function ProgressPage() {
  const [progress, setProgress] = useState<ProgressState>(FALLBACK_PROGRESS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/progress', { cache: 'no-store' })
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          data?: ProgressState;
          error?: { message?: string };
        } | null;
        if (!active) return;
        if (res.ok && json?.ok && json.data) {
          setProgress(json.data);
          setLoadError(null);
        } else {
          setLoadError(json?.error?.message || 'Unable to load live progress data.');
        }
      })
      .catch(() => {
        if (active) setLoadError('Network error while loading live progress data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div>
      <PageHeader
        eyebrow="YOUR PERSONAL GROWTH"
        title="My Progress"
        description="Celebrate your own improvement over time. Chutti Master AI never ranks or labels students as weak."
        action={<Badge tone="success">Self-referenced growth</Badge>}
      />

      {loadError ? (
        <Alert tone="danger" title="Progress sync notice" className="mb-5">
          {loadError}
        </Alert>
      ) : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={<BookOpen size={18} aria-hidden="true" />}
          label="Chapters completed"
          value={loading ? '—' : String(progress.lessonsCompletedCount)}
          note="Across eligible subjects"
        />
        <StatCard
          icon={<Star size={18} aria-hidden="true" />}
          label="Practice sessions"
          value={loading ? '—' : String(progress.practiceSessionsCount)}
          note="Steady weekly rhythm"
        />
        <StatCard
          icon={<Trophy size={18} aria-hidden="true" />}
          label="Badges earned"
          value={loading ? '—' : String(progress.badgesCount)}
          note="Personal milestones unlocked"
        />
        <StatCard
          icon={<Heart size={18} aria-hidden="true" />}
          label="Learning streak"
          value={loading ? '—' : `${progress.streakDays} days`}
          note="One day at a time"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Subject progress">
          <div className="space-y-4">
            {progress.subjects.map((subject) => (
              <div key={subject.id}>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-bold">
                    {subject.icon} {subject.name}
                  </span>
                  <span className="font-semibold text-[var(--muted)]">
                    {subject.progressPercent}%
                  </span>
                </div>
                <ProgressBar value={subject.progressPercent} label={`${subject.name} mastery`} />
              </div>
            ))}
          </div>
        </Panel>

        <div className="space-y-5">
          <Panel title="Concepts needing extra support">
            <p className="mb-4 text-xs leading-relaxed text-[var(--muted)]">
              Every learner finds some topics trickier at first. Use Slow Learning Mode or simpler examples
              to revisit these concepts at your own pace.
            </p>
            <ul className="space-y-3">
              {progress.supportTopics.map((item) => (
                <li
                  key={item.subjectId}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="text-xs font-bold">
                      {item.icon} {item.subjectName}: {item.topic}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--muted)]">
                      Suggested: 10-minute guided step-by-step review
                    </div>
                  </div>
                  <Link
                    href={`/student/ai-teacher?subject=${encodeURIComponent(item.subjectName)}&chapter=${encodeURIComponent(item.topic)}`}
                    className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg bg-[var(--blue-soft)] px-3 text-xs font-bold text-[var(--blue)]"
                  >
                    Practise with AI
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Personal achievement badges">
            <ul className="divide-y divide-[var(--line)]">
              {progress.badges.map((badge) => (
                <li key={badge.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-xs">
                  <div>
                    <div className="font-bold">{badge.title}</div>
                    <div className="text-[11px] text-[var(--muted)]">{badge.description}</div>
                  </div>
                  <Badge tone={badge.unlocked ? 'success' : 'neutral'}>
                    {badge.unlocked ? 'Unlocked' : 'In progress'}
                  </Badge>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
