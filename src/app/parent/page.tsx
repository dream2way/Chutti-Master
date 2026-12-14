'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, CheckCircle2, ClipboardList, Link2, ShieldCheck, Users } from 'lucide-react';
import type { ProfileChangeRequestRecord } from '@/types/domain';
import { parentLinkStudentSchema } from '@/lib/validation/schemas';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel, StatCard } from '@/components/ui/Card';
import { ModalDialog } from '@/components/ui/Dialog';
import { Alert, EmptyState } from '@/components/ui/Feedback';
import { TextField } from '@/components/ui/Input';
import { ProgressBar } from '@/components/ui/Progress';
import { DataTable } from '@/components/ui/Table';

interface LinkedChild {
  studentUserId: string;
  fullName: string;
  email: string;
  classLevel: string;
  medium: string;
  boardCode: string;
  academicYear: string;
  weeklyProgress: number;
  upcomingExam: string;
  verified: boolean;
  pendingRequests: ProfileChangeRequestRecord[];
}

interface ChildReport {
  period: 'weekly' | 'monthly';
  periodStart: string;
  periodEnd: string;
  completedLessons: number;
  studyHours: number;
  homeworkCompletion: string;
  aiTutorSessionsCount?: number;
  englishPracticeCount?: number;
  topicsNeedingSupport: string[];
  encouragementSummary: string;
  recentExams?: Array<{
    submissionId: string;
    examTitle: string;
    subject: string;
    scoreLabel: string;
    status: string;
    teacherNotes?: string;
    submittedAt?: string;
  }>;
}

