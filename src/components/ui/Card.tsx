import Link from 'next/link';
import type { ReactNode } from 'react';

export function Panel({
  title,
  actionLabel,
  actionHref,
  actionNode,
  children,
  className = '',
}: {
  title?: string;
  actionLabel?: string;
  actionHref?: string;
  actionNode?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] ${className}`}
    >
      {title || actionLabel || actionNode ? (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title ? <h2 className="text-base font-bold tracking-tight">{title}</h2> : <span />}
          {actionHref && actionLabel ? (
            <Link
              href={actionHref}
              className="text-xs font-bold text-[var(--blue)] hover:underline"
            >
              {actionLabel}
            </Link>
          ) : (
            actionNode
          )}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function StatCard({
  icon,
  label,
  value,
  note,
  noteTone = 'success',
}: {
  icon: ReactNode;
  label: string;
  value: string;
  note: string;
  noteTone?: 'success' | 'muted';
}) {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)]">
      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--muted)]">
        <span>{label}</span>
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue)]">
          {icon}
        </span>
      </div>
      <div className="mt-3 text-2xl font-extrabold tracking-tight">{value}</div>
      <div
        className={`mt-1 text-xs font-medium ${
          noteTone === 'success' ? 'text-[var(--green)]' : 'text-[var(--muted)]'
        }`}
      >
        {note}
      </div>
    </div>
  );
}
