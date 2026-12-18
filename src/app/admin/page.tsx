'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { BookOpen, ClipboardList, Plus, RefreshCw, ShieldCheck, TrendingUp, Users } from 'lucide-react';
import type { UserRole } from '@/types/domain';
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
  defaultModel:
    | 'gemini-3.8-flash'
    | 'gemini-3.5-flash'
    | 'gemini-3.5-flash-lite'
    | 'gpt-4o-mini'
    | 'gpt-4.1-mini';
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
  orders: Array<{
    id: string;
    payerUserId?: string;
    planCode: string;
    method: string;
    amountPaise: number;
    status: string;
    createdAt?: string;
  }>;
  subscriptions?: Array<{
    id: string;
    userId: string;
    planCode: string;
    status: string;
    activatedAt: string;
  }>;
  invoicesCount: number;
}

interface AdminUserSummary {
  userId: string;
  fullName: string;
  email: string;
  roles: UserRole[];
  createdAt?: string;
}

interface AdminSchoolSummary {
  id: string;
  name: string;
  code: string;
  verified: boolean;
  suspended: boolean;
  studentsCount: number;
  teachersCount: number;
  adminsCount: number;
  classesCount: number;
  principalLabel: string;
  createdAt?: string;
}

interface AdminInvitationSummary {
  id: string;
  email: string;
  targetRole: string;
  schoolId?: string;
  expiresAt: string;
  acceptedAt?: string;
  createdAt: string;
}

interface CurriculumSummary {
  totalBundledUnits: number;
  sourceDocumentsCount: number;
  catalogueTotal: number;
  publishedCatalogue: number;
  pendingCatalogue: number;
  byClass: Array<{
    classLevel: string;
    tamilCount: number;
    englishCount: number;
    total: number;
  }>;
}

interface SystemHealth {
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
  openaiConfigured: boolean;
  googleTtsConfigured: boolean;
  paymentWebhookConfigured: boolean;
}

