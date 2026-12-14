'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { resetPasswordSchema } from '@/lib/validation/schemas';
import { Alert } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Card';
import { TextField } from '@/components/ui/Input';

export default function ResetPasswordPage() {
  const [accessToken, setAccessToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const searchParams = new URLSearchParams(window.location.search);
    const tokenFromUrl = hashParams.get('access_token') || searchParams.get('access_token');
    if (tokenFromUrl) {
      setAccessToken(tokenFromUrl);
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = resetPasswordSchema.safeParse({ accessToken, newPassword });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the recovery token and password.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/auth/reset-password', {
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
        setError(json.error?.message || 'Unable to update password.');
      } else {
        setSuccessMessage(json.data?.message || 'Password updated successfully.');
      }
    } catch {
      setError('Network error while updating password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <Panel>
        <div className="mb-5 text-center">
          <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--blue-soft)] text-[var(--blue)]">
            <ShieldCheck size={22} aria-hidden="true" />
          </span>
          <h1 className="text-xl font-extrabold">Set a new password</h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Paste your recovery token and choose a strong new password.
          </p>
        </div>

        {successMessage ? (
          <Alert tone="success" title="Password updated" className="mb-4">
            {successMessage}{' '}
            <Link href="/login" className="font-bold underline">
              Sign in now
            </Link>
          </Alert>
        ) : null}

        {error ? (
          <Alert tone="danger" title="Reset failed" className="mb-4">
            {error}
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <TextField
            label="Recovery token"
            name="accessToken"
            type="text"
            required
            requiredMark
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
          />
          <TextField
            label="New password"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            required
            requiredMark
            minLength={8}
            hint="At least 8 characters with uppercase, lowercase, a number, and a special character."
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Updating...' : 'Update password'}
          </Button>
        </form>

        <div className="mt-5 border-t border-[var(--line)] pt-4 text-center text-xs text-[var(--muted)]">
          <Link href="/login" className="font-bold text-[var(--blue)] hover:underline">
            Return to Sign In
          </Link>
        </div>
      </Panel>
    </div>
  );
}
