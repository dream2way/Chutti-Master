'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type {
  ClassLevel,
  EducationBoardCode,
  Medium,
  ProfileChangeRequestRecord,
  StudentProfileRecord,
} from '@/types/domain';
import {
  profileChangeRequestSchema,
  studentPreferencesSchema,
  studentProfileUpdateSchema,
} from '@/lib/validation/schemas';
import { PageHeader } from '@/components/layout/PageHeader';
import { ThemePreferenceControl } from '@/components/layout/ThemeToggle';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Card';
import { ModalDialog } from '@/components/ui/Dialog';
import { Alert } from '@/components/ui/Feedback';
import { SelectField, TextField } from '@/components/ui/Input';

interface ProfileHistoryItem {
  id: string;
  summary: string;
  changedBy: string;
  createdAt: string;
}

interface PendingParentLinkItem {
  parentUserId: string;
  parentName: string;
  parentEmail?: string;
}

export default function ProfilePage() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<StudentProfileRecord | null>(null);
  const [pendingRequests, setPendingRequests] = useState<ProfileChangeRequestRecord[]>([]);
  const [history, setHistory] = useState<ProfileHistoryItem[]>([]);
  const [pendingParents, setPendingParents] = useState<PendingParentLinkItem[]>([]);
  const [verifyingParentId, setVerifyingParentId] = useState<string | null>(null);

  const [preferSimpleExplanations, setPreferSimpleExplanations] = useState(true);
  const [slowLearningMode, setSlowLearningMode] = useState(false);
  const [enableReminders, setEnableReminders] = useState(true);
  const [reduceAnimations, setReduceAnimations] = useState(false);
  const [preferredLanguage, setPreferredLanguage] = useState<
    'Tamil + English' | 'Tamil' | 'English'
  >('Tamil + English');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [changeModalOpen, setChangeModalOpen] = useState(false);
  const [reqClassLevel, setReqClassLevel] = useState<ClassLevel>('8');
  const [reqMedium, setReqMedium] = useState<Medium>('english');
  const [reqBoard, setReqBoard] = useState<EducationBoardCode>('TN_STATE');
  const [reqSubjectGroup, setReqSubjectGroup] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [reqError, setReqError] = useState<string | null>(null);
  const [submittingChange, setSubmittingChange] = useState(false);

  const [dobInput, setDobInput] = useState('');
  const [savingDob, setSavingDob] = useState(false);
  const [dobNotice, setDobNotice] = useState<string | null>(null);

  async function loadProfile() {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/students/profile', { cache: 'no-store' });
      const json = (await res.json()) as {
        ok: boolean;
        data?: {
          profile: StudentProfileRecord;
          pendingRequests: ProfileChangeRequestRecord[];
          history: ProfileHistoryItem[];
          pendingParentLinks?: PendingParentLinkItem[];
        };
        error?: { message?: string };
      };
      if (res.ok && json.ok && json.data) {
        const p = json.data.profile;
        setProfile(p);
        setPendingRequests(json.data.pendingRequests);
        setHistory(json.data.history);
        setPendingParents(json.data.pendingParentLinks ?? []);
        setPreferSimpleExplanations(p.preferences.preferSimpleExplanations);
        setSlowLearningMode(p.preferences.slowLearningMode);
        setEnableReminders(p.preferences.enableReminders);
        setReduceAnimations(p.preferences.reduceAnimations);
        setPreferredLanguage(p.preferences.preferredExplanationLanguage);
        setReqClassLevel(p.classLevel);
        setReqMedium(p.medium);
        setReqBoard(p.boardCode);
        setReqSubjectGroup(p.subjectGroup ?? '');
        setDobInput(p.dateOfBirth ?? '');
      } else {
        setErrorNotice(json.error?.message || 'Unable to load student profile.');
      }
    } catch {
      setErrorNotice('Network error while loading profile.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProfile();
  }, []);

  async function handleSavePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = studentPreferencesSchema.safeParse({
      preferSimpleExplanations,
      slowLearningMode,
      enableReminders,
      reduceAnimations,
      preferredExplanationLanguage: preferredLanguage,
    });
    if (!parsed.success) return;

    setSavingPrefs(true);
    setSavedNotice(null);
    setErrorNotice(null);
    try {
      const res = await fetch('/api/v1/students/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as { ok: boolean; error?: { message?: string } };
      if (!res.ok || !json.ok) {
        setErrorNotice(json.error?.message || 'Unable to save preferences.');
      } else {
        setSavedNotice(
          `Saved learning preferences (${parsed.data.preferredExplanationLanguage}, Slow Mode: ${parsed.data.slowLearningMode ? 'On' : 'Off'}).`,
        );
      }
    } catch {
      setErrorNotice('Network error while saving preferences.');
    } finally {
      setSavingPrefs(false);
    }
  }

  async function handleRequestChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = profileChangeRequestSchema.safeParse({
      boardCode: reqBoard !== profile?.boardCode ? reqBoard : undefined,
      classLevel: reqClassLevel !== profile?.classLevel ? reqClassLevel : undefined,
      medium: reqMedium !== profile?.medium ? reqMedium : undefined,
      subjectGroup:
        (reqClassLevel === '11' || reqClassLevel === '12') && reqSubjectGroup.trim()
          ? reqSubjectGroup.trim()
          : undefined,
      reason: reqReason,
    });

    if (!parsed.success) {
      setReqError(parsed.error.issues[0]?.message ?? 'Please check the change details.');
      return;
    }

    setReqError(null);
    setSubmittingChange(true);
    try {
      const res = await fetch('/api/v1/students/profile/change-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { request: ProfileChangeRequestRecord };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setReqError(json.error?.message || 'Could not submit change request.');
        setSubmittingChange(false);
        return;
      }

      setPendingRequests((prev) => [json.data!.request, ...prev]);
      setReqReason('');
      setChangeModalOpen(false);
      setSavedNotice('Curriculum profile change request sent for parent/guardian approval.');
    } catch {
      setReqError('Network error while submitting change request.');
    } finally {
      setSubmittingChange(false);
    }
  }

  async function handleSaveDob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = studentProfileUpdateSchema.safeParse({ dateOfBirth: dobInput });
    if (!parsed.success) {
      setErrorNotice(parsed.error.issues[0]?.message ?? 'Invalid date of birth.');
      return;
    }

    setSavingDob(true);
    setErrorNotice(null);
    setDobNotice(null);
    try {
      const res = await fetch('/api/v1/students/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { dateOfBirth: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setErrorNotice(json.error?.message || 'Unable to update date of birth.');
      } else {
        setDobNotice(`Date of birth updated (${json.data.dateOfBirth}).`);
        await loadProfile();
      }
    } catch {
      setErrorNotice('Network error while saving date of birth.');
    } finally {
      setSavingDob(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="YOUR ACCOUNT"
        title="My Profile &amp; Preferences"
        description="View your enrolled curriculum details and customize how your AI Personal Teacher explains lessons."
        action={
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setChangeModalOpen(true)}
            disabled={loading || !profile}
          >
            Request class / medium change
          </Button>
        }
      />

      {errorNotice ? (
        <Alert tone="danger" title="Profile notice" className="mb-5">
          {errorNotice}
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Panel title="Student curriculum profile">
            {loading ? (
              <p className="text-xs text-[var(--muted)]">Loading student profile...</p>
            ) : !profile ? (
              <div className="space-y-3">
                <p className="text-xs text-[var(--muted)]">
                  Unable to load your student profile right now.
                </p>
                <Button size="sm" variant="secondary" onClick={() => void loadProfile()}>
                  Retry
                </Button>
              </div>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField label="Student name" value={profile.fullName} readOnly />
                  <TextField
                    label="Education board"
                    value={profile.boardCode === 'TN_STATE' ? 'Tamil Nadu State Board' : profile.boardCode}
                    readOnly
                  />
                  <TextField
                    label="Medium"
                    value={profile.medium === 'tamil' ? 'Tamil Medium' : 'English Medium'}
                    readOnly
                  />
                  <TextField
                    label="Class"
                    value={profile.classLevel === 'UKG' ? 'UKG (Early Learning)' : `Class ${profile.classLevel}`}
                    readOnly
                  />
                  <TextField label="Academic year" value={profile.academicYear} readOnly />
                  <TextField
                    label="Verified guardian"
                    value={
                      profile.verifiedParentNames.length > 0
                        ? profile.verifiedParentNames.join(', ')
                        : 'Pending guardian link'
                    }
                    readOnly
                  />
                </div>
                {profile.subjectGroup ? (
                  <div className="mt-4">
                    <TextField label="Class 11/12 Subject Group" value={profile.subjectGroup} readOnly />
                  </div>
                ) : null}
                <form onSubmit={handleSaveDob} className="mt-4 flex flex-wrap items-end gap-3">
                  <div className="min-w-48 flex-1">
                    <TextField
                      label="Date of birth"
                      type="date"
                      value={dobInput}
                      onChange={(e) => setDobInput(e.target.value)}
                      hint="Used for age-appropriate safety and UKG/school eligibility."
                      required
                    />
                  </div>
                  <Button type="submit" size="sm" variant="secondary" disabled={savingDob}>
                    {savingDob ? 'Saving...' : 'Save DOB'}
                  </Button>
                </form>
                {dobNotice ? (
                  <Alert tone="success" title="Date of birth saved" className="mt-3">
                    {dobNotice}
                  </Alert>
                ) : null}
                <Alert tone="info" title="Curriculum change safeguard" className="mt-4">
                  Changing board, class, medium, or Class 11–12 subject group requires verified parent/guardian
                  approval and preserves profile-change history.
                </Alert>
                {pendingParents.length > 0 ? (
                  <div className="mt-4 rounded-xl border border-[var(--line)] p-3">
                    <div className="text-xs font-bold">Pending guardian link verification</div>
                    <ul className="mt-2 space-y-2">
                      {pendingParents.map((parent) => (
                        <li key={parent.parentUserId} className="flex items-center justify-between gap-2 text-xs">
                          <span>
                            {parent.parentName}
                            {parent.parentEmail ? ` (${parent.parentEmail})` : ''}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={verifyingParentId === parent.parentUserId}
                            onClick={async () => {
                              setVerifyingParentId(parent.parentUserId);
                              setErrorNotice(null);
                              try {
                                const verifyRes = await fetch('/api/v1/parents/children', {
                                  method: 'PATCH',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ parentUserId: parent.parentUserId }),
                                });
                                if (!verifyRes.ok) {
                                  const errJson = (await verifyRes.json().catch(() => null)) as {
                                    error?: { message?: string };
                                  } | null;
                                  setErrorNotice(errJson?.error?.message || 'Unable to verify guardian link.');
                                } else {
                                  setSavedNotice(`Verified guardian link for ${parent.parentName}.`);
                                  await loadProfile();
                                }
                              } catch {
                                setErrorNotice('Network error while verifying guardian link.');
                              } finally {
                                setVerifyingParentId(null);
                              }
                            }}
                          >
                            {verifyingParentId === parent.parentUserId ? 'Verifying...' : 'Verify guardian'}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            )}
          </Panel>

          {pendingRequests.length > 0 || history.length > 0 ? (
            <Panel title="Profile change requests &amp; history">
              <ul className="divide-y divide-[var(--line)]">
                {pendingRequests.map((req) => (
                  <li key={req.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                    <div>
                      <div className="text-xs font-bold">
                        Requested: {JSON.stringify(req.requestedChanges)}
                      </div>
                      {req.reason ? (
                        <div className="text-[11px] text-[var(--muted)]">{req.reason}</div>
                      ) : null}
                    </div>
                    <Badge tone="warning">Pending parent approval</Badge>
                  </li>
                ))}
                {history.map((item) => (
                  <li key={item.id} className="py-2.5 last:pb-0 text-xs">
                    <div className="font-semibold">{item.summary}</div>
                    <div className="text-[11px] text-[var(--muted)]">Approved by {item.changedBy}</div>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>

        <Panel title="Learning &amp; appearance preferences">
          <form onSubmit={handleSavePreferences} className="space-y-4">
            {savedNotice ? (
              <Alert tone="success" title="Preferences updated">
                {savedNotice}
              </Alert>
            ) : null}

            <fieldset className="space-y-2.5 rounded-xl border border-[var(--line)] p-3">
              <legend className="px-1 text-xs font-bold">AI Teacher style</legend>
              <label className="flex items-center gap-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={preferSimpleExplanations}
                  onChange={(e) => setPreferSimpleExplanations(e.target.checked)}
                  className="h-4 w-4"
                />
                <span>Prefer simple step-by-step explanations</span>
              </label>
              <label className="flex items-center gap-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={slowLearningMode}
                  onChange={(e) => setSlowLearningMode(e.target.checked)}
                  className="h-4 w-4"
                />
                <span>Default to Slow Learning Mode (smaller steps &amp; extra encouragement)</span>
              </label>
              <label className="flex items-center gap-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={enableReminders}
                  onChange={(e) => setEnableReminders(e.target.checked)}
                  className="h-4 w-4"
                />
                <span>Enable daily study reminders</span>
              </label>
              <label className="flex items-center gap-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={reduceAnimations}
                  onChange={(e) => setReduceAnimations(e.target.checked)}
                  className="h-4 w-4"
                />
                <span>Reduce non-essential motion</span>
              </label>
            </fieldset>

            <SelectField
              label="Preferred explanation language"
              value={preferredLanguage}
              onChange={(e) =>
                setPreferredLanguage(e.target.value as 'Tamil + English' | 'Tamil' | 'English')
              }
            >
              <option value="Tamil + English">Tamil + English</option>
              <option value="Tamil">Tamil</option>
              <option value="English">English</option>
            </SelectField>

            <ThemePreferenceControl />

            <Button type="submit" disabled={savingPrefs || loading || !profile}>
              {savingPrefs ? 'Saving...' : 'Save preferences'}
            </Button>
          </form>

          <div className="mt-6 border-t border-[var(--line)] pt-4">
            <h3 className="text-xs font-bold">Privacy &amp; data controls</h3>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Export your profile and learning metadata or purge stored AI conversation turns and
              uploaded homework media at any time.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a
                href="/api/v1/account/data"
                download="chutti-account-export.json"
                className="inline-flex min-h-9 items-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--text)] hover:bg-[var(--blue-soft)]"
              >
                Export learning data (JSON)
              </a>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={async () => {
                  setErrorNotice(null);
                  setSavedNotice(null);
                  try {
                    const res = await fetch('/api/v1/account/data', {
                      method: 'DELETE',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ confirmed: true, reason: 'student_profile_purge' }),
                    });
                    const json = (await res.json().catch(() => null)) as {
                      ok?: boolean;
                      error?: { message?: string };
                    } | null;
                    if (res.ok && json?.ok) {
                      setSavedNotice('AI conversation history and uploaded media metadata deleted.');
                    } else {
                      setErrorNotice(json?.error?.message || 'Unable to delete AI chat & media history.');
                    }
                  } catch {
                    setErrorNotice('Network error while deleting AI chat & media history.');
                  }
                }}
              >
                Delete AI chat &amp; media history
              </Button>
            </div>
          </div>
        </Panel>
      </div>

      <ModalDialog
        open={changeModalOpen}
        onClose={() => setChangeModalOpen(false)}
        title="Request curriculum profile change"
        footer={
          <>
            <Button variant="secondary" onClick={() => setChangeModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="profile-change-form" disabled={submittingChange}>
              {submittingChange ? 'Submitting...' : 'Send to parent'}
            </Button>
          </>
        }
      >
        <form id="profile-change-form" onSubmit={handleRequestChange} noValidate className="space-y-3.5">
          {reqError ? (
            <Alert tone="danger" title="Validation error">
              {reqError}
            </Alert>
          ) : null}
          <SelectField
            label="Education board"
            value={reqBoard}
            onChange={(e) => setReqBoard(e.target.value as EducationBoardCode)}
          >
            <option value="TN_STATE">Tamil Nadu State Board</option>
            <option value="CBSE">CBSE (Future catalogue)</option>
            <option value="ICSE">ICSE (Future catalogue)</option>
          </SelectField>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label="Class"
              value={reqClassLevel}
              onChange={(e) => setReqClassLevel(e.target.value as ClassLevel)}
            >
              <option value="UKG">UKG (Early Learning)</option>
              {(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] as ClassLevel[]).map(
                (cls) => (
                  <option key={cls} value={cls}>
                    Class {cls}
                  </option>
                ),
              )}
            </SelectField>
            <SelectField
              label="Medium"
              value={reqMedium}
              onChange={(e) => setReqMedium(e.target.value as Medium)}
            >
              <option value="english">English</option>
              <option value="tamil">Tamil</option>
            </SelectField>
          </div>
          {reqClassLevel === '11' || reqClassLevel === '12' ? (
            <TextField
              label="Class 11 / 12 Subject Group"
              placeholder="e.g., Bio-Maths / Computer Science / Commerce"
              value={reqSubjectGroup}
              onChange={(e) => setReqSubjectGroup(e.target.value)}
            />
          ) : null}
          <TextField
            label="Reason for change"
            placeholder="e.g., Promoted to next class / switched to Tamil medium"
            value={reqReason}
            onChange={(e) => setReqReason(e.target.value)}
            required
            requiredMark
          />
        </form>
      </ModalDialog>
    </div>
  );
}
