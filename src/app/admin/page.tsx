'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BookOpen, ClipboardList, TrendingUp, Users } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel, StatCard } from '@/components/ui/Card';
import { ModalDialog } from '@/components/ui/Dialog';
import { Alert } from '@/components/ui/Feedback';
import { SelectField, TextField } from '@/components/ui/Input';
import { DataTable } from '@/components/ui/Table';
import { Tabs } from '@/components/ui/Tabs';

interface AdminItem {
  id: string;
  category: string;
  title: string;
  details: string;
  status: 'Pending' | 'In Review' | 'Approved';
  suspended?: boolean;
}

interface AuditEntry {
  id: string;
  actorEmail: string;
  action: string;
  resourceId: string;
  reason: string;
  createdAt: string;
}

interface PlatformAiConfig {
  defaultModel: 'gemini-3.8-flash' | 'gemini-3.5-flash' | 'gpt-4o-mini' | 'gpt-4.1-mini';
  maxTokensPerTurn: number;
  dailyFreeQuota: number;
  strictGroundingRequired: boolean;
}

interface TelemetrySummary {
  knowledgeBankUnits: number;
  examsPublished: number;
  totalTokensUsed: number;
  activeAiProvider: string;
}

interface BillingOverview {
  plans: Array<{ code: string; name: string; audience: string; priceInr: number; aiMonthlyQuota: number }>;
  orders: Array<{ id: string; planCode: string; method: string; amountPaise: number; status: string }>;
  invoicesCount: number;
}

