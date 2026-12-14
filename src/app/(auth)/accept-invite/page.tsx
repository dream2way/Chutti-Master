'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { accountInvitationAcceptSchema } from '@/lib/validation/schemas';
import { Alert } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Card';
import { TextField } from '@/components/ui/Input';

function AcceptInviteForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [token, setToken] = useState(params.get('token') ?? '');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = accountInvitationAcceptSchema.safeParse({
      token,
      fullName,
      password,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Verify all fields.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/invitations/accept', {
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
        setError(json.error?.message || 'Unable to accept invitation.');
        setSubmitting(false);
        return;
      }
      router.push(json.data?.redirectTo ?? '/login');
      router.refresh();
    } catch {
      setError('Network error while activating your invitation.');
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md py-6">
      <Panel title="Accept staff or admin invitation">
        <p className="mb-4 text-xs text-[var(--muted)]">
          Activate your invited Principal, School Admin, Teacher, Curriculum Reviewer, or Super Admin
          account using the invitation token sent by your administrator.
        </p>

        {error ? (
          <Alert tone="danger" title="Activation failed" className="mb-4">
            {error}
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          <TextField
            label="Invitation token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Paste invitation token"
            required
          />
          <TextField
            label="Full name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Dr. Sundar V."
            required
          />
          <TextField
            label="Create password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint="At least 8 characters with uppercase, lowercase, number, and symbol."
            required
          />
          <Button type="submit" className="w-full" disabled={submitting}>
            <KeyRound size={16} aria-hidden="true" />
            {submitting ? 'Activating account...' : 'Activate invited account'}
          </Button>
        </form>

        <p className="mt-4 text-center text-xs text-[var(--muted)]">
          Already activated?{' '}
          <Link href="/login" className="font-bold text-[var(--blue)] hover:underline">
            Sign in
          </Link>
        </p>
      </Panel>
    </div>
  );
}

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-md py-6 text-xs text-[var(--muted)]">Loading...</div>}>
      <AcceptInviteForm />
    </Suspense>
  );
}
