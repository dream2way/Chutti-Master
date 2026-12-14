import Link from 'next/link';
import { Panel } from '@/components/ui/Card';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg py-12">
      <Panel>
        <div className="text-center">
          <div className="text-4xl" aria-hidden="true">🧭</div>
          <h1 className="mt-3 text-xl font-extrabold">Page not found</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            That learning page does not exist or has moved to the updated portal structure.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              href="/student"
              className="inline-flex min-h-11 items-center rounded-xl bg-[var(--blue)] px-4 py-2 text-sm font-bold text-white"
            >
              Go to Student Dashboard
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--line)] bg-[var(--blue-soft)] px-4 py-2 text-sm font-bold text-[var(--blue)]"
            >
              Platform Home
            </Link>
          </div>
        </div>
      </Panel>
    </div>
  );
}
