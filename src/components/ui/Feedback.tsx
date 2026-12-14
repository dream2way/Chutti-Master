import type { ReactNode } from 'react';

export type AlertTone = 'info' | 'success' | 'warning' | 'danger';

const ALERT_CLASSES: Record<AlertTone, string> = {
  info: 'border-[var(--blue-badge)] bg-[var(--blue-soft)] text-[var(--text)]',
  success: 'border-transparent bg-[var(--green-soft)] text-[var(--text)]',
  warning: 'border-transparent bg-[var(--amber-soft)] text-[var(--text)]',
  danger: 'border-transparent bg-[var(--red-soft)] text-[var(--text)]',
};

export function Alert({
  tone = 'info',
  title,
  children,
  className = '',
}: {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`rounded-xl border p-4 text-sm ${ALERT_CLASSES[tone]} ${className}`}
    >
      {title ? <div className="mb-1 font-bold">{title}</div> : null}
      <div className="text-xs leading-relaxed text-[var(--muted)]">{children}</div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--line)] bg-[var(--blue-soft)] p-8 text-center">
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--surface)] text-2xl shadow-sm">
        {icon}
      </div>
      <h3 className="text-sm font-bold">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[var(--muted)]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function SkeletonBlock({ className = 'h-6 w-full' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-[var(--line)] ${className}`}
    />
  );
}
