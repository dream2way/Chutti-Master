'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { forgotPasswordSchema } from '@/lib/validation/schemas';
import { Alert } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Card';
import { TextField } from '@/components/ui/Input';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid email address.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { message?: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok) {
        setError(json.error?.message || 'Unable to process password reset request.');
      } else {
        setSuccessMessage(
          json.data?.message ||
            'If an account exists for that email address, recovery instructions have been sent.',
        );
      }
    } catch {
      setError('Network error while requesting password reset.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <Panel>
        <div className="mb-5 text-center">
          <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--blue-soft)] text-[var(--blue)]">
            <KeyRound size={22} aria-hidden="true" />
          </span>
          <h1 className="text-xl font-extrabold">Reset your password</h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Enter your registered email address to receive a password recovery link.
          </p>
        </div>

        {successMessage ? (
          <Alert tone="success" title="Check your email" className="mb-4">
            {successMessage}
          </Alert>
        ) : null}

        {error ? (
          <Alert tone="danger" title="Request error" className="mb-4">
            {error}
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <TextField
            label="Email address"
            name="email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            required
            requiredMark
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Sending...' : 'Send recovery link'}
          </Button>
        </form>

        <div className="mt-5 flex items-center justify-between border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">
          <Link href="/login" className="font-bold text-[var(--blue)] hover:underline">
            Back to Sign In
          </Link>
          <Link href="/reset-password" className="font-semibold text-[var(--muted)] hover:underline">
            Have a reset token?
          </Link>
        </div>
      </Panel>
    </div>
  );
}