const ALL_ROLES: readonly UserRole[] = [
  'student',
  'parent',
  'teacher',
  'principal',
  'school_admin',
  'curriculum_reviewer',
  'super_admin',
];

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatTimestamp(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return dateFormatter.format(parsed);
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
  const [schoolsList, setSchoolsList] = useState<AdminSchoolSummary[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [usersList, setUsersList] = useState<AdminUserSummary[]>([]);
  const [invitations, setInvitations] = useState<AdminInvitationSummary[]>([]);
  const [curriculumSummary, setCurriculumSummary] = useState<CurriculumSummary | null>(null);
  const [systemHealth, setSystemHealth] = useState<SystemHealth | null>(null);
  const [aiConfig, setAiConfig] = useState<PlatformAiConfig>({
    defaultModel: 'gemini-3.8-flash',
    maxTokensPerTurn: 700,
    dailyFreeQuota: 30,
    strictGroundingRequired: true,
  });
  const [telemetrySummary, setTelemetrySummary] = useState<TelemetrySummary | null>(null);
  const [configReason, setConfigReason] = useState('');
  const [configReasonError, setConfigReasonError] = useState<string | undefined>(undefined);
  const [billing, setBilling] = useState<BillingOverview>({
    plans: [],
    orders: [],
    subscriptions: [],
    invoicesCount: 0,
  });

  // Filters & search
  const [queueSearch, setQueueSearch] = useState('');
  const [queueStatusFilter, setQueueStatusFilter] = useState<'all' | 'Pending' | 'Approved' | 'Suspended'>('all');
  const [schoolSearch, setSchoolSearch] = useState('');
  const [schoolStatusFilter, setSchoolStatusFilter] = useState<'all' | 'Verified' | 'Pending' | 'Suspended'>('all');
  const [auditSearch, setAuditSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');

  // Invitation form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'principal' | 'school_admin' | 'teacher' | 'curriculum_reviewer' | 'super_admin'>('principal');
  const [inviteSchoolId, setInviteSchoolId] = useState('school-bharathi-01');
  const [inviteConfirmed, setInviteConfirmed] = useState(false);
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [issuedAcceptUrl, setIssuedAcceptUrl] = useState<string | null>(null);
  const [maxTokensText, setMaxTokensText] = useState('700');
  const [dailyQuotaText, setDailyQuotaText] = useState('30');

  // Modals
  const [pendingAction, setPendingAction] = useState<{
    item: AdminItem;
    action: 'approve' | 'suspend' | 'reinstate';
  } | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>(undefined);

  const [roleTarget, setRoleTarget] = useState<AdminUserSummary | null>(null);
  const [roleTargetValue, setRoleTargetValue] = useState<UserRole>('teacher');
  const [roleActionType, setRoleActionType] = useState<'grant' | 'revoke'>('grant');
  const [roleReason, setRoleReason] = useState('');

  const [refundTargetOrder, setRefundTargetOrder] = useState<BillingOverview['orders'][number] | null>(null);
  const [refundReason, setRefundReason] = useState('');

  const [createSchoolOpen, setCreateSchoolOpen] = useState(false);
  const [newSchoolName, setNewSchoolName] = useState('');
  const [newSchoolCode, setNewSchoolCode] = useState('');
  const [newSchoolAutoVerify, setNewSchoolAutoVerify] = useState(true);
  const [newSchoolReason, setNewSchoolReason] = useState('');

  const [linkSchoolTarget, setLinkSchoolTarget] = useState<AdminSchoolSummary | null>(null);
  const [linkUserEmail, setLinkUserEmail] = useState('');
  const [linkMemberRole, setLinkMemberRole] = useState<'principal' | 'school_admin' | 'teacher' | 'student'>('principal');
  const [linkReason, setLinkReason] = useState('');

  const [banner, setBanner] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadOverview = useCallback(async () => {
    setRefreshing(true);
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
          schoolsList?: AdminSchoolSummary[];
          auditLogs: AuditEntry[];
          aiConfig?: PlatformAiConfig;
          telemetrySummary?: TelemetrySummary;
          billingOverview?: BillingOverview;
          usersList?: AdminUserSummary[];
          invitations?: AdminInvitationSummary[];
          curriculumSummary?: CurriculumSummary;
          systemHealth?: SystemHealth;
        };
        error?: { message?: string };
      };
      if (res.ok && json.ok && json.data) {
        setStats(json.data.stats);
        setQueue(json.data.queue);
        setSchoolsList(json.data.schoolsList ?? []);
        setAuditLogs(json.data.auditLogs);
        setUsersList(json.data.usersList ?? []);
        setInvitations(json.data.invitations ?? []);
        setCurriculumSummary(json.data.curriculumSummary ?? null);
        setSystemHealth(json.data.systemHealth ?? null);
        const firstSchoolId = json.data.schoolsList?.[0]?.id ?? json.data.queue[0]?.id;
        if (firstSchoolId) {
          setInviteSchoolId((prev) => (prev === 'school-bharathi-01' ? firstSchoolId : prev));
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
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredQueue = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return queue.filter((item) => {
      const statusLabel = item.suspended ? 'Suspended' : item.status;
      if (queueStatusFilter !== 'all' && statusLabel !== queueStatusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.details.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [queue, queueSearch, queueStatusFilter]);

  const filteredAudits = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (entry) =>
        entry.action.toLowerCase().includes(q) ||
        entry.actorEmail.toLowerCase().includes(q) ||
        entry.resourceId.toLowerCase().includes(q) ||
        entry.reason.toLowerCase().includes(q),
    );
  }, [auditLogs, auditSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return usersList.filter((u) => {
      if (userRoleFilter !== 'all' && !u.roles.includes(userRoleFilter)) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.userId.toLowerCase().includes(q)
      );
    });
  }, [usersList, userSearch, userRoleFilter]);

  const filteredSchools = useMemo(() => {
    const q = schoolSearch.trim().toLowerCase();
    return schoolsList.filter((s) => {
      const statusLabel = s.suspended ? 'Suspended' : s.verified ? 'Verified' : 'Pending';
      if (schoolStatusFilter !== 'all' && statusLabel !== schoolStatusFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.principalLabel.toLowerCase().includes(q)
      );
    });
  }, [schoolsList, schoolSearch, schoolStatusFilter]);

  async function confirmAdminAction() {
    if (!pendingAction) return;
    if (reason.trim().length < 3) {
      setReasonError('Provide at least 3 characters for the audit log.');
      return;
    }
    setBusy(true);
    setIssuedToken(null);
    setIssuedAcceptUrl(null);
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
        setReasonError(undefined);
        setPendingAction(null);
        await loadOverview();
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while applying admin action.' });
    } finally {
      setBusy(false);
    }
  }

  async function confirmRoleUpdate() {
    if (!roleTarget || roleReason.trim().length < 3) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/admin/users/${encodeURIComponent(roleTarget.userId)}/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: roleTargetValue,
          action: roleActionType,
          confirmed: true,
          reason: roleReason.trim(),
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: { message?: string } };
      if (!res.ok || !json.ok) {
        setBanner({ tone: 'danger', text: json.error?.message || 'Role update failed.' });
      } else {
        setBanner({
          tone: 'success',
          text: `Role "${roleTargetValue}" (${roleActionType}) updated for ${roleTarget.email}.`,
        });
        setRoleTarget(null);
        setRoleReason('');
        await loadOverview();
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while updating user role.' });
    } finally {
      setBusy(false);
    }
  }

  async function confirmRefundOrder() {
    if (!refundTargetOrder || refundReason.trim().length < 3) return;
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/billing/refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: refundTargetOrder.id,
          confirmed: true,
          reason: refundReason.trim(),
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: { message?: string } };
      if (!res.ok || !json.ok) {
        setBanner({ tone: 'danger', text: json.error?.message || 'Refund failed.' });
      } else {
        setBanner({
          tone: 'success',
          text: `Refund processed for order ${refundTargetOrder.id} and audited.`,
        });
        setRefundTargetOrder(null);
        setRefundReason('');
        await loadOverview();
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while processing refund.' });
    } finally {
      setBusy(false);
    }
  }

  async function confirmCreateSchool(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      newSchoolName.trim().length < 3 ||
      newSchoolCode.trim().length < 3 ||
      newSchoolReason.trim().length < 3
    ) {
      setBanner({ tone: 'danger', text: 'Enter school name, code, and audit reason (min 3 chars).' });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/schools', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newSchoolName.trim(),
          code: newSchoolCode.trim(),
          autoVerify: newSchoolAutoVerify,
          confirmed: true,
          reason: newSchoolReason.trim(),
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { school: AdminSchoolSummary };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setBanner({ tone: 'danger', text: json.error?.message || 'Unable to create school.' });
      } else {
        setBanner({
          tone: 'success',
          text: `Registered school "${json.data.school.name}" (${json.data.school.code}) and logged audit entry.`,
        });
        setCreateSchoolOpen(false);
        setNewSchoolName('');
        setNewSchoolCode('');
        setNewSchoolReason('');
        await loadOverview();
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while registering school.' });
    } finally {
      setBusy(false);
    }
  }

  async function confirmLinkSchoolMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!linkSchoolTarget || !linkUserEmail.trim() || linkReason.trim().length < 3) {
      setBanner({ tone: 'danger', text: 'Enter registered email and audit reason (min 3 chars).' });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/admin/schools/${encodeURIComponent(linkSchoolTarget.id)}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: linkUserEmail.trim(),
          memberRole: linkMemberRole,
          active: true,
          confirmed: true,
          reason: linkReason.trim(),
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: { message?: string } };
      if (!res.ok || !json.ok) {
        setBanner({ tone: 'danger', text: json.error?.message || 'Unable to link user to school.' });
      } else {
        setBanner({
          tone: 'success',
          text: `Linked ${linkUserEmail.trim()} as ${linkMemberRole} in ${linkSchoolTarget.name} and audited.`,
        });
        setLinkSchoolTarget(null);
        setLinkUserEmail('');
        setLinkReason('');
        await loadOverview();
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while linking school member.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveAiConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (configReason.trim().length < 3) {
      setConfigReasonError('Provide an audit reason (at least 3 characters).');
      setBanner({ tone: 'danger', text: 'Provide an audit reason before saving AI configuration.' });
      return;
    }
    setConfigReasonError(undefined);
    const parsedMaxTokens = Math.max(150, Math.min(2000, Number(maxTokensText) || 700));
    const parsedQuota = Math.max(5, Math.min(100, Number(dailyQuotaText) || 30));
    setBusy(true);
    setIssuedToken(null);
    setIssuedAcceptUrl(null);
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
    setIssuedAcceptUrl(null);
    try {
      const res = await fetch('/api/v1/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          targetRole: inviteRole,
          schoolId:
            inviteRole === 'principal' ||
            inviteRole === 'school_admin' ||
            (inviteRole === 'teacher' && inviteSchoolId.trim())
              ? inviteSchoolId.trim()
              : undefined,
          confirmed: inviteRole === 'super_admin' ? inviteConfirmed : undefined,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { inviteToken: string; acceptUrl?: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setBanner({ tone: 'danger', text: json.error?.message || 'Unable to create invitation.' });
      } else {
        setIssuedToken(json.data.inviteToken);
        setIssuedAcceptUrl(json.data.acceptUrl ?? null);
        setInviteEmail('');
        setInviteConfirmed(false);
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
        description="Manage schools, users & roles, curriculum coverage, AI configuration, billing, invitations, and immutable audit logs."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">Privileged actions audited</Badge>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={refreshing}
              onClick={() => void loadOverview()}
            >
              <RefreshCw size={14} aria-hidden="true" className={refreshing ? 'animate-spin' : ''} />
              Refresh
            </Button>
          </div>
        }
      />

      {banner ? (
        <Alert tone={banner.tone} title="Admin audit log" className="mb-5">
          {banner.text}
          {issuedToken ? (
            <div className="mt-2 space-y-1 font-mono text-[11px]">
              <div>Invitation token: {issuedToken}</div>
              {issuedAcceptUrl ? <div>Accept URL: {issuedAcceptUrl}</div> : null}
            </div>
          ) : null}
        </Alert>
      ) : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={<Users size={18} aria-hidden="true" />} label="Users" value={stats.users} note="Multi-role accounts" />
        <StatCard icon={<BookOpen size={18} aria-hidden="true" />} label="Schools" value={stats.schools} note="Tenant-isolated" />
        <StatCard icon={<ClipboardList size={18} aria-hidden="true" />} label="Curriculum items" value={stats.curriculumItems} note="Docs & concepts" />
        <StatCard
          icon={<TrendingUp size={18} aria-hidden="true" />}
          label="AI requests"
          value={stats.aiRequests}
          note={`Est. cost: ${stats.estimatedAiCostInr}`}
        />
      </div>

      {telemetrySummary ? (
        <div className="mb-5 flex flex-wrap items-center gap-2 text-xs">
          <Badge tone="info">Knowledge Bank: {telemetrySummary.knowledgeBankUnits.toLocaleString()} units</Badge>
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
                    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                      <h3 className="text-sm font-bold">Platform approval &amp; governance queue</h3>
                      <search className="flex flex-wrap items-end gap-2">
                        <TextField
                          label="Search queue"
                          type="search"
                          placeholder="School name, code, category..."
                          value={queueSearch}
                          onChange={(e) => setQueueSearch(e.target.value)}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                        />
                        <SelectField
                          label="Status"
                          value={queueStatusFilter}
                          onChange={(e) =>
                            setQueueStatusFilter(
                              e.target.value as 'all' | 'Pending' | 'Approved' | 'Suspended',
                            )
                          }
                        >
                          <option value="all">All ({queue.length})</option>
                          <option value="Pending">Pending</option>
                          <option value="Approved">Approved</option>
                          <option value="Suspended">Suspended</option>
                        </SelectField>
                      </search>
                    </div>
                    <DataTable
                      caption="Super Admin approval queue"
                      rows={filteredQueue}
                      rowKey={(r) => r.id}
                      emptyMessage="No matching governance queue items."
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
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => {
                                    setReason('');
                                    setReasonError(undefined);
                                    setPendingAction({ item: r, action: 'approve' });
                                  }}
                                >
                                  Approve
                                </Button>
                              ) : null}
                              {r.suspended ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setReason('');
                                    setReasonError(undefined);
                                    setPendingAction({ item: r, action: 'reinstate' });
                                  }}
                                >
                                  Reinstate
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setReason('');
                                    setReasonError(undefined);
                                    setPendingAction({ item: r, action: 'suspend' });
                                  }}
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
                    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                      <h3 className="text-sm font-bold">Immutable audit trail ({filteredAudits.length})</h3>
                      <search>
                        <TextField
                          label="Filter audit logs"
                          type="search"
                          placeholder="Action, actor, resource, reason..."
                          value={auditSearch}
                          onChange={(e) => setAuditSearch(e.target.value)}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                        />
                      </search>
                    </div>
                    <DataTable
                      caption="Recent privileged audit events"
                      rows={filteredAudits}
                      rowKey={(r) => r.id}
                      emptyMessage="No matching audit events."
                      columns={[
                        {
                          key: 'time',
                          header: 'Time',
                          render: (r) => (
                            <time dateTime={r.createdAt} className="whitespace-nowrap text-xs text-[var(--muted)]">
                              {formatTimestamp(r.createdAt)}
                            </time>
                          ),
                        },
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
              id: 'schools',
              label: `Schools (${schoolsList.length})`,
              content: (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold">School tenants &amp; leadership</h3>
                      <p className="text-xs text-[var(--muted)]">
                        Register schools, verify or suspend tenants, and link principals, school admins, teachers, or students.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <search className="flex flex-wrap items-end gap-2">
                        <TextField
                          label="Search schools"
                          type="search"
                          placeholder="Name, code, ID, principal..."
                          value={schoolSearch}
                          onChange={(e) => setSchoolSearch(e.target.value)}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                        />
                        <SelectField
                          label="Status"
                          value={schoolStatusFilter}
                          onChange={(e) =>
                            setSchoolStatusFilter(
                              e.target.value as 'all' | 'Verified' | 'Pending' | 'Suspended',
                            )
                          }
                        >
                          <option value="all">All ({schoolsList.length})</option>
                          <option value="Verified">Verified</option>
                          <option value="Pending">Pending</option>
                          <option value="Suspended">Suspended</option>
                        </SelectField>
                      </search>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setNewSchoolName('');
                          setNewSchoolCode('');
                          setNewSchoolAutoVerify(true);
                          setNewSchoolReason('');
                          setCreateSchoolOpen(true);
                        }}
                      >
                        <Plus size={14} aria-hidden="true" />
                        Register school
                      </Button>
                    </div>
                  </div>
                  <DataTable
                    caption="Registered schools and tenant member summaries"
                    rows={filteredSchools}
                    rowKey={(s) => s.id}
                    emptyMessage="No schools registered yet. Click Register school to create the first tenant."
                    columns={[
                      {
                        key: 'name',
                        header: 'School',
                        render: (s) => (
                          <div>
                            <strong>{s.name}</strong>
                            <div className="font-mono text-[11px] text-[var(--muted)]">
                              Code: {s.code} · ID: {s.id}
                            </div>
                          </div>
                        ),
                      },
                      {
                        key: 'principal',
                        header: 'Principal / Admin',
                        render: (s) => <span className="text-xs">{s.principalLabel}</span>,
                      },
                      {
                        key: 'counts',
                        header: 'Members & Classes',
                        render: (s) => (
                          <div className="flex flex-wrap gap-1 text-[11px]">
                            <Badge tone="neutral">{s.studentsCount} students</Badge>
                            <Badge tone="neutral">{s.teachersCount} teachers</Badge>
                            <Badge tone="info">{s.classesCount} classes</Badge>
                          </div>
                        ),
                      },
                      {
                        key: 'status',
                        header: 'Status',
                        render: (s) => (
                          <Badge tone={s.suspended ? 'danger' : s.verified ? 'success' : 'warning'}>
                            {s.suspended ? 'Suspended' : s.verified ? 'Verified' : 'Pending'}
                          </Badge>
                        ),
                      },
                      {
                        key: 'actions',
                        header: 'Actions',
                        render: (s) => (
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setLinkSchoolTarget(s);
                                setLinkUserEmail('');
                                setLinkMemberRole('principal');
                                setLinkReason('');
                              }}
                            >
                              Assign user
                            </Button>
                            {!s.verified ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setReason('');
                                  setReasonError(undefined);
                                  setPendingAction({
                                    item: {
                                      id: s.id,
                                      category: 'School Verification',
                                      title: s.name,
                                      details: `School code: ${s.code}`,
                                      status: 'Pending',
                                      suspended: s.suspended,
                                    },
                                    action: s.suspended ? 'reinstate' : 'approve',
                                  });
                                }}
                              >
                                {s.suspended ? 'Reinstate' : 'Verify'}
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setReason('');
                                  setReasonError(undefined);
                                  setPendingAction({
                                    item: {
                                      id: s.id,
                                      category: 'School Verification',
                                      title: s.name,
                                      details: `School code: ${s.code}`,
                                      status: 'Approved',
                                      suspended: false,
                                    },
                                    action: 'suspend',
                                  });
                                }}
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
              ),
            },
            {
              id: 'users',
              label: `Users & Roles (${usersList.length})`,
              content: (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <p className="text-xs text-[var(--muted)]">
                      Inspect platform user accounts and grant or revoke role assignments with mandatory audit trails.
                    </p>
                    <search className="flex flex-wrap items-end gap-2">
                      <TextField
                        label="Search users"
                        type="search"
                        placeholder="Name, email, or user ID..."
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                      />
                      <SelectField
                        label="Role filter"
                        value={userRoleFilter}
                        onChange={(e) => setUserRoleFilter(e.target.value as 'all' | UserRole)}
                      >
                        <option value="all">All roles</option>
                        {ALL_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </SelectField>
                    </search>
                  </div>
                  <DataTable
                    caption="Platform user accounts and role assignments"
                    rows={filteredUsers}
                    rowKey={(u) => u.userId}
                    emptyMessage="No matching users found."
                    columns={[
                      {
                        key: 'name',
                        header: 'User',
                        render: (u) => (
                          <div>
                            <strong>{u.fullName}</strong>
                            <div className="text-xs text-[var(--muted)]">{u.email}</div>
                          </div>
                        ),
                      },
                      {
                        key: 'roles',
                        header: 'Roles',
                        render: (u) => (
                          <div className="flex flex-wrap gap-1">
                            {u.roles.map((r) => (
                              <Badge
                                key={r}
                                tone={r === 'super_admin' ? 'warning' : r === 'principal' || r === 'curriculum_reviewer' ? 'info' : 'neutral'}
                              >
                                {r}
                              </Badge>
                            ))}
                          </div>
                        ),
                      },
                      {
                        key: 'created',
                        header: 'Joined',
                        render: (u) => (
                          <span className="text-xs text-[var(--muted)]">{formatTimestamp(u.createdAt)}</span>
                        ),
                      },
                      {
                        key: 'action',
                        header: 'Action',
                        render: (u) => (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setRoleTarget(u);
                              setRoleTargetValue(u.roles[0] ?? 'teacher');
                              setRoleActionType('grant');
                              setRoleReason('');
                            }}
                          >
                            Manage role
                          </Button>
                        ),
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              id: 'curriculum',
              label: 'Curriculum & Exams',
              content: (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-2 text-xs">
                      <Badge tone="info">
                        Bundled Units: {(curriculumSummary?.totalBundledUnits ?? 0).toLocaleString()}
                      </Badge>
                      <Badge tone="success">
                        Published Catalogue: {curriculumSummary?.publishedCatalogue ?? 0} / {curriculumSummary?.catalogueTotal ?? 0}
                      </Badge>
                      <Badge tone={curriculumSummary?.pendingCatalogue ? 'warning' : 'neutral'}>
                        Pending Review: {curriculumSummary?.pendingCatalogue ?? 0}
                      </Badge>
                      <Badge tone="neutral">
                        Source Docs: {curriculumSummary?.sourceDocumentsCount ?? 0}
                      </Badge>
                    </div>
                    <Link
                      href="/curriculum"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs font-semibold hover:bg-[var(--blue-soft)]"
                    >
                      <ShieldCheck size={14} aria-hidden="true" />
                      Open Curriculum Governance
                    </Link>
                  </div>
                  <DataTable
                    caption="Classes 1 to 12 curriculum coverage across Tamil and English mediums"
                    rows={curriculumSummary?.byClass ?? []}
                    rowKey={(row) => row.classLevel}
                    columns={[
                      {
                        key: 'cls',
                        header: 'Class',
                        render: (row) => <strong>Class {row.classLevel}</strong>,
                      },
                      {
                        key: 'ta',
                        header: 'Tamil Medium',
                        render: (row) => `${row.tamilCount} units`,
                      },
                      {
                        key: 'en',
                        header: 'English Medium',
                        render: (row) => `${row.englishCount} units`,
                      },
                      {
                        key: 'total',
                        header: 'Total',
                        render: (row) => <Badge tone="success">{row.total} units</Badge>,
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              id: 'ai-config',
              label: 'AI Configuration & Health',
              content: (
                <div className="grid gap-6 lg:grid-cols-2">
                  <form onSubmit={handleSaveAiConfig} noValidate className="space-y-4">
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
                      <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash-Lite (High Quota / Fast)</option>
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
                      error={configReasonError}
                      onChange={(e) => {
                        setConfigReason(e.target.value);
                        if (configReasonError && e.target.value.trim().length >= 3) {
                          setConfigReasonError(undefined);
                        }
                      }}
                      onBlur={() => {
                        if (configReason.length > 0 && configReason.trim().length < 3) {
                          setConfigReasonError('Provide at least 3 characters.');
                        }
                      }}
                      required
                      requiredMark
                    />
                    <Button type="submit" disabled={busy}>
                      Save AI configuration
                    </Button>
                  </form>

                  <div className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4">
                    <h3 className="text-sm font-bold">Platform service readiness</h3>
                    <p className="text-xs text-[var(--muted)]">
                      Server-side environment status (secrets are never exposed to the browser).
                    </p>
                    <div className="space-y-2 text-xs">
                      {[
                        { label: 'Supabase Database & Auth (Service Role)', ready: systemHealth?.supabaseConfigured },
                        { label: 'Gemini Flash / Vision / TTS', ready: systemHealth?.geminiConfigured },
                        { label: 'OpenAI Fallback & Whisper STT', ready: systemHealth?.openaiConfigured },
                        { label: 'Google Cloud WaveNet TTS', ready: systemHealth?.googleTtsConfigured },
                        { label: 'Payment Webhook Signature Secret', ready: systemHealth?.paymentWebhookConfigured },
                      ].map((svc) => (
                        <div
                          key={svc.label}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] px-3 py-2"
                        >
                          <span>{svc.label}</span>
                          <Badge tone={svc.ready ? 'success' : 'warning'}>
                            {svc.ready ? 'Configured' : 'Fallback / Unset'}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ),
            },
            {
              id: 'billing',
              label: 'Subscriptions & Payments',
              content: (
                <div className="space-y-5">
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge tone="info">Configured Plans: {billing.plans.length}</Badge>
                    <Badge tone="success">
                      Subscriptions: {billing.subscriptions?.length ?? 0}
                    </Badge>
                    <Badge tone="neutral">Recent Orders: {billing.orders.length}</Badge>
                    <Badge tone="neutral">Issued Invoices: {billing.invoicesCount}</Badge>
                  </div>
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
                    caption="Active and historical subscriptions"
                    rows={billing.subscriptions ?? []}
                    rowKey={(s) => s.id}
                    emptyMessage="No subscriptions recorded yet."
                    columns={[
                      { key: 'user', header: 'Subscriber', render: (s) => s.userId },
                      { key: 'plan', header: 'Plan', render: (s) => <Badge tone="info">{s.planCode}</Badge> },
                      {
                        key: 'status',
                        header: 'Status',
                        render: (s) => (
                          <Badge tone={s.status === 'active' ? 'success' : 'warning'}>{s.status}</Badge>
                        ),
                      },
                      {
                        key: 'activated',
                        header: 'Activated',
                        render: (s) => formatTimestamp(s.activatedAt),
                      },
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
                      {
                        key: 'status',
                        header: 'Status',
                        render: (o) => (
                          <Badge
                            tone={
                              o.status === 'paid'
                                ? 'success'
                                : o.status === 'refunded'
                                  ? 'warning'
                                  : o.status === 'failed'
                                    ? 'danger'
                                    : 'neutral'
                            }
                          >
                            {o.status}
                          </Badge>
                        ),
                      },
                      {
                        key: 'action',
                        header: 'Action',
                        render: (o) =>
                          o.status === 'paid' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setRefundTargetOrder(o);
                                setRefundReason('');
                              }}
                            >
                              Refund
                            </Button>
                          ) : (
                            <span className="text-xs text-[var(--muted)]">—</span>
                          ),
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              id: 'invitations',
              label: `Privileged Invitations (${invitations.length})`,
              content: (
                <div className="space-y-6">
                  <form onSubmit={handleCreateInvitation} className="max-w-lg space-y-4">
                    <p className="text-xs text-[var(--muted)]">
                      Provision Principal, School Admin, Teacher, Curriculum Reviewer, or controlled Super Admin
                      accounts via single-use SHA-256 hashed invitation tokens.
                    </p>
                    <TextField
                      label="Invitee email"
                      type="email"
                      autoComplete="email"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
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
                          e.target.value as
                            | 'principal'
                            | 'school_admin'
                            | 'teacher'
                            | 'curriculum_reviewer'
                            | 'super_admin',
                        )
                      }
                    >
                      <option value="principal">Principal</option>
                      <option value="school_admin">School Admin</option>
                      <option value="teacher">Teacher</option>
                      <option value="curriculum_reviewer">Curriculum Reviewer</option>
                      <option value="super_admin">Super Admin (Controlled)</option>
                    </SelectField>
                    {inviteRole === 'principal' || inviteRole === 'school_admin' || inviteRole === 'teacher' ? (
                      schoolsList.length > 0 ? (
                        <SelectField
                          label="School tenant"
                          value={inviteSchoolId}
                          onChange={(e) => setInviteSchoolId(e.target.value)}
                          required={inviteRole !== 'teacher'}
                        >
                          {inviteRole === 'teacher' ? <option value="">No school (optional)</option> : null}
                          {schoolsList.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.code})
                            </option>
                          ))}
                        </SelectField>
                      ) : (
                        <TextField
                          label="School tenant ID"
                          value={inviteSchoolId}
                          onChange={(e) => setInviteSchoolId(e.target.value)}
                          required={inviteRole !== 'teacher'}
                        />
                      )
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

                  <div>
                    <h3 className="mb-2 text-sm font-bold">Issued invitations</h3>
                    <DataTable
                      caption="Issued privileged invitations"
                      rows={invitations}
                      rowKey={(inv) => inv.id}
                      emptyMessage="No invitations issued yet."
                      columns={[
                        { key: 'email', header: 'Email', render: (inv) => inv.email },
                        { key: 'role', header: 'Role', render: (inv) => <Badge tone="info">{inv.targetRole}</Badge> },
                        { key: 'school', header: 'School', render: (inv) => inv.schoolId ?? 'Platform' },
                        {
                          key: 'status',
                          header: 'Status',
                          render: (inv) => {
                            const expired = !inv.acceptedAt && new Date(inv.expiresAt).getTime() < Date.now();
                            return (
                              <Badge tone={inv.acceptedAt ? 'success' : expired ? 'danger' : 'warning'}>
                                {inv.acceptedAt ? 'Accepted' : expired ? 'Expired' : 'Pending'}
                              </Badge>
                            );
                          },
                        },
                        {
                          key: 'expires',
                          header: 'Expires',
                          render: (inv) => (
                            <time dateTime={inv.expiresAt} className="text-xs text-[var(--muted)]">
                              {formatTimestamp(inv.expiresAt)}
                            </time>
                          ),
                        },
                      ]}
                    />
                  </div>
                </div>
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
            <Button type="button" variant="secondary" autoFocus onClick={() => setPendingAction(null)}>
              Cancel
            </Button>
            <Button
              type="button"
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
              error={reasonError}
              onChange={(e) => {
                setReason(e.target.value);
                if (reasonError && e.target.value.trim().length >= 3) {
                  setReasonError(undefined);
                }
              }}
              required
              requiredMark
            />
          </div>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={roleTarget !== null}
        onClose={() => setRoleTarget(null)}
        title="Manage user role assignment"
        footer={
          <>
            <Button type="button" variant="secondary" autoFocus onClick={() => setRoleTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={busy || roleReason.trim().length < 3}
              onClick={() => void confirmRoleUpdate()}
            >
              Apply role change
            </Button>
          </>
        }
      >
        {roleTarget ? (
          <div className="space-y-3">
            <p className="text-xs text-[var(--muted)]">
              Updating roles for <strong>{roleTarget.fullName}</strong> ({roleTarget.email}).
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                label="Action"
                value={roleActionType}
                onChange={(e) => setRoleActionType(e.target.value as 'grant' | 'revoke')}
              >
                <option value="grant">Grant role</option>
                <option value="revoke">Revoke role</option>
              </SelectField>
              <SelectField
                label="Role"
                value={roleTargetValue}
                onChange={(e) => setRoleTargetValue(e.target.value as UserRole)}
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </SelectField>
            </div>
            <TextField
              label="Audit reason"
              placeholder="e.g., Promoted verified school coordinator"
              value={roleReason}
              onChange={(e) => setRoleReason(e.target.value)}
              required
              requiredMark
            />
          </div>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={refundTargetOrder !== null}
        onClose={() => setRefundTargetOrder(null)}
        title="Confirm order refund"
        footer={
          <>
            <Button type="button" variant="secondary" autoFocus onClick={() => setRefundTargetOrder(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={busy || refundReason.trim().length < 3}
              onClick={() => void confirmRefundOrder()}
            >
              Issue refund &amp; audit
            </Button>
          </>
        }
      >
        {refundTargetOrder ? (
          <div className="space-y-3">
            <p className="text-xs text-[var(--muted)]">
              Refund order <strong>{refundTargetOrder.id}</strong> (₹
              {(refundTargetOrder.amountPaise / 100).toFixed(0)}) and cancel the associated subscription.
            </p>
            <TextField
              label="Audit reason"
              placeholder="e.g., Duplicate payment verified"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              required
              requiredMark
            />
          </div>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={createSchoolOpen}
        onClose={() => setCreateSchoolOpen(false)}
        title="Register school tenant"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setCreateSchoolOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-create-school-form"
              disabled={
                busy ||
                newSchoolName.trim().length < 3 ||
                newSchoolCode.trim().length < 3 ||
                newSchoolReason.trim().length < 3
              }
            >
              Create school &amp; audit
            </Button>
          </>
        }
      >
        <form id="admin-create-school-form" onSubmit={confirmCreateSchool} className="space-y-3">
          <p className="text-xs text-[var(--muted)]">
            Create an isolated school tenant in Supabase. You can assign a Principal or issue an invitation right after creation.
          </p>
          <TextField
            label="Official school name"
            placeholder="e.g., Bharathi Matric Higher Secondary School"
            value={newSchoolName}
            onChange={(e) => setNewSchoolName(e.target.value)}
            autoFocus
            required
            requiredMark
          />
          <TextField
            label="School code / UDISE ID"
            placeholder="e.g., TN-BMHSS-001"
            value={newSchoolCode}
            onChange={(e) => setNewSchoolCode(e.target.value)}
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            requiredMark
          />
          <label className="flex items-center gap-2.5 text-xs">
            <input
              type="checkbox"
              checked={newSchoolAutoVerify}
              onChange={(e) => setNewSchoolAutoVerify(e.target.checked)}
              className="h-4 w-4"
            />
            <span>Mark school as verified immediately</span>
          </label>
          <TextField
            label="Audit reason"
            placeholder="e.g., Approved pilot school onboarding"
            value={newSchoolReason}
            onChange={(e) => setNewSchoolReason(e.target.value)}
            required
            requiredMark
          />
        </form>
      </ModalDialog>

      <ModalDialog
        open={linkSchoolTarget !== null}
        onClose={() => setLinkSchoolTarget(null)}
        title="Assign user to school tenant"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setLinkSchoolTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-link-school-member-form"
              disabled={busy || !linkUserEmail.trim() || linkReason.trim().length < 3}
            >
              Link member &amp; audit
            </Button>
          </>
        }
      >
        {linkSchoolTarget ? (
          <form id="admin-link-school-member-form" onSubmit={confirmLinkSchoolMember} className="space-y-3">
            <p className="text-xs text-[var(--muted)]">
              Assign a registered user account to <strong>{linkSchoolTarget.name}</strong> ({linkSchoolTarget.code}).
            </p>
            <TextField
              label="Registered user email"
              type="email"
              placeholder="principal@school.edu.in"
              value={linkUserEmail}
              onChange={(e) => setLinkUserEmail(e.target.value)}
              autoFocus
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              requiredMark
            />
            <SelectField
              label="School role"
              value={linkMemberRole}
              onChange={(e) =>
                setLinkMemberRole(
                  e.target.value as 'principal' | 'school_admin' | 'teacher' | 'student',
                )
              }
            >
              <option value="principal">Principal</option>
              <option value="school_admin">School Admin</option>
              <option value="teacher">Teacher</option>
              <option value="student">Student</option>
            </SelectField>
            <TextField
              label="Audit reason"
              placeholder="e.g., Assigned verified school principal"
              value={linkReason}
              onChange={(e) => setLinkReason(e.target.value)}
              required
              requiredMark
            />
          </form>
        ) : null}
      </ModalDialog>
    </div>
  );
}
