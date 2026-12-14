import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { Panel } from '@/components/ui/Card';

export default function UnauthorizedPage() {
  return (
    <div className="mx-auto max-w-lg py-12">
      <Panel>
        <div className="text-center">
          <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--red-soft)] text-[var(--red)]">
            <ShieldAlert size={22} aria-hidden="true" />
          </span>
          <h1 className="text-xl font-extrabold">Access restricted for your role</h1>
          <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
            Your signed-in account does not have permission to view this portal. Each role is isolated
            to its authorized workspace both in the server session and PostgreSQL Row Level Security.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/"
              className="inline-flex min-h-10 items-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 text-xs font-bold text-[var(--text)] hover:bg-[var(--blue-soft)]"
            >
              Platform Overview
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-10 items-center rounded-xl bg-[var(--blue)] px-4 text-xs font-bold text-white hover:opacity-95"
            >
              Switch Account
            </Link>
          </div>
        </div>
      </Panel>
    </div>
  );
}
