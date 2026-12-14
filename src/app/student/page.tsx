'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  Clock3,
  Flame,
  Play,
  Star,
  Trophy,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Panel, StatCard } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/Progress';
import { CLASS_8_SUBJECTS } from '@/modules/curriculum/data';
import type { StudyTask } from '@/types/domain';
import { INITIAL_STUDY_TASKS } from '@/modules/users/student';

interface DashboardSubject {
  id: string;
  name: string;
  icon: string;
  chaptersTotal: number;
  chaptersCompleted: number;
  progressPercent: number;
}

export default function StudentDashboardPage() {
  const [studentName, setStudentName] = useState('Student');
  const [greeting, setGreeting] = useState('Welcome back');
  const [gradeBadge, setGradeBadge] = useState('Tamil Nadu State Board');
  const [subjects, setSubjects] = useState<DashboardSubject[]>([]);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [lessonsCount, setLessonsCount] = useState(0);
  const [badgesCount, setBadgesCount] = useState(0);
  const [streakDays, setStreakDays] = useState(0);

  useEffect(() => {
    const hour = new Date().getHours();
    setGreeting(hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');
    let active = true;
    Promise.all([
      fetch('/api/v1/auth/session', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/v1/curriculum/eligible', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/v1/progress', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/v1/study-plans', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(
        ([sessionJson, eligibleJson, progJson, planJson]: [
          { ok?: boolean; data?: { authenticated?: boolean; user?: { fullName?: string } | null } } | null,
          { ok?: boolean; data?: { scopeNotice?: string; profile?: { classLevel?: string; medium?: string } } } | null,
          {
            ok?: boolean;
            data?: {
              lessonsCompletedCount: number;
              badgesCount: number;
              streakDays: number;
              subjects: DashboardSubject[];
            };
          } | null,
          { ok?: boolean; data?: { tasks: StudyTask[] } } | null,
        ]) => {
          if (!active) return;
          if (sessionJson?.ok && sessionJson.data?.authenticated && sessionJson.data.user?.fullName) {
            setStudentName(sessionJson.data.user.fullName);
          }
          if (eligibleJson?.ok && eligibleJson.data?.profile?.classLevel) {
            const cls = eligibleJson.data.profile.classLevel;
            const med = eligibleJson.data.profile.medium === 'tamil' ? 'Tamil' : 'English';
            setGradeBadge(
              `${cls === 'UKG' ? 'UKG' : `Class ${cls}`} · ${med} Medium`,
            );
          }
          if (progJson?.ok && progJson.data) {
            setSubjects(progJson.data.subjects);
            setLessonsCount(progJson.data.lessonsCompletedCount);
            setBadgesCount(progJson.data.badgesCount);
            setStreakDays(progJson.data.streakDays);
          } else {
            setSubjects(CLASS_8_SUBJECTS);
          }
          if (planJson?.ok && Array.isArray(planJson.data?.tasks)) {
            setTasks(planJson.data.tasks);
          } else {
            setTasks(INITIAL_STUDY_TASKS);
          }
        },
      )
      .catch(() => {
        if (!active) return;
        setSubjects(CLASS_8_SUBJECTS);
        setTasks(INITIAL_STUDY_TASKS);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div>
      <PageHeader
        eyebrow="STUDENT WORKSPACE · LET'S LEARN"
        title={`${greeting}, ${studentName}! 👋`}
        description="Every question you ask makes you a stronger learner. Your AI Teacher and lessons stay locked to your enrolled grade."
        action={<Badge tone="info">{gradeBadge}</Badge>}
      />

      <section className="mb-6 flex flex-col justify-between gap-4 rounded-3xl bg-gradient-to-br from-[#123b91] via-[#2563eb] to-[#60a5fa] p-6 text-white sm:flex-row sm:items-center">
        <div className="max-w-xl">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-blue-100">
            YOUR AI LEARNING COMPANION
          </div>
          <h2 className="mt-1.5 text-xl font-extrabold sm:text-2xl">
            Ready for today&apos;s learning adventure?
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-blue-100 sm:text-sm">
            Your AI teacher explains lessons step by step in Tamil or English, supports Slow Learning Mode,
            and gives helpful hints first.
          </p>
          <div className="mt-4">
            <Link
              href="/student/ai-teacher"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-[#1d4ed8] shadow-sm hover:bg-blue-50"
            >
              Ask your AI Teacher <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div aria-hidden="true" className="text-6xl select-none sm:text-7xl">
          🤖
        </div>
      </section>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={<Flame size={18} aria-hidden="true" />}
          label="Learning streak"
          value={`${streakDays} days`}
          note="You're building a steady habit!"
        />
        <StatCard
          icon={<BookOpen size={18} aria-hidden="true" />}
          label="Chapters completed"
          value={String(lessonsCount)}
          note="Tracked across subjects"
        />
        <StatCard
          icon={<Clock3 size={18} aria-hidden="true" />}
          label="Planned tasks"
          value={String(tasks.length)}
          note={`${tasks.filter((t) => t.completed).length} completed today`}
        />
        <StatCard
          icon={<Trophy size={18} aria-hidden="true" />}
          label="Achievements"
          value={`${badgesCount} badges`}
          note="Personal milestones unlocked"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Panel title="Continue learning" actionLabel="View all subjects" actionHref="/student/learning">
            <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
              {subjects.map((subject) => (
                <Link
                  key={subject.id}
                  href={`/student/learning?subject=${subject.id}`}
                  className="block rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-4 transition hover:border-[var(--blue)]"
                >
                  <div className="text-2xl" aria-hidden="true">{subject.icon}</div>
                  <div className="mt-2.5 text-sm font-bold">{subject.name}</div>
                  <div className="mt-1 mb-3 text-xs text-[var(--muted)]">
                    {subject.chaptersTotal} chapters · {subject.chaptersCompleted} completed
                  </div>
                  <ProgressBar value={subject.progressPercent} label={`${subject.name} progress`} />
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--muted)]">
                    <span>Progress</span>
                    <strong className="text-[var(--text)]">{subject.progressPercent}%</strong>
                  </div>
                </Link>
              ))}
            </div>
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Today's study plan" actionLabel="Open planner" actionHref="/student/planner">
            <ul className="divide-y divide-[var(--line)]">
              {tasks.map((task) => (
                <li key={task.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold">{task.title}</div>
                    <div className="mt-0.5 text-[11px] text-[var(--muted)]">
                      {task.subject} · {task.durationMinutes} min
                    </div>
                  </div>
                  <Badge tone={task.completed ? 'success' : 'info'}>
                    {task.completed ? 'Done' : task.scheduledTime}
                  </Badge>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Daily encouragement">
            <div className="text-2xl" aria-hidden="true">🌱</div>
            <p className="mt-2 text-sm font-medium leading-relaxed">
              “You don&apos;t have to know everything today. Just learn one clear concept step by step.”
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Compare only with where you started yesterday.
            </p>
          </Panel>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/student/exams"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-xs font-bold text-[var(--blue)] hover:bg-[var(--blue-soft)]"
        >
          <Play size={14} aria-hidden="true" /> Start a quick quiz
        </Link>
        <Link
          href="/student/progress"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-xs font-bold text-[var(--blue)] hover:bg-[var(--blue-soft)]"
        >
          <Star size={14} aria-hidden="true" /> View my achievements
        </Link>
        <Link
          href="/student/planner"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-xs font-bold text-[var(--blue)] hover:bg-[var(--blue-soft)]"
        >
          <CalendarCheck size={14} aria-hidden="true" /> Plan my study
        </Link>
      </div>
    </div>
  );
}
