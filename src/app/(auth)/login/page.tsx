'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { loginSchema } from '@/lib/validation/schemas';
import { Alert } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Card';
import { TextField } from '@/components/ui/Input';

const DEV_DEMO_ACCOUNTS = [
  { role: 'Student (Class 1 Tamil)', email: 'tamil1.student@chuttimaster.local' },
  { role: 'Student (Class 8)', email: 'student@chuttimaster.local' },
  { role: 'Student (Class 10 Tamil)', email: 'tamil10.student@chuttimaster.local' },
  { role: 'Parent', email: 'parent@chuttimaster.local' },
  { role: 'Teacher', email: 'teacher@chuttimaster.local' },
  { role: 'Principal', email: 'principal@chuttimaster.local' },
  { role: 'Reviewer', email: 'reviewer@chuttimaster.local' },
  { role: 'Super Admin', email: 'admin@chuttimaster.local' },
];

function sanitizeNextPath(raw: string | null): string | null {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return null;
  return raw;
}

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ identifier?: string; password?: string }>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = loginSchema.safeParse({ identifier, password });
    if (!parsed.success) {
      const nextErrors: { identifier?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'identifier') nextErrors.identifier = issue.message;
        if (key === 'password') nextErrors.password = issue.message;
      }
      setFieldErrors(nextErrors);
      setErrorMessage(null);
      return;
    }

    setFieldErrors({});
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { redirectTo?: string };
        error?: { message?: string };
      };

      if (!res.ok || !json.ok) {
        setErrorMessage(json.error?.message || 'Unable to sign in. Please check your credentials.');
        setSubmitting(false);
        return;
      }

      const nextParam =
        typeof window !== 'undefined'
          ? sanitizeNextPath(new URLSearchParams(window.location.search).get('next'))
          : null;
      const target = nextParam ?? json.data?.redirectTo ?? '/student';
      router.push(target);
      router.refresh();
    } catch {
      setErrorMessage('Network error while signing in. Please try again.');
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <Panel>
        <div className="mb-5 text-center">
          <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--blue-soft)] text-[var(--blue)]">
            <LockKeyhole size={22} aria-hidden="true" />
          </span>
          <h1 className="text-xl font-extrabold">Sign in to Chutti Master AI</h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Role-aware portal access for Students, Parents, Teachers, and Schools.
          </p>
        </div>

        {errorMessage ? (
          <Alert tone="danger" title="Sign-in failed" className="mb-4">
            {errorMessage}
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <TextField
            label="Email address"
            name="identifier"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            requiredMark
            hint="Use your registered email address."
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            error={fieldErrors.identifier}
          />

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--text)]">
                Password <span aria-hidden="true" className="text-[var(--red)]">*</span>
              </span>
              <button
                type="button"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)] hover:underline cursor-pointer"
              >
                {showPassword ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                {showPassword ? 'Hide password' : 'Show password'}
              </button>
            </div>
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              minLength={8}
              aria-label="Password"
              aria-invalid={fieldErrors.password ? 'true' : 'false'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`cm-input ${fieldErrors.password ? 'user-invalid-fallback' : ''}`}
            />
            {fieldErrors.password ? (
              <div className="cm-field-error" data-force-visible="true">
                <span role="img" aria-label="Error">⚠️</span> {fieldErrors.password}
              </div>
            ) : null}
          </div>

          <div className="flex justify-end">
            <Link href="/forgot-password" className="text-xs font-semibold text-[var(--blue)] hover:underline">
              Forgot password?
            </Link>
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign in'}
          </Button>
        </form>

        {process.env.NODE_ENV !== 'production' ? (
          <div className="mt-5 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
              Local dev role quick-fill (password: ChuttiDemo@2026)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DEV_DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setIdentifier(acc.email);
                    setPassword('ChuttiDemo@2026');
                    setFieldErrors({});
                    setErrorMessage(null);
                  }}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
                >
                  {acc.role}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="mt-5 flex items-center justify-between border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">
          <span>New here?</span>
          <Link href="/register" className="font-bold text-[var(--blue)] hover:underline">
            Create an account
          </Link>
        </div>
      </Panel>
    </div>
  );
}
