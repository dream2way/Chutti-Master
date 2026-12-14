'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { UserPlus } from 'lucide-react';
import { registerSchema, verifyOtpSchema } from '@/lib/validation/schemas';
import { Alert } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Card';
import { SelectField, TextField } from '@/components/ui/Input';

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'student' | 'parent' | 'teacher' | 'school_admin'>('student');
  const [password, setPassword] = useState('');
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [verificationStep, setVerificationStep] = useState(false);
  const [otpToken, setOtpToken] = useState('');
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = registerSchema.safeParse({
      fullName,
      email,
      role,
      password,
      guardianConsent,
    });

    const nextErrors: Record<string, string> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
    }
    if (role === 'student' && !guardianConsent) {
      nextErrors.guardianConsent =
        'Student accounts require verified parent/guardian consent before activation.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setServerError(null);
      return;
    }

    setErrors({});
    setServerError(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { verificationRequired?: boolean; redirectTo?: string };
        error?: { message?: string };
      };

      if (!res.ok || !json.ok) {
        setServerError(json.error?.message || 'Unable to register right now.');
        setSubmitting(false);
        return;
      }

      if (json.data?.verificationRequired) {
        setVerificationStep(true);
        setSubmitting(false);
        return;
      }

      router.push(json.data?.redirectTo ?? '/student');
      router.refresh();
    } catch {
      setServerError('Network error while creating account.');
      setSubmitting(false);
    }
  }

  async function handleVerifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = verifyOtpSchema.safeParse({
      email,
      token: otpToken,
      type: 'signup',
    });
    if (!parsed.success) {
      setServerError(parsed.error.issues[0]?.message ?? 'Enter a valid verification code.');
      return;
    }

    setServerError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as { ok: boolean; error?: { message?: string } };
      if (!res.ok || !json.ok) {
        setServerError(json.error?.message || 'Verification failed.');
        setSubmitting(false);
        return;
      }
      setVerifyMessage('Email verified! Redirecting to sign in...');
      setTimeout(() => router.push('/login'), 1000);
    } catch {
      setServerError('Network error during verification.');
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-10">
      <Panel>
        <div className="mb-5 text-center">
          <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--blue-soft)] text-[var(--blue)]">
            <UserPlus size={22} aria-hidden="true" />
          </span>
          <h1 className="text-xl font-extrabold">
            {verificationStep ? 'Verify your email address' : 'Create your Chutti Master AI account'}
          </h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Principal, Curriculum Reviewer, and Super Admin accounts are provisioned through verified invitation.
          </p>
        </div>

        {serverError ? (
          <Alert tone="danger" title="Registration error" className="mb-4">
            {serverError}
          </Alert>
        ) : null}

        {verifyMessage ? (
          <Alert tone="success" title="Verified" className="mb-4">
            {verifyMessage}
          </Alert>
        ) : null}

        {verificationStep ? (
          <form onSubmit={handleVerifyOtp} noValidate className="space-y-4">
            <Alert tone="info" title="Check your inbox">
              We sent a verification code to <strong>{email}</strong>. Enter the code below to activate
              your account.
            </Alert>
            <TextField
              label="Verification code"
              name="token"
              type="text"
              inputMode="numeric"
              required
              requiredMark
              value={otpToken}
              onChange={(e) => setOtpToken(e.target.value)}
            />
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Verifying...' : 'Verify email'}
            </Button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <SelectField
              label="Account role"
              name="role"
              required
              requiredMark
              value={role}
              onChange={(e) =>
                setRole(e.target.value as 'student' | 'parent' | 'teacher' | 'school_admin')
              }
            >
              <option value="student">Student (Classes UKG &amp; 1–12)</option>
              <option value="parent">Parent / Guardian</option>
              <option value="teacher">Teacher</option>
              <option value="school_admin">School Registration</option>
            </SelectField>

            <TextField
              label="Full name"
              name="fullName"
              type="text"
              autoComplete="name"
              required
              requiredMark
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              error={errors.fullName}
            />

            <TextField
              label="Email address"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              requiredMark
              hint="Format: you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
            />

            <TextField
              label="Password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              requiredMark
              minLength={8}
              hint="At least 8 characters with uppercase, lowercase, a number, and a special character."
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
            />

            {role === 'student' ? (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--blue-soft)] p-3.5">
                <label className="flex items-start gap-2.5 text-xs leading-relaxed">
                  <input
                    type="checkbox"
                    checked={guardianConsent}
                    onChange={(e) => setGuardianConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0"
                  />
                  <span>
                    I confirm a parent or legal guardian has reviewed and consented to creating this
                    student learning profile.
                  </span>
                </label>
                {errors.guardianConsent ? (
                  <div className="mt-2 text-xs font-semibold text-[var(--red)]">
                    ⚠️ {errors.guardianConsent}
                  </div>
                ) : null}
              </div>
            ) : null}

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Creating account...' : 'Continue registration'}
            </Button>
          </form>
        )}

        <div className="mt-5 flex items-center justify-between border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">
          <span>Already registered?</span>
          <Link href="/login" className="font-bold text-[var(--blue)] hover:underline">
            Sign in
          </Link>
        </div>
      </Panel>
    </div>
  );
}