export default function ParentPortalPage() {
  const [children, setChildren] = useState<LinkedChild[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const [reportPeriod, setReportPeriod] = useState<'weekly' | 'monthly'>('weekly');
  const [childReport, setChildReport] = useState<ChildReport | null>(null);
  const [whatsappConsented, setWhatsappConsented] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState({
    inAppEnabled: true,
    emailEnabled: true,
    whatsappConsented: false,
    pushEnabled: false,
  });
  const [planName, setPlanName] = useState('Free Starter Plan');
  const [subscriptionStatus, setSubscriptionStatus] = useState<'active' | 'cancelled' | 'expired'>('active');
  const [reviewTarget, setReviewTarget] = useState<ProfileChangeRequestRecord | null>(null);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [studentEmail, setStudentEmail] = useState('');
  const [banner, setBanner] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadChildren() {
    setLoading(true);
    try {
      const [childRes, subRes, notifRes] = await Promise.all([
        fetch('/api/v1/parents/children', { cache: 'no-store' }),
        fetch('/api/v1/subscriptions', { cache: 'no-store' }),
        fetch('/api/v1/notifications', { cache: 'no-store' }),
      ]);
      const childJson = (await childRes.json()) as {
        ok: boolean;
        data?: { children: LinkedChild[] };
        error?: { message?: string };
      };
      if (childRes.ok && childJson.ok && childJson.data) {
        setChildren(childJson.data.children);
        setSelectedChildId((prev) => prev ?? childJson.data!.children[0]?.studentUserId ?? null);
      } else {
        setBanner({ tone: 'danger', text: childJson.error?.message || 'Unable to load linked children.' });
      }

      if (subRes.ok) {
        const subJson = (await subRes.json()) as {
          ok: boolean;
          data?: {
            subscription: { planCode: string; status: 'active' | 'cancelled' | 'expired' };
            plans: Array<{ code: string; name: string }>;
          };
        };
        if (subJson.ok && subJson.data) {
          setSubscriptionStatus(subJson.data.subscription.status);
          const matched = subJson.data.plans.find(
            (p) => p.code === subJson.data!.subscription.planCode,
          );
          if (matched) setPlanName(matched.name);
        }
      }

      if (notifRes.ok) {
        const notifJson = (await notifRes.json()) as {
          ok: boolean;
          data?: {
            preferences: {
              inAppEnabled?: boolean;
              emailEnabled?: boolean;
              whatsappConsented: boolean;
              pushEnabled?: boolean;
            };
          };
        };
        if (notifJson.ok && notifJson.data) {
          const prefs = {
            inAppEnabled: notifJson.data.preferences.inAppEnabled ?? true,
            emailEnabled: notifJson.data.preferences.emailEnabled ?? true,
            whatsappConsented: notifJson.data.preferences.whatsappConsented,
            pushEnabled: notifJson.data.preferences.pushEnabled ?? false,
          };
          setNotifPrefs(prefs);
          setWhatsappConsented(prefs.whatsappConsented);
        }
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while loading parent dashboard.' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadChildren();
  }, []);

  const selectedChild =
    children.find((c) => c.studentUserId === selectedChildId) ?? children[0] ?? null;

  useEffect(() => {
    if (!selectedChild) return;
    let active = true;
    fetch(
      `/api/v1/reports/parent?studentId=${encodeURIComponent(selectedChild.studentUserId)}&period=${reportPeriod}`,
      { cache: 'no-store' },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { ok?: boolean; data?: { report: ChildReport } } | null) => {
        if (active && json?.ok && json.data) {
          setChildReport(json.data.report);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [selectedChild, reportPeriod]);

  const totalPending = children.reduce((acc, c) => acc + c.pendingRequests.length, 0);

  async function toggleWhatsAppConsent(nextVal: boolean) {
    const nextPrefs = {
      ...notifPrefs,
      whatsappConsented: nextVal,
    };
    try {
      const res = await fetch('/api/v1/notifications/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextPrefs),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (res.ok) {
        setNotifPrefs(nextPrefs);
        setWhatsappConsented(nextVal);
        setBanner({
          tone: 'success',
          text: nextVal
            ? 'WhatsApp alerts consented and enabled.'
            : 'WhatsApp consent withdrawn; notifications remain in-app/email only.',
        });
      } else {
        setBanner({ tone: 'danger', text: json?.error?.message || 'Unable to update WhatsApp preferences.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while updating notification preferences.' });
    }
  }

  async function handleDecision(decision: 'approved' | 'rejected') {
    if (!reviewTarget) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/parents/approvals/${reviewTarget.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      const json = (await res.json()) as { ok: boolean; error?: { message?: string } };
      if (!res.ok || !json.ok) {
        setBanner({ tone: 'danger', text: json.error?.message || 'Could not record decision.' });
      } else {
        setBanner({
          tone: 'success',
          text: `Request ${decision} for ${reviewTarget.studentName} and audited.`,
        });
        await loadChildren();
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while processing approval.' });
    } finally {
      setBusy(false);
      setReviewTarget(null);
    }
  }

  async function handleLinkChild(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parentLinkStudentSchema.safeParse({ studentEmail });
    if (!parsed.success) {
      setBanner({ tone: 'danger', text: parsed.error.issues[0]?.message ?? 'Enter a valid student email.' });
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/v1/parents/children', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { studentName: string; verified: boolean };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok) {
        setBanner({ tone: 'danger', text: json.error?.message || 'Unable to link student.' });
      } else {
        setBanner({
          tone: 'success',
          text: json.data?.verified
            ? `Linked and verified ${json.data.studentName}.`
            : `Link request created for ${json.data?.studentName}.`,
        });
        setStudentEmail('');
        setLinkModalOpen(false);
        await loadChildren();
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while linking child.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleSubscriptionAction(action: 'renew' | 'cancel') {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/subscriptions/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason: 'parent_portal_action' }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { subscription: { status: 'active' | 'cancelled' | 'expired' } };
        error?: { message?: string };
      };
      if (res.ok && json.ok && json.data) {
        setSubscriptionStatus(json.data.subscription.status);
        setBanner({
          tone: 'success',
          text:
            action === 'cancel'
              ? 'Subscription cancelled. You can renew anytime.'
              : 'Subscription renewed and active.',
        });
      } else {
        setBanner({ tone: 'danger', text: json.error?.message || 'Unable to update subscription.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while updating subscription.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleStartUpgradeOrder() {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/payments/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planCode: 'parent-yearly', method: 'upi' }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { order: { id: string; amountPaise: number } };
        error?: { message?: string };
      };
      if (res.ok && json.ok && json.data) {
        setBanner({
          tone: 'success',
          text: `Created UPI payment order ${json.data.order.id} (₹${(json.data.order.amountPaise / 100).toFixed(0)}). Confirmation completes via signed gateway webhook.`,
        });
      } else {
        setBanner({ tone: 'danger', text: json.error?.message || 'Unable to create upgrade payment order.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while creating payment order.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="CHUTTI MASTER AI · PARENT PORTAL"
        title="Parent Dashboard"
        description="Monitor only your verified linked children's learning habits, reports, and approval requests."
        action={
          <div className="flex flex-wrap gap-2">
            {children.map((child) => (
              <Button
                key={child.studentUserId}
                size="sm"
                variant={child.studentUserId === selectedChild?.studentUserId ? 'primary' : 'secondary'}
                onClick={() => setSelectedChildId(child.studentUserId)}
              >
                {child.fullName}
              </Button>
            ))}
            <Button size="sm" variant="secondary" onClick={() => setLinkModalOpen(true)}>
              <Link2 size={14} aria-hidden="true" /> Link child
            </Button>
          </div>
        }
      />

      {banner ? (
        <Alert tone={banner.tone} title="Parent action" className="mb-5">
          {banner.text}
        </Alert>
      ) : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={<Users size={18} aria-hidden="true" />}
          label="Verified linked children"
          value={String(children.length)}
          note="Guardian-child link verified"
        />
        <StatCard
          icon={<BookOpen size={18} aria-hidden="true" />}
          label="Weekly progress"
          value={selectedChild ? `${selectedChild.weeklyProgress}%` : '—'}
          note={selectedChild ? `Class ${selectedChild.classLevel} · ${selectedChild.medium}` : 'No child selected'}
        />
        <StatCard
          icon={<ClipboardList size={18} aria-hidden="true" />}
          label="Active plan"
          value={planName}
          note={selectedChild?.upcomingExam ?? 'Family account'}
          noteTone="muted"
        />
        <StatCard
          icon={<ShieldCheck size={18} aria-hidden="true" />}
          label="Pending approvals"
          value={String(totalPending)}
          note={totalPending > 0 ? 'Action needed' : 'All up to date'}
        />
      </div>

      {selectedChild && selectedChild.pendingRequests.length > 0 ? (
        <Alert tone="warning" title="Learning / curriculum change request" className="mb-6">
          <div className="space-y-2">
            {selectedChild.pendingRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center"
              >
                <span>
                  <strong>{selectedChild.fullName}:</strong> {JSON.stringify(req.requestedChanges)}
                  {req.reason ? ` — ${req.reason}` : ''}
                </span>
                <Button size="sm" onClick={() => setReviewTarget(req)}>
                  Review request
                </Button>
              </div>
            ))}
          </div>
        </Alert>
      ) : null}

      {loading ? (
        <Panel>
          <p className="text-xs text-[var(--muted)]">Loading verified linked children...</p>
        </Panel>
      ) : children.length === 0 ? (
        <EmptyState
          icon="👪"
          title="No verified linked children yet"
          description="Link your child's student account email to monitor progress and approve curriculum changes."
          action={<Button onClick={() => setLinkModalOpen(true)}>Link child account</Button>}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            <Panel title={`Overview for ${selectedChild?.fullName ?? ''}`}>
              {selectedChild ? (
                <div className="mb-4">
                  <div className="mb-1.5 flex justify-between text-xs font-bold">
                    <span>Weekly study goal</span>
                    <span>{selectedChild.weeklyProgress}%</span>
                  </div>
                  <ProgressBar
                    value={selectedChild.weeklyProgress}
                    label={`${selectedChild.fullName} weekly progress`}
                  />
                </div>
              ) : null}

              <DataTable
                caption="Linked children learning summary"
                rows={children}
                rowKey={(row) => row.studentUserId}
                columns={[
                  { key: 'name', header: 'Child', render: (r) => <strong>{r.fullName}</strong> },
                  {
                    key: 'class',
                    header: 'Class & Medium',
                    render: (r) => `Class ${r.classLevel} · ${r.medium === 'tamil' ? 'Tamil' : 'English'}`,
                  },
                  { key: 'exam', header: 'Next Assessment', render: (r) => r.upcomingExam },
                  {
                    key: 'status',
                    header: 'Access Link',
                    render: () => <Badge tone="success">Verified link</Badge>,
                  },
                ]}
              />
            </Panel>

            {childReport ? (
              <Panel
                title={`${reportPeriod === 'weekly' ? 'Weekly' : 'Monthly'} learning report`}
                actionNode={
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant={reportPeriod === 'weekly' ? 'primary' : 'secondary'}
                      onClick={() => setReportPeriod('weekly')}
                    >
                      Weekly
                    </Button>
                    <Button
                      size="sm"
                      variant={reportPeriod === 'monthly' ? 'primary' : 'secondary'}
                      onClick={() => setReportPeriod('monthly')}
                    >
                      Monthly
                    </Button>
                  </div>
                }
              >
                <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl bg-[var(--bg)] p-3">
                    <div className="text-[var(--muted)]">Report Window</div>
                    <strong className="mt-1 block">
                      {childReport.periodStart} to {childReport.periodEnd}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-[var(--bg)] p-3">
                    <div className="text-[var(--muted)]">Completed Lessons</div>
                    <strong className="mt-1 block">
                      {childReport.completedLessons} lessons · {childReport.studyHours} hrs
                    </strong>
                  </div>
                  <div className="rounded-xl bg-[var(--bg)] p-3">
                    <div className="text-[var(--muted)]">Homework</div>
                    <strong className="mt-1 block">{childReport.homeworkCompletion}</strong>
                  </div>
                  <div className="rounded-xl bg-[var(--bg)] p-3">
                    <div className="text-[var(--muted)]">AI &amp; English Practice</div>
                    <strong className="mt-1 block">
                      {childReport.aiTutorSessionsCount ?? 0} AI tutor · {childReport.englishPracticeCount ?? 0} English turns
                    </strong>
                  </div>
                </div>
                <p className="mt-3 text-xs text-[var(--muted)]">
                  Topics needing support: {childReport.topicsNeedingSupport.join(', ')}.{' '}
                  {childReport.encouragementSummary}
                </p>

                {childReport.recentExams && childReport.recentExams.length > 0 ? (
                  <div className="mt-4 border-t border-[var(--line)] pt-4">
                    <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                      Recent Exam Scores &amp; Teacher Remarks
                    </h3>
                    <ul className="space-y-2">
                      {childReport.recentExams.map((ex) => (
                        <li
                          key={ex.submissionId}
                          className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <strong>{ex.examTitle}</strong>
                              <span className="ml-2 text-[var(--muted)]">· {ex.subject}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold">{ex.scoreLabel}</span>
                              <Badge
                                tone={
                                  ex.status === 'graded'
                                    ? 'success'
                                    : ex.status === 'expired'
                                      ? 'danger'
                                      : 'warning'
                                }
                              >
                                {ex.status === 'graded'
                                  ? 'Graded'
                                  : ex.status === 'expired'
                                    ? 'Expired'
                                    : 'Awaiting review'}
                              </Badge>
                            </div>
                          </div>
                          {ex.teacherNotes ? (
                            <p className="mt-1 text-[var(--muted)]">
                              Teacher remarks: {ex.teacherNotes}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </Panel>
            ) : null}
          </div>

          <div className="space-y-5">
            <Panel title="Data isolation &amp; consent">
              <p className="text-xs leading-relaxed text-[var(--muted)]">
                Server authorization and PostgreSQL RLS (`parent_child_links`) ensure a parent can view
                and approve changes only for verified linked children.
              </p>
              <div className="mt-4 flex items-center gap-2 text-xs font-semibold text-[var(--green)]">
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>Approval actions are authenticated &amp; audited</span>
              </div>
            </Panel>

            <Panel title="Notification consent">
              <label className="flex items-start gap-2.5 text-xs leading-relaxed">
                <input
                  type="checkbox"
                  checked={whatsappConsented}
                  onChange={(e) => void toggleWhatsAppConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span>
                  Send weekly progress summaries &amp; exam reminders via WhatsApp (consent can be
                  withdrawn anytime).
                </span>
              </label>
            </Panel>

            <Panel title="Subscription &amp; billing">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold">{planName}</span>
                <Badge tone={subscriptionStatus === 'active' ? 'success' : 'warning'}>
                  {subscriptionStatus}
                </Badge>
              </div>
              <p className="mt-1.5 text-[11px] text-[var(--muted)]">
                Payments are verified through signed webhooks without storing raw card data.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleStartUpgradeOrder()}>
                  Upgrade Family Plan (UPI)
                </Button>
                {subscriptionStatus === 'active' ? (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void handleSubscriptionAction('cancel')}>
                    Cancel plan
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleSubscriptionAction('renew')}>
                    Renew plan
                  </Button>
                )}
              </div>
            </Panel>
          </div>
        </div>
      )}

      <ModalDialog
        open={reviewTarget !== null}
        onClose={() => setReviewTarget(null)}
        title="Review student curriculum change"
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => void handleDecision('rejected')}>
              Reject
            </Button>
            <Button disabled={busy} onClick={() => void handleDecision('approved')}>
              Approve change
            </Button>
          </>
        }
      >
        {reviewTarget ? (
          <p className="text-[var(--muted)]">
            Approve requested change <strong>{JSON.stringify(reviewTarget.requestedChanges)}</strong> for{' '}
            <strong>{reviewTarget.studentName}</strong>? This records your decision in the audit log.
          </p>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={linkModalOpen}
        onClose={() => setLinkModalOpen(false)}
        title="Link a student account"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLinkModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="link-child-form" disabled={busy}>
              {busy ? 'Linking...' : 'Link student'}
            </Button>
          </>
        }
      >
        <form id="link-child-form" onSubmit={handleLinkChild} className="space-y-3">
          <TextField
            label="Student account email"
            type="email"
            placeholder="student@chuttimaster.local"
            value={studentEmail}
            onChange={(e) => setStudentEmail(e.target.value)}
            required
            requiredMark
          />
        </form>
      </ModalDialog>
    </div>
  );
}