export default function SuperAdminPage() {
  const [tab, setTab] = useState('governance');
  const [stats, setStats] = useState({
    users: '—',
    schools: '—',
    curriculumItems: '—',
    aiRequests: '—',
    estimatedAiCostInr: '—',
  });
  const [queue, setQueue] = useState<AdminItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [aiConfig, setAiConfig] = useState<PlatformAiConfig>({
    defaultModel: 'gemini-3.8-flash',
    maxTokensPerTurn: 700,
    dailyFreeQuota: 30,
    strictGroundingRequired: true,
  });
  const [telemetrySummary, setTelemetrySummary] = useState<TelemetrySummary | null>(null);
  const [configReason, setConfigReason] = useState('');
  const [billing, setBilling] = useState<BillingOverview>({
    plans: [],
    orders: [],
    invoicesCount: 0,
  });

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'principal' | 'curriculum_reviewer' | 'super_admin'>('principal');
  const [inviteSchoolId, setInviteSchoolId] = useState('school-bharathi-01');
  const [inviteConfirmed, setInviteConfirmed] = useState(false);
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [maxTokensText, setMaxTokensText] = useState('700');
  const [dailyQuotaText, setDailyQuotaText] = useState('30');

  const [pendingAction, setPendingAction] = useState<{
    item: AdminItem;
    action: 'approve' | 'suspend' | 'reinstate';
  } | null>(null);
  const [reason, setReason] = useState('');
  const [banner, setBanner] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/admin/overview', { cache: 'no-store' });
      const json = (await res.json()) as {
        ok: boolean;
        data?: {
          stats: {
            users: string;
            schools: string;
            curriculumItems: string;
            aiRequests: string;
            estimatedAiCostInr: string;
          };
          queue: AdminItem[];
          auditLogs: AuditEntry[];
          aiConfig?: PlatformAiConfig;
          telemetrySummary?: TelemetrySummary;
          billingOverview?: BillingOverview;
        };
        error?: { message?: string };
      };
      if (res.ok && json.ok && json.data) {
        setStats(json.data.stats);
        setQueue(json.data.queue);
        setAuditLogs(json.data.auditLogs);
        if (json.data.queue.length > 0) {
          setInviteSchoolId((prev) =>
            prev === 'school-bharathi-01' ? json.data!.queue[0].id : prev,
          );
        }
        if (json.data.aiConfig) {
          setAiConfig(json.data.aiConfig);
          setMaxTokensText(String(json.data.aiConfig.maxTokensPerTurn));
          setDailyQuotaText(String(json.data.aiConfig.dailyFreeQuota));
        }
        if (json.data.telemetrySummary) setTelemetrySummary(json.data.telemetrySummary);
        if (json.data.billingOverview) setBilling(json.data.billingOverview);
      } else {
        setBanner({ tone: 'danger', text: json.error?.message || 'Unable to load admin overview.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Unable to load admin overview.' });
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function confirmAdminAction() {
    if (!pendingAction || reason.trim().length < 3) return;
    setBusy(true);
    setIssuedToken(null);
    try {
      const res = await fetch(`/api/v1/admin/approvals/${pendingAction.item.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: pendingAction.action,
          confirmed: true,
          reason: reason.trim(),
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: { message?: string } };
      if (!res.ok || !json.ok) {
        setBanner({ tone: 'danger', text: json.error?.message || 'Admin action failed.' });
      } else {
        setBanner({
          tone: 'success',
          text: `Action "${pendingAction.action}" completed and recorded in immutable audit logs.`,
        });
        setReason('');
        setPendingAction(null);
        await loadOverview();
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while applying admin action.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveAiConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (configReason.trim().length < 3) {
      setBanner({ tone: 'danger', text: 'Provide an audit reason before saving AI configuration.' });
      return;
    }
    const parsedMaxTokens = Math.max(150, Math.min(2000, Number(maxTokensText) || 700));
    const parsedQuota = Math.max(5, Math.min(100, Number(dailyQuotaText) || 30));
    setBusy(true);
    setIssuedToken(null);
    try {
      const res = await fetch('/api/v1/admin/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...aiConfig,
          maxTokensPerTurn: parsedMaxTokens,
          dailyFreeQuota: parsedQuota,
          confirmed: true,
          reason: configReason.trim(),
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: { message?: string } };
      if (!res.ok || !json.ok) {
        setBanner({ tone: 'danger', text: json.error?.message || 'Unable to save AI config.' });
      } else {
        setBanner({ tone: 'success', text: 'AI platform configuration updated and audited.' });
        setConfigReason('');
        await loadOverview();
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while saving AI configuration.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setIssuedToken(null);
    try {
      const res = await fetch('/api/v1/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          targetRole: inviteRole,
          schoolId: inviteRole === 'principal' ? inviteSchoolId.trim() : undefined,
          confirmed: inviteRole === 'super_admin' ? inviteConfirmed : undefined,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { inviteToken: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setBanner({ tone: 'danger', text: json.error?.message || 'Unable to create invitation.' });
      } else {
        setIssuedToken(json.data.inviteToken);
        setInviteEmail('');
        setBanner({ tone: 'success', text: `Invitation created for ${inviteRole}.` });
        await loadOverview();
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while generating invitation.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="CHUTTI MASTER AI · SUPER ADMIN"
        title="Platform Overview"
        description="Manage schools, curriculum approvals, AI configuration, subscriptions, invitations, and immutable audit logs."
        action={<Badge tone="warning">Privileged actions audited</Badge>}
      />

      {banner ? (
        <Alert tone={banner.tone} title="Admin audit log" className="mb-5">
          {banner.text}
          {issuedToken ? (
            <span className="mt-1 block font-mono text-[11px]">
              Invitation token: {issuedToken}
            </span>
          ) : null}
        </Alert>
      ) : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={<Users size={18} aria-hidden="true" />} label="Users" value={stats.users} note="Multi-role accounts" />
        <StatCard icon={<BookOpen size={18} aria-hidden="true" />} label="Schools" value={stats.schools} note="Tenant-isolated" />
        <StatCard icon={<ClipboardList size={18} aria-hidden="true" />} label="Curriculum items" value={stats.curriculumItems} note="Versioned" />
        <StatCard
          icon={<TrendingUp size={18} aria-hidden="true" />}
          label="AI requests"
          value={stats.aiRequests}
          note={`Est. cost: ${stats.estimatedAiCostInr}`}
        />
      </div>

      {telemetrySummary ? (
        <div className="mb-5 flex flex-wrap items-center gap-2 text-xs">
          <Badge tone="info">Knowledge Bank: {telemetrySummary.knowledgeBankUnits} units</Badge>
          <Badge tone="success">Published Exams: {telemetrySummary.examsPublished}</Badge>
          <Badge tone="neutral">
            Logged Tokens: {telemetrySummary.totalTokensUsed.toLocaleString()}
          </Badge>
          <Badge tone="neutral">Primary AI: {telemetrySummary.activeAiProvider}</Badge>
        </div>
      ) : null}

      <Panel>
        <Tabs
          ariaLabel="Super admin sections"
          activeId={tab}
          onChange={setTab}
          items={[
            {
              id: 'governance',
              label: 'Approvals & Audit',
              content: (
                <div className="space-y-6">
                  <div>
                    <h3 className="mb-2 text-sm font-bold">Platform approval &amp; governance queue</h3>
                    <DataTable
                      caption="Super Admin approval queue"
                      rows={queue}
                      rowKey={(r) => r.id}
                      columns={[
                        { key: 'cat', header: 'Category', render: (r) => <Badge tone="neutral">{r.category}</Badge> },
                        { key: 'title', header: 'Item', render: (r) => <strong>{r.title}</strong> },
                        { key: 'details', header: 'Details', render: (r) => r.details },
                        {
                          key: 'status',
                          header: 'Status',
                          render: (r) => (
                            <Badge
                              tone={
                                r.suspended
                                  ? 'danger'
                                  : r.status === 'Approved'
                                    ? 'success'
                                    : r.status === 'Pending'
                                      ? 'warning'
                                      : 'info'
                              }
                            >
                              {r.suspended ? 'Suspended' : r.status}
                            </Badge>
                          ),
                        },
                        {
                          key: 'action',
                          header: 'Action',
                          render: (r) => (
                            <div className="flex flex-wrap gap-1.5">
                              {r.status !== 'Approved' ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => setPendingAction({ item: r, action: 'approve' })}
                                >
                                  Approve
                                </Button>
                              ) : null}
                              {r.suspended ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setPendingAction({ item: r, action: 'reinstate' })}
                                >
                                  Reinstate
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setPendingAction({ item: r, action: 'suspend' })}
                                >
                                  Suspend
                                </Button>
                              )}
                            </div>
                          ),
                        },
                      ]}
                    />
                  </div>
                  <div>
                    <h3 className="mb-2 text-sm font-bold">Immutable audit trail</h3>
                    <DataTable
                      caption="Recent privileged audit events"
                      rows={auditLogs}
                      rowKey={(r) => r.id}
                      columns={[
                        { key: 'action', header: 'Action', render: (r) => <Badge tone="info">{r.action}</Badge> },
                        { key: 'actor', header: 'Actor', render: (r) => r.actorEmail },
                        { key: 'res', header: 'Resource', render: (r) => r.resourceId },
                        { key: 'reason', header: 'Audit Reason', render: (r) => r.reason },
                      ]}
                    />
                  </div>
                </div>
              ),
            },
            {
              id: 'ai-config',
              label: 'AI Configuration',
              content: (
                <form onSubmit={handleSaveAiConfig} className="max-w-lg space-y-4">
                  <SelectField
                    label="Default server AI model"
                    value={aiConfig.defaultModel}
                    onChange={(e) =>
                      setAiConfig((c) => ({
                        ...c,
                        defaultModel: e.target.value as PlatformAiConfig['defaultModel'],
                      }))
                    }
                  >
                    <option value="gemini-3.8-flash">Gemini 3.8 Flash (Primary Cloud)</option>
                    <option value="gemini-3.5-flash">Gemini 3.5 Flash (Failover)</option>
                    <option value="gpt-4o-mini">OpenAI gpt-4o-mini (Secondary Failover)</option>
                    <option value="gpt-4.1-mini">OpenAI gpt-4.1-mini</option>
                  </SelectField>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <TextField
                      label="Max tokens per turn"
                      type="number"
                      min={150}
                      max={2000}
                      value={maxTokensText}
                      onChange={(e) => setMaxTokensText(e.target.value)}
                      onBlur={() => {
                        const clamped = Math.max(150, Math.min(2000, Number(maxTokensText) || 700));
                        setMaxTokensText(String(clamped));
                        setAiConfig((c) => ({ ...c, maxTokensPerTurn: clamped }));
                      }}
                    />
                    <TextField
                      label="Free plan monthly quota"
                      type="number"
                      min={5}
                      max={100}
                      value={dailyQuotaText}
                      onChange={(e) => setDailyQuotaText(e.target.value)}
                      onBlur={() => {
                        const clamped = Math.max(5, Math.min(100, Number(dailyQuotaText) || 30));
                        setDailyQuotaText(String(clamped));
                        setAiConfig((c) => ({ ...c, dailyFreeQuota: clamped }));
                      }}
                    />
                  </div>
                  <label className="flex items-center gap-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={aiConfig.strictGroundingRequired}
                      onChange={(e) =>
                        setAiConfig((c) => ({ ...c, strictGroundingRequired: e.target.checked }))
                      }
                      className="h-4 w-4"
                    />
                    <span>Enforce strict curriculum-source provenance before citing textbooks</span>
                  </label>
                  <TextField
                    label="Audit reason"
                    placeholder="e.g., Adjusted token cap for Class 10 board revision"
                    value={configReason}
                    onChange={(e) => setConfigReason(e.target.value)}
                    required
                    requiredMark
                  />
                  <Button type="submit" disabled={busy}>
                    Save AI configuration
                  </Button>
                </form>
              ),
            },
            {
              id: 'billing',
              label: 'Subscriptions & Payments',
              content: (
                <div className="space-y-5">
                  <DataTable
                    caption="Configured subscription plans"
                    rows={billing.plans}
                    rowKey={(p) => p.code}
                    columns={[
                      { key: 'name', header: 'Plan', render: (p) => <strong>{p.name}</strong> },
                      { key: 'aud', header: 'Audience', render: (p) => <Badge>{p.audience}</Badge> },
                      { key: 'price', header: 'Price', render: (p) => `₹${p.priceInr}` },
                      { key: 'quota', header: 'AI Monthly Quota', render: (p) => String(p.aiMonthlyQuota) },
                    ]}
                  />
                  <DataTable
                    caption="Recent payment orders"
                    rows={billing.orders}
                    rowKey={(o) => o.id}
                    columns={[
                      { key: 'id', header: 'Order ID', render: (o) => o.id },
                      { key: 'plan', header: 'Plan', render: (o) => o.planCode },
                      { key: 'method', header: 'Method', render: (o) => o.method.toUpperCase() },
                      { key: 'amt', header: 'Amount', render: (o) => `₹${(o.amountPaise / 100).toFixed(0)}` },
                      { key: 'status', header: 'Status', render: (o) => <Badge>{o.status}</Badge> },
                    ]}
                  />
                </div>
              ),
            },
            {
              id: 'invitations',
              label: 'Privileged Invitations',
              content: (
                <form onSubmit={handleCreateInvitation} className="max-w-lg space-y-4">
                  <p className="text-xs text-[var(--muted)]">
                    Provision Principal, Curriculum Reviewer, or controlled Super Admin accounts via
                    single-use SHA-256 hashed invitation tokens.
                  </p>
                  <TextField
                    label="Invitee email"
                    type="email"
                    placeholder="principal@school.edu.in"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    required
                    requiredMark
                  />
                  <SelectField
                    label="Target role"
                    value={inviteRole}
                    onChange={(e) =>
                      setInviteRole(
                        e.target.value as 'principal' | 'curriculum_reviewer' | 'super_admin',
                      )
                    }
                  >
                    <option value="principal">Principal</option>
                    <option value="curriculum_reviewer">Curriculum Reviewer</option>
                    <option value="super_admin">Super Admin (Controlled)</option>
                  </SelectField>
                  {inviteRole === 'principal' ? (
                    <TextField
                      label="School tenant ID"
                      value={inviteSchoolId}
                      onChange={(e) => setInviteSchoolId(e.target.value)}
                      required
                    />
                  ) : null}
                  {inviteRole === 'super_admin' ? (
                    <label className="flex items-center gap-2.5 text-xs">
                      <input
                        type="checkbox"
                        checked={inviteConfirmed}
                        onChange={(e) => setInviteConfirmed(e.target.checked)}
                        className="h-4 w-4"
                      />
                      <span>Confirm controlled Super Admin provisioning (audited)</span>
                    </label>
                  ) : null}
                  <Button type="submit" disabled={busy}>
                    Generate invitation
                  </Button>
                </form>
              ),
            },
          ]}
        />
      </Panel>

      <ModalDialog
        open={pendingAction !== null}
        onClose={() => setPendingAction(null)}
        title="Confirm privileged admin action"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPendingAction(null)}>
              Cancel
            </Button>
            <Button
              disabled={busy || reason.trim().length < 3}
              onClick={() => void confirmAdminAction()}
            >
              Confirm &amp; log audit entry
            </Button>
          </>
        }
      >
        {pendingAction ? (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-[var(--muted)]">
              Confirm <strong>{pendingAction.action}</strong> on{' '}
              <strong>{pendingAction.item.title}</strong>. This action requires a reason and writes an
              immutable audit log entry.
            </p>
            <TextField
              label="Audit reason"
              placeholder="e.g., Verified school registration documents"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              requiredMark
            />
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
