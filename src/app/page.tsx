import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Bot,
  GraduationCap,
  Library,
  School,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Panel } from '@/components/ui/Card';

const PORTAL_CARDS = [
  {
    title: 'Student Workspace',
    description:
      'Personal AI Teacher, Tamil & English lessons, daily quizzes, study planner, and self-referenced progress.',
    href: '/student',
    cta: 'Open Student Dashboard',
    icon: <Bot size={20} />,
    badge: 'Classes UKG & 1–12',
  },
  {
    title: 'Parent Portal',
    description:
      'Verified linked-child progress, weekly reports, exam updates, and guardian approvals.',
    href: '/parent',
    cta: 'Preview Parent Portal',
    icon: <Users size={20} />,
    badge: 'Guardian-verified',
  },
  {
    title: 'Teacher Portal',
    description:
      'Assigned class management, homework review, and AI-assisted marking with teacher approval.',
    href: '/teacher',
    cta: 'Preview Teacher Portal',
    icon: <GraduationCap size={20} />,
    badge: 'Human-in-the-loop',
  },
  {
    title: 'Principal & School Portal',
    description:
      'School-wide academic reports, staff management, and school-specific syllabus approval.',
    href: '/principal',
    cta: 'Preview Principal Portal',
    icon: <School size={20} />,
    badge: 'Tenant-isolated',
  },
  {
    title: 'Curriculum Library',
    description:
      'Versioned TN State Board catalogue with copyright verification and 6-stage publishing workflow.',
    href: '/curriculum',
    cta: 'Open Curriculum Library',
    icon: <Library size={20} />,
    badge: 'Governance',
  },
  {
    title: 'Super Admin',
    description:
      'Platform operations, school verification queue, AI cost tracking, and audited admin controls.',
    href: '/admin',
    cta: 'Preview Super Admin',
    icon: <ShieldCheck size={20} />,
    badge: 'Audited',
  },
];

export default function HomePage() {
  return (
    <div>
      <PageHeader
        eyebrow="CHUTTI MASTER AI · PLATFORM OVERVIEW"
        title="One Student. One Personal AI Teacher."
        description="Curriculum-grounded AI learning built for Tamil Nadu State Board (Classes 1–12, Tamil & English medium) plus age-appropriate UKG early learning."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm font-bold text-[var(--text)] hover:bg-[var(--blue-soft)]"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--blue)] px-4 py-2 text-sm font-bold text-white hover:opacity-95"
            >
              Get Started <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        }
      />

      <section className="mb-6 flex flex-col justify-between gap-6 rounded-3xl bg-gradient-to-br from-[#123b91] via-[#2563eb] to-[#60a5fa] p-6 text-white sm:flex-row sm:items-center sm:p-8">
        <div className="max-w-xl">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
            <Sparkles size={14} aria-hidden="true" />
            <span>Tamil Nadu State Board · Classes UKG &amp; 1–12</span>
          </div>
          <h2 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Safe, step-by-step learning in Tamil &amp; English
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-blue-100">
            Built with hint-first teaching, Slow Learning Mode, strict textbook-provenance rules,
            role-isolated portals, and child-first privacy controls.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/student/ai-teacher"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#1d4ed8] shadow-sm hover:bg-blue-50"
            >
              Try AI Teacher Demo <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link
              href="/student"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/20"
            >
              <BookOpen size={15} aria-hidden="true" />
              Explore Student Dashboard
            </Link>
          </div>
        </div>
        <div aria-hidden="true" className="text-6xl select-none sm:text-7xl">
          🤖
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {PORTAL_CARDS.map((portal) => (
          <Panel key={portal.href} className="flex flex-col justify-between">
            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue)]">
                  {portal.icon}
                </span>
                <Badge>{portal.badge}</Badge>
              </div>
              <h2 className="text-base font-bold">{portal.title}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
                {portal.description}
              </p>
            </div>
            <div className="mt-4 pt-2">
              <Link
                href={portal.href}
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--blue-soft)] px-3 py-2 text-xs font-bold text-[var(--blue)] hover:bg-[var(--blue-badge)]"
              >
                {portal.cta} <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
