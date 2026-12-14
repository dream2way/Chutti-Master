import type { ReactNode } from 'react';

export type BadgeTone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

const TONE_CLASSES: Record<BadgeTone, string> = {
  info: 'bg-[var(--blue-soft)] text-[var(--blue)] border-[var(--blue-badge)]',
  success: 'bg-[var(--green-soft)] text-[var(--green)] border-transparent',
  warning: 'bg-[var(--amber-soft)] text-[var(--amber)] border-transparent',
  danger: 'bg-[var(--red-soft)] text-[var(--red)] border-transparent',
  neutral: 'bg-[var(--bg)] text-[var(--muted)] border-[var(--line)]',
};

export function Badge({
  tone = 'info',
  children,
  className = '',
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
