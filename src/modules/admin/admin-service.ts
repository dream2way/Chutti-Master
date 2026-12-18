import { randomUUID } from 'crypto';
import type { ClassLevel, UserRole } from '@/types/domain';
import type { SessionPayload } from '@/lib/auth/session';
import { isGeminiConfigured, isSupabaseAdminConfigured } from '@/config/env';
import {
  assertLocalDevDatabaseFallback,
  supabaseRestFetch,
} from '@/lib/database/supabase';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';
import {
  listAccountInvitations,
  listLocalDevAccounts,
  updateLocalDevAccountRole,
  type AccountInvitationRecord,
} from '@/modules/authentication/service';
import {
  listBillingOverviewForAdmin,
  manageUserSubscription,
} from '@/modules/billing/billing-service';
import { getBundledRecordsForClassLevel } from '@/modules/curriculum/knowledge-bank';
import { listCatalogueRows } from '@/modules/curriculum/repository';
import { DEMO_ADMIN_QUEUE, type AdminApprovalItem } from '@/modules/reports/portals';
import {
  createLocalSchoolForAdmin,
  linkLocalUserToSchoolForAdmin,
  listLocalSchoolsForAdmin,
  updateLocalSchoolVerificationForAdmin,
} from '@/modules/schools/school-service';

export type AdminDefaultAiModel =
  | 'gemini-3.8-flash'
  | 'gemini-3.5-flash'
  | 'gemini-3.5-flash-lite'
  | 'gpt-4o-mini'
  | 'gpt-4.1-mini';

export interface PlatformAiConfig {
  defaultModel: AdminDefaultAiModel;
  maxTokensPerTurn: number;
  dailyFreeQuota: number;
  strictGroundingRequired: boolean;
}

export interface AdminTelemetrySummary {
  knowledgeBankUnits: number;
  examsPublished: number;
  totalTokensUsed: number;
  activeAiProvider: AdminDefaultAiModel;
}

export interface AdminUserSummary {
  userId: string;
  fullName: string;
  email: string;
  roles: UserRole[];
  createdAt?: string;
}

export interface AdminCurriculumClassStat {
  classLevel: ClassLevel;
  tamilCount: number;
  englishCount: number;
  total: number;
}

export interface AdminSchoolSummary {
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

export interface AdminSystemHealth {
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
  openaiConfigured: boolean;
  googleTtsConfigured: boolean;
  paymentWebhookConfigured: boolean;
}

export interface AdminManagedItem extends AdminApprovalItem {
  suspended?: boolean;
}

export interface ImmutableAuditRecord {
  id: string;
  actorUserId: string;
  actorEmail: string;
  action: string;
  resourceId: string;
  reason: string;
  createdAt: string;
}

const ALL_CLASS_LEVELS: readonly ClassLevel[] = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
];

const adminQueue: AdminManagedItem[] = [];
const adminAuditLogs: ImmutableAuditRecord[] = [];
let aiConfig: PlatformAiConfig = {
  defaultModel: 'gemini-3.8-flash',
  maxTokensPerTurn: 700,
  dailyFreeQuota: 30,
  strictGroundingRequired: true,
};
let lastAiConfigSyncAt = 0;

export function getPlatformAiConfig(): PlatformAiConfig {
  return { ...aiConfig };
}

export async function getPlatformAiConfigAsync(): Promise<PlatformAiConfig> {
  if (isSupabaseAdminConfigured() && Date.now() - lastAiConfigSyncAt > 30_000) {
    try {
      const res = await supabaseRestFetch<Array<{ metadata?: { aiConfig?: PlatformAiConfig } }>>(
        'audit_logs?select=metadata&action=eq.admin.ai_config.updated&order=created_at.desc&limit=1',
        { method: 'GET', useServiceRole: true },
      );
      const persisted = res.data?.[0]?.metadata?.aiConfig;
      if (persisted && typeof persisted.defaultModel === 'string') {
        aiConfig = {
          defaultModel: persisted.defaultModel,
          maxTokensPerTurn: Number(persisted.maxTokensPerTurn) || aiConfig.maxTokensPerTurn,
          dailyFreeQuota: Number(persisted.dailyFreeQuota) || aiConfig.dailyFreeQuota,
          strictGroundingRequired: Boolean(persisted.strictGroundingRequired),
        };
      }
      lastAiConfigSyncAt = Date.now();
    } catch {
      // Keep current cached config on transient failure
    }
  }
  return { ...aiConfig };
}

function getSystemHealthSummary(): AdminSystemHealth {
  return {
    supabaseConfigured: isSupabaseAdminConfigured(),
    geminiConfigured: isGeminiConfigured(),
    openaiConfigured: Boolean(process.env.OPENAI_API_KEY?.trim()),
    googleTtsConfigured: Boolean(process.env.GOOGLE_TTS_API_KEY?.trim()),
    paymentWebhookConfigured: Boolean(process.env.PAYMENT_WEBHOOK_SECRET?.trim()),
  };
}

function computeBundledCurriculumBreakdown(): {
  totalUnits: number;
  byClass: AdminCurriculumClassStat[];
} {
  const byClass: AdminCurriculumClassStat[] = ALL_CLASS_LEVELS.map((classLevel) => {
    const records = getBundledRecordsForClassLevel(classLevel);
    const tamilCount = records.filter((r) => (r.medium ?? 'tamil') === 'tamil').length;
    const englishCount = records.filter((r) => r.medium === 'english').length;
    return {
      classLevel,
      tamilCount,
      englishCount,
      total: records.length,
    };
  });
  const totalUnits = byClass.reduce((sum, item) => sum + item.total, 0);
  return { totalUnits, byClass };
}

function seedAdminState(): void {
  if (adminQueue.length > 0) return;

  for (const item of DEMO_ADMIN_QUEUE) {
    adminQueue.push({ ...item, suspended: false });
  }

  adminAuditLogs.push({
    id: 'aud-seed-1',
    actorUserId: '00000000-0000-4000-8000-000000000006',
    actorEmail: 'admin@chuttimaster.local',
    action: 'security.rls_baseline_checked',
    resourceId: 'adm-3',
    reason: 'Initial Phase 2 RLS migration matrix verified',
    createdAt: new Date(Date.now() - 86_400_000).toISOString(),
  });
}

async function persistAuditEntry(params: {
  actorUserId: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  reason: string;
  extraMetadata?: Record<string, unknown>;
}): Promise<ImmutableAuditRecord> {
  const audit: ImmutableAuditRecord = {
    id: `aud-${randomUUID().slice(0, 8)}`,
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: params.action,
    resourceId: params.resourceId,
    reason: params.reason,
    createdAt: new Date().toISOString(),
  };

  if (isSupabaseAdminConfigured()) {
    const auditRes = await supabaseRestFetch('audit_logs', {
      method: 'POST',
      useServiceRole: true,
      body: {
        actor_user_id: params.actorUserId,
        action: params.action,
        resource_type: params.resourceType,
        resource_id: params.resourceId,
        metadata: {
          actorEmail: params.actorEmail,
          reason: params.reason,
          ...(params.extraMetadata ?? {}),
        },
      },
    });
    if (auditRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to record immutable audit entry.');
    }
  } else {
    seedAdminState();
    adminAuditLogs.unshift(audit);
  }

  return audit;
}

export async function getAdminOverview(session: SessionPayload, requestId: string) {
  const curriculumBreakdown = computeBundledCurriculumBreakdown();
  const systemHealth = getSystemHealthSummary();

  if (isSupabaseAdminConfigured()) {
    const emptyList = <T,>() => ({ status: 200, data: [] as T[], totalCount: undefined });
    const [
      schoolsRes,
      schoolMembersRes,
      schoolClassesRes,
      docsRes,
      conceptsRes,
      profilesRes,
      rolesRes,
      examsRes,
      auditsRes,
      aiReqRes,
      usageRes,
      aiConfigAuditRes,
      billingOverview,
      invitations,
      catalogueRows,
    ] = await Promise.all([
      supabaseRestFetch<
        Array<{ id: string; name: string; code: string; verified: boolean; created_at?: string }>
      >(
        'schools?select=id,name,code,verified,created_at&order=created_at.desc&limit=200',
        { method: 'GET', useServiceRole: true, prefer: 'count=exact' },
      ).catch(() =>
        emptyList<{ id: string; name: string; code: string; verified: boolean; created_at?: string }>(),
      ),
      supabaseRestFetch<
        Array<{
          school_id: string;
          user_id: string;
          member_role: 'principal' | 'school_admin' | 'teacher' | 'student';
          active: boolean;
        }>
      >('school_members?select=school_id,user_id,member_role,active&limit=1000', {
        method: 'GET',
        useServiceRole: true,
      }).catch(() =>
        emptyList<{
          school_id: string;
          user_id: string;
          member_role: 'principal' | 'school_admin' | 'teacher' | 'student';
          active: boolean;
        }>(),
      ),
      supabaseRestFetch<Array<{ id: string; school_id: string }>>(
        'school_classes?select=id,school_id&limit=1000',
        { method: 'GET', useServiceRole: true },
      ).catch(() => emptyList<{ id: string; school_id: string }>()),
      supabaseRestFetch<Array<{ id: string }>>('source_documents?select=id&limit=500', {
        method: 'GET',
        useServiceRole: true,
        prefer: 'count=exact',
      }).catch(() => emptyList<{ id: string }>()),
      supabaseRestFetch<Array<{ id: string }>>(
        'curriculum_concepts?select=id&workflow_status=eq.published&licence_status=eq.cleared&limit=500',
        {
          method: 'GET',
          useServiceRole: true,
          prefer: 'count=exact',
        },
      ).catch(() => emptyList<{ id: string }>()),
      supabaseRestFetch<
        Array<{ id: string; full_name?: string | null; email?: string | null; created_at?: string }>
      >('profiles?select=id,full_name,email,created_at&order=created_at.desc&limit=200', {
        method: 'GET',
        useServiceRole: true,
        prefer: 'count=exact',
      }).catch(() =>
        emptyList<{ id: string; full_name?: string | null; email?: string | null; created_at?: string }>(),
      ),
      supabaseRestFetch<Array<{ user_id: string; role: UserRole }>>(
        'user_roles?select=user_id,role&limit=500',
        { method: 'GET', useServiceRole: true },
      ).catch(() => emptyList<{ user_id: string; role: UserRole }>()),
      supabaseRestFetch<Array<{ id: string }>>('exams?select=id&status=eq.published&limit=500', {
        method: 'GET',
        useServiceRole: true,
        prefer: 'count=exact',
      }).catch(() => emptyList<{ id: string }>()),
      supabaseRestFetch<
        Array<{
          id: string;
          actor_user_id: string | null;
          action: string;
          resource_id: string | null;
          metadata: { reason?: string; actorEmail?: string };
          created_at: string;
        }>
      >('audit_logs?select=*&order=created_at.desc&limit=100', {
        method: 'GET',
        useServiceRole: true,
      }).catch(() =>
        emptyList<{
          id: string;
          actor_user_id: string | null;
          action: string;
          resource_id: string | null;
          metadata: { reason?: string; actorEmail?: string };
          created_at: string;
        }>(),
      ),
      supabaseRestFetch<Array<{ id: string }>>('ai_requests?select=id&limit=500', {
        method: 'GET',
        useServiceRole: true,
        prefer: 'count=exact',
      }).catch(() => emptyList<{ id: string }>()),
      supabaseRestFetch<
        Array<{
          estimated_cost_inr?: number | string | null;
          prompt_tokens?: number | null;
          completion_tokens?: number | null;
        }>
      >('ai_usage_events?select=estimated_cost_inr,prompt_tokens,completion_tokens&limit=500', {
        method: 'GET',
        useServiceRole: true,
      }).catch(() =>
        emptyList<{
          estimated_cost_inr?: number | string | null;
          prompt_tokens?: number | null;
          completion_tokens?: number | null;
        }>(),
      ),
      supabaseRestFetch<Array<{ metadata?: { aiConfig?: PlatformAiConfig } }>>(
        'audit_logs?select=metadata&action=eq.admin.ai_config.updated&order=created_at.desc&limit=1',
        { method: 'GET', useServiceRole: true },
      ).catch(() => emptyList<{ metadata?: { aiConfig?: PlatformAiConfig } }>()),
      listBillingOverviewForAdmin(),
      listAccountInvitations(session).catch(() => [] as AccountInvitationRecord[]),
      listCatalogueRows().catch(() => []),
    ]);

    const persistedAiConfig = aiConfigAuditRes.data?.[0]?.metadata?.aiConfig;
    if (persistedAiConfig && typeof persistedAiConfig.defaultModel === 'string') {
      aiConfig = {
        defaultModel: persistedAiConfig.defaultModel,
        maxTokensPerTurn: Number(persistedAiConfig.maxTokensPerTurn) || aiConfig.maxTokensPerTurn,
        dailyFreeQuota: Number(persistedAiConfig.dailyFreeQuota) || aiConfig.dailyFreeQuota,
        strictGroundingRequired: Boolean(persistedAiConfig.strictGroundingRequired),
      };
      lastAiConfigSyncAt = Date.now();
    }

    const profileLookup = new Map<string, { fullName: string; email: string }>();
    for (const p of profilesRes.data ?? []) {
      profileLookup.set(p.id, {
        fullName: p.full_name || 'Chutti Master User',
        email: p.email || p.id,
      });
    }

    const latestSchoolQueueDecision = new Map<string, string>();
    for (const a of auditsRes.data ?? []) {
      if (a.resource_id && a.action.startsWith('admin.queue.') && !latestSchoolQueueDecision.has(a.resource_id)) {
        latestSchoolQueueDecision.set(a.resource_id, a.action);
      }
    }

    const schoolStatsMap = new Map<
      string,
      {
        studentsCount: number;
        teachersCount: number;
        adminsCount: number;
        classesCount: number;
        principalLabel: string;
      }
    >();
    for (const s of schoolsRes.data ?? []) {
      schoolStatsMap.set(s.id, {
        studentsCount: 0,
        teachersCount: 0,
        adminsCount: 0,
        classesCount: 0,
        principalLabel: 'Unassigned',
      });
    }
    for (const cls of schoolClassesRes.data ?? []) {
      const entry = schoolStatsMap.get(cls.school_id);
      if (entry) entry.classesCount += 1;
    }
    for (const mem of schoolMembersRes.data ?? []) {
      const entry = schoolStatsMap.get(mem.school_id);
      if (!entry) continue;
      if (mem.member_role === 'student') entry.studentsCount += 1;
      else if (mem.member_role === 'teacher') entry.teachersCount += 1;
      else {
        entry.adminsCount += 1;
        if (mem.member_role === 'principal' || entry.principalLabel === 'Unassigned') {
          const prof = profileLookup.get(mem.user_id);
          entry.principalLabel = prof ? `${prof.fullName} (${prof.email})` : mem.user_id;
        }
      }
    }

    const schoolsList: AdminSchoolSummary[] = (schoolsRes.data ?? []).map((s) => {
      const lastAction = latestSchoolQueueDecision.get(s.id);
      const isSuspended = !s.verified && lastAction === 'admin.queue.suspend';
      const st = schoolStatsMap.get(s.id);
      return {
        id: s.id,
        name: s.name,
        code: s.code || '—',
        verified: s.verified,
        suspended: isSuspended,
        studentsCount: st?.studentsCount ?? 0,
        teachersCount: st?.teachersCount ?? 0,
        adminsCount: st?.adminsCount ?? 0,
        classesCount: st?.classesCount ?? 0,
        principalLabel: st?.principalLabel ?? 'Unassigned',
        createdAt: s.created_at,
      };
    });

    const liveQueue: AdminManagedItem[] = (schoolsRes.data ?? []).map((s) => {
      const lastAction = latestSchoolQueueDecision.get(s.id);
      const isSuspended = !s.verified && lastAction === 'admin.queue.suspend';
      return {
        id: s.id,
        category: 'School Verification',
        title: s.name,
        details: `School code: ${s.code || '—'}`,
        status: s.verified ? 'Approved' : 'Pending',
        suspended: isSuspended,
      };
    });

    const rolesByUser = new Map<string, UserRole[]>();
    for (const row of rolesRes.data ?? []) {
      const list = rolesByUser.get(row.user_id) ?? [];
      if (!list.includes(row.role)) list.push(row.role);
      rolesByUser.set(row.user_id, list);
    }

    const usersList: AdminUserSummary[] = (profilesRes.data ?? []).map((p) => ({
      userId: p.id,
      fullName: p.full_name || 'Chutti Master User',
      email: p.email || p.id,
      roles: rolesByUser.get(p.id) ?? ['student'],
      createdAt: p.created_at,
    }));

    const liveAudits: ImmutableAuditRecord[] = (auditsRes.data ?? []).map((a) => ({
      id: a.id,
      actorUserId: a.actor_user_id ?? 'system',
      actorEmail: a.metadata?.actorEmail ?? 'admin',
      action: a.action,
      resourceId: a.resource_id ?? '—',
      reason: a.metadata?.reason ?? 'Recorded platform action',
      createdAt: a.created_at,
    }));

    const usageRows = Array.isArray(usageRes.data) ? usageRes.data : [];
    const totalCostInr = usageRows.reduce(
      (sum, row) => sum + (Number(row.estimated_cost_inr) || 0),
      0,
    );
    const totalTokensUsed = usageRows.reduce(
      (sum, row) => sum + (Number(row.prompt_tokens) || 0) + (Number(row.completion_tokens) || 0),
      0,
    );

    const exactUsersCount = profilesRes.totalCount ?? profilesRes.data?.length ?? 0;
    const exactSchoolsCount = schoolsRes.totalCount ?? schoolsRes.data?.length ?? 0;
    const exactDocsCount = docsRes.totalCount ?? docsRes.data?.length ?? 0;
    const exactConceptsCount = conceptsRes.totalCount ?? conceptsRes.data?.length ?? 0;
    const exactAiRequestsCount = aiReqRes.totalCount ?? aiReqRes.data?.length ?? 0;
    const exactExamsCount = examsRes.totalCount ?? examsRes.data?.length ?? 0;

    const knowledgeBankUnits =
      exactConceptsCount > 0 ? exactConceptsCount : curriculumBreakdown.totalUnits;

    logServerEvent('info', 'admin.overview_read', {
      requestId,
      actorUserId: session.userId,
      provider: 'supabase',
    });

    return {
      stats: {
        users: String(exactUsersCount),
        schools: String(exactSchoolsCount),
        curriculumItems: String(exactDocsCount + knowledgeBankUnits),
        aiRequests: String(exactAiRequestsCount),
        estimatedAiCostInr: `₹${totalCostInr.toFixed(2)}`,
      },
      telemetrySummary: {
        knowledgeBankUnits,
        examsPublished: exactExamsCount,
        totalTokensUsed,
        activeAiProvider: aiConfig.defaultModel,
      } satisfies AdminTelemetrySummary,
      queue: liveQueue,
      schoolsList,
      auditLogs: liveAudits,
      aiConfig: { ...aiConfig },
      billingOverview,
      usersList,
      invitations,
      curriculumSummary: {
        totalBundledUnits: curriculumBreakdown.totalUnits,
        sourceDocumentsCount: exactDocsCount,
        catalogueTotal: catalogueRows.length,
        publishedCatalogue: catalogueRows.filter((r) => r.workflowStatus === 'published').length,
        pendingCatalogue: catalogueRows.filter((r) => r.workflowStatus !== 'published' && r.workflowStatus !== 'archived').length,
        byClass: curriculumBreakdown.byClass,
      },
      systemHealth,
    };
  }

  assertLocalDevDatabaseFallback('Admin');
  seedAdminState();
  const [billingOverview, invitations, catalogueRows] = await Promise.all([
    listBillingOverviewForAdmin(),
    listAccountInvitations(session).catch(() => [] as AccountInvitationRecord[]),
    listCatalogueRows().catch(() => []),
  ]);
  const usersList: AdminUserSummary[] = listLocalDevAccounts().map((acc) => ({
    userId: acc.userId,
    fullName: acc.fullName,
    email: acc.email,
    roles: acc.roles,
  }));
  const userById = new Map(usersList.map((u) => [u.userId, u]));
  const schoolsList: AdminSchoolSummary[] = listLocalSchoolsForAdmin().map((entry) => {
    const queueMatch = adminQueue.find((q) => q.id === entry.school.id);
    const principalUser = entry.school.principalUserId
      ? userById.get(entry.school.principalUserId)
      : undefined;
    return {
      id: entry.school.id,
      name: entry.school.name,
      code: entry.school.code,
      verified: entry.school.verified,
      suspended: Boolean(queueMatch?.suspended),
      studentsCount: entry.studentsCount,
      teachersCount: entry.teachersCount,
      adminsCount: entry.adminsCount,
      classesCount: entry.classesCount,
      principalLabel: principalUser
        ? `${principalUser.fullName} (${principalUser.email})`
        : entry.school.principalUserId || 'Unassigned',
    };
  });

  logServerEvent('info', 'admin.overview_read', {
    requestId,
    actorUserId: session.userId,
  });

  return {
    stats: {
      users: String(usersList.length),
      schools: String(schoolsList.length),
      curriculumItems: String(curriculumBreakdown.totalUnits),
      aiRequests: '86K',
      estimatedAiCostInr: '₹4,210',
    },
    telemetrySummary: {
      knowledgeBankUnits: curriculumBreakdown.totalUnits,
      examsPublished: 9,
      totalTokensUsed: 0,
      activeAiProvider: aiConfig.defaultModel,
    } satisfies AdminTelemetrySummary,
    queue: [...adminQueue],
    schoolsList,
    auditLogs: [...adminAuditLogs],
    aiConfig: { ...aiConfig },
    billingOverview,
    usersList,
    invitations,
    curriculumSummary: {
      totalBundledUnits: curriculumBreakdown.totalUnits,
      sourceDocumentsCount: catalogueRows.length,
      catalogueTotal: catalogueRows.length,
      publishedCatalogue: catalogueRows.filter((r) => r.workflowStatus === 'published').length,
      pendingCatalogue: catalogueRows.filter((r) => r.workflowStatus !== 'published' && r.workflowStatus !== 'archived').length,
      byClass: curriculumBreakdown.byClass,
    },
    systemHealth,
  };
}

export async function updatePlatformAiConfig(
  session: SessionPayload,
  input: PlatformAiConfig & { confirmed: true; reason: string },
  requestId: string,
): Promise<{ aiConfig: PlatformAiConfig; audit: ImmutableAuditRecord }> {
  aiConfig = {
    defaultModel: input.defaultModel,
    maxTokensPerTurn: input.maxTokensPerTurn,
    dailyFreeQuota: input.dailyFreeQuota,
    strictGroundingRequired: input.strictGroundingRequired,
  };
  lastAiConfigSyncAt = Date.now();

  const audit = await persistAuditEntry({
    actorUserId: session.userId,
    actorEmail: session.email,
    action: 'admin.ai_config.updated',
    resourceType: 'platform_config',
    resourceId: 'platform-ai-config',
    reason: input.reason,
    extraMetadata: { aiConfig },
  });

  logServerEvent('info', audit.action, {
    requestId,
    actorUserId: session.userId,
    aiConfig,
  });

  return { aiConfig: { ...aiConfig }, audit };
}

export async function applyAdminDecision(
  session: SessionPayload,
  itemId: string,
  input: {
    action: 'approve' | 'suspend' | 'reinstate';
    confirmed: true;
    reason: string;
  },
  requestId: string,
): Promise<{ item: AdminManagedItem; audit: ImmutableAuditRecord }> {
  if (isSupabaseAdminConfigured()) {
    const verifiedFlag = input.action === 'approve' || input.action === 'reinstate';
    const patchRes = await supabaseRestFetch(`schools?id=eq.${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      useServiceRole: true,
      body: { verified: verifiedFlag },
    });
    if (patchRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to update school verification status.');
    }
    const audit = await persistAuditEntry({
      actorUserId: session.userId,
      actorEmail: session.email,
      action: `admin.queue.${input.action}`,
      resourceType: 'school',
      resourceId: itemId,
      reason: input.reason,
    });
    return {
      item: {
        id: itemId,
        category: 'School Verification',
        title: itemId,
        details: input.reason,
        status: verifiedFlag ? 'Approved' : 'Pending',
        suspended: input.action === 'suspend',
      },
      audit,
    };
  }

  assertLocalDevDatabaseFallback('Admin');
  seedAdminState();
  const item = adminQueue.find((q) => q.id === itemId);
  if (!item) {
    throw new NotFoundError('Admin queue item not found.');
  }

  if (input.action === 'approve') {
    item.status = 'Approved';
    item.suspended = false;
    updateLocalSchoolVerificationForAdmin(itemId, true);
  } else if (input.action === 'suspend') {
    item.status = 'Pending';
    item.suspended = true;
    updateLocalSchoolVerificationForAdmin(itemId, false);
  } else {
    item.status = 'Approved';
    item.suspended = false;
    updateLocalSchoolVerificationForAdmin(itemId, true);
  }

  const audit = await persistAuditEntry({
    actorUserId: session.userId,
    actorEmail: session.email,
    action: `admin.queue.${input.action}`,
    resourceType: 'school',
    resourceId: itemId,
    reason: input.reason,
  });

  logServerEvent('info', audit.action, {
    requestId,
    actorUserId: session.userId,
    resourceId: itemId,
    reason: input.reason,
  });

  return { item, audit };
}

export async function updateAdminUserRole(
  session: SessionPayload,
  targetUserId: string,
  input: {
    role: UserRole;
    action: 'grant' | 'revoke';
    confirmed: true;
    reason: string;
  },
  requestId: string,
): Promise<{ user: AdminUserSummary; audit: ImmutableAuditRecord }> {
  if (
    targetUserId === session.userId &&
    input.role === 'super_admin' &&
    input.action === 'revoke'
  ) {
    throw new BadRequestError('You cannot revoke your own Super Admin role.');
  }

  if (isSupabaseAdminConfigured()) {
    if (input.action === 'grant') {
      const insertRes = await supabaseRestFetch('user_roles?on_conflict=user_id,role', {
        method: 'POST',
        useServiceRole: true,
        prefer: 'resolution=ignore-duplicates',
        body: {
          user_id: targetUserId,
          role: input.role,
          granted_by: session.userId,
        },
      });
      if (insertRes.status >= 400) {
        throw new ServiceUnavailableError('Unable to grant user role.');
      }
    } else {
      const delRes = await supabaseRestFetch(
        `user_roles?user_id=eq.${encodeURIComponent(targetUserId)}&role=eq.${encodeURIComponent(input.role)}`,
        { method: 'DELETE', useServiceRole: true },
      );
      if (delRes.status >= 400) {
        throw new ServiceUnavailableError('Unable to revoke user role.');
      }
    }

    const [profileRes, rolesRes] = await Promise.all([
      supabaseRestFetch<Array<{ id: string; full_name?: string | null; email?: string | null }>>(
        `profiles?select=id,full_name,email&id=eq.${encodeURIComponent(targetUserId)}`,
        { method: 'GET', useServiceRole: true },
      ),
      supabaseRestFetch<Array<{ role: UserRole }>>(
        `user_roles?select=role&user_id=eq.${encodeURIComponent(targetUserId)}`,
        { method: 'GET', useServiceRole: true },
      ),
    ]);
    const prof = profileRes.data?.[0];
    if (!prof) {
      throw new NotFoundError('Target user profile not found.');
    }

    const audit = await persistAuditEntry({
      actorUserId: session.userId,
      actorEmail: session.email,
      action: `admin.user_role.${input.action}`,
      resourceType: 'user_role',
      resourceId: targetUserId,
      reason: input.reason,
      extraMetadata: { targetRole: input.role },
    });

    return {
      user: {
        userId: prof.id,
        fullName: prof.full_name || 'Chutti Master User',
        email: prof.email || prof.id,
        roles: (rolesRes.data ?? []).map((r) => r.role),
      },
      audit,
    };
  }

  assertLocalDevDatabaseFallback('Admin');
  seedAdminState();
  const updated = updateLocalDevAccountRole(targetUserId, input.role, input.action);
  if (!updated) {
    throw new NotFoundError('User account not found.');
  }

  const audit = await persistAuditEntry({
    actorUserId: session.userId,
    actorEmail: session.email,
    action: `admin.user_role.${input.action}`,
    resourceType: 'user_role',
    resourceId: targetUserId,
    reason: input.reason,
    extraMetadata: { targetRole: input.role },
  });

  logServerEvent('info', audit.action, {
    requestId,
    actorUserId: session.userId,
    targetUserId,
    role: input.role,
  });

  return { user: updated, audit };
}

export async function refundAdminPaymentOrder(
  session: SessionPayload,
  input: {
    orderId: string;
    confirmed: true;
    reason: string;
  },
  requestId: string,
): Promise<{ refundedOrderId: string; audit: ImmutableAuditRecord }> {
  const result = await manageUserSubscription(
    session,
    {
      action: 'refund',
      orderId: input.orderId,
      reason: input.reason,
    },
    requestId,
  );

  const audit = await persistAuditEntry({
    actorUserId: session.userId,
    actorEmail: session.email,
    action: 'admin.billing.refund',
    resourceType: 'payment_order',
    resourceId: input.orderId,
    reason: input.reason,
  });

  logServerEvent('info', audit.action, {
    requestId,
    actorUserId: session.userId,
    orderId: input.orderId,
  });

  return {
    refundedOrderId: result.refundedOrderId ?? input.orderId,
    audit,
  };
}

export async function createAdminSchool(
  session: SessionPayload,
  input: {
    name: string;
    code: string;
    autoVerify: boolean;
    confirmed: true;
    reason: string;
  },
  requestId: string,
): Promise<{ school: AdminSchoolSummary; audit: ImmutableAuditRecord }> {
  const normalizedCode = input.code.trim().toUpperCase();
  const trimmedName = input.name.trim();

  if (isSupabaseAdminConfigured()) {
    const schoolId = randomUUID();
    const insertRes = await supabaseRestFetch<
      Array<{ id: string; name: string; code: string; verified: boolean; created_at?: string }>
    >('schools', {
      method: 'POST',
      useServiceRole: true,
      prefer: 'return=representation',
      body: {
        id: schoolId,
        name: trimmedName,
        code: normalizedCode,
        verified: input.autoVerify,
      },
    });
    if (insertRes.status === 409) {
      throw new ConflictError('A school with this code is already registered.');
    }
    if (insertRes.status >= 400 || !insertRes.data?.[0]) {
      throw new ServiceUnavailableError('Unable to create school tenant in Supabase.');
    }
    const row = insertRes.data[0];
    const audit = await persistAuditEntry({
      actorUserId: session.userId,
      actorEmail: session.email,
      action: 'admin.school.created',
      resourceType: 'school',
      resourceId: row.id,
      reason: input.reason,
      extraMetadata: { code: normalizedCode, autoVerify: input.autoVerify },
    });
    logServerEvent('info', audit.action, {
      requestId,
      actorUserId: session.userId,
      schoolId: row.id,
      code: normalizedCode,
    });
    return {
      school: {
        id: row.id,
        name: row.name,
        code: row.code || normalizedCode,
        verified: row.verified,
        suspended: false,
        studentsCount: 0,
        teachersCount: 0,
        adminsCount: 0,
        classesCount: 0,
        principalLabel: 'Unassigned',
        createdAt: row.created_at,
      },
      audit,
    };
  }

  assertLocalDevDatabaseFallback('Admin');
  seedAdminState();
  const created = createLocalSchoolForAdmin({
    name: trimmedName,
    code: normalizedCode,
    verified: input.autoVerify,
  });
  adminQueue.unshift({
    id: created.id,
    category: 'School Verification',
    title: created.name,
    details: `School code: ${created.code}`,
    status: created.verified ? 'Approved' : 'Pending',
    suspended: false,
  });
  const audit = await persistAuditEntry({
    actorUserId: session.userId,
    actorEmail: session.email,
    action: 'admin.school.created',
    resourceType: 'school',
    resourceId: created.id,
    reason: input.reason,
    extraMetadata: { code: normalizedCode, autoVerify: input.autoVerify },
  });
  logServerEvent('info', audit.action, {
    requestId,
    actorUserId: session.userId,
    schoolId: created.id,
    code: normalizedCode,
  });
  return {
    school: {
      id: created.id,
      name: created.name,
      code: created.code,
      verified: created.verified,
      suspended: false,
      studentsCount: 0,
      teachersCount: 0,
      adminsCount: 0,
      classesCount: 0,
      principalLabel: 'Unassigned',
    },
    audit,
  };
}

export async function linkUserToSchoolAsAdmin(
  session: SessionPayload,
  schoolId: string,
  input: {
    email: string;
    memberRole: 'principal' | 'school_admin' | 'teacher' | 'student';
    active: boolean;
    confirmed: true;
    reason: string;
  },
  requestId: string,
): Promise<{
  schoolId: string;
  userId: string;
  email: string;
  memberRole: 'principal' | 'school_admin' | 'teacher' | 'student';
  audit: ImmutableAuditRecord;
}> {
  const normalizedEmail = input.email.trim().toLowerCase();

  if (isSupabaseAdminConfigured()) {
    const [schoolRes, profileRes] = await Promise.all([
      supabaseRestFetch<Array<{ id: string }>>(
        `schools?select=id&id=eq.${encodeURIComponent(schoolId)}&limit=1`,
        { method: 'GET', useServiceRole: true },
      ),
      supabaseRestFetch<Array<{ id: string; full_name?: string | null; email?: string | null }>>(
        `profiles?select=id,full_name,email&email=eq.${encodeURIComponent(normalizedEmail)}&limit=1`,
        { method: 'GET', useServiceRole: true },
      ),
    ]);
    if (!schoolRes.data?.[0]) {
      throw new NotFoundError('School tenant not found.');
    }
    const profile = profileRes.data?.[0];
    if (!profile) {
      throw new NotFoundError('No registered user profile found with that email.');
    }

    const [memberRes, roleRes] = await Promise.all([
      supabaseRestFetch('school_members?on_conflict=school_id,user_id,member_role', {
        method: 'POST',
        useServiceRole: true,
        prefer: 'resolution=merge-duplicates',
        body: {
          school_id: schoolId,
          user_id: profile.id,
          member_role: input.memberRole,
          active: input.active,
        },
      }),
      supabaseRestFetch('user_roles?on_conflict=user_id,role', {
        method: 'POST',
        useServiceRole: true,
        prefer: 'resolution=ignore-duplicates',
        body: {
          user_id: profile.id,
          role: input.memberRole,
          granted_by: session.userId,
        },
      }),
    ]);

    if (memberRes.status >= 400 || roleRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to link user to school tenant.');
    }

    const audit = await persistAuditEntry({
      actorUserId: session.userId,
      actorEmail: session.email,
      action: 'admin.school.member_linked',
      resourceType: 'school',
      resourceId: schoolId,
      reason: input.reason,
      extraMetadata: {
        targetUserId: profile.id,
        email: normalizedEmail,
        memberRole: input.memberRole,
      },
    });
    logServerEvent('info', audit.action, {
      requestId,
      actorUserId: session.userId,
      schoolId,
      targetUserId: profile.id,
      memberRole: input.memberRole,
    });
    return {
      schoolId,
      userId: profile.id,
      email: normalizedEmail,
      memberRole: input.memberRole,
      audit,
    };
  }

  assertLocalDevDatabaseFallback('Admin');
  seedAdminState();
  const matched = listLocalDevAccounts().find((a) => a.email.toLowerCase() === normalizedEmail);
  if (!matched) {
    throw new NotFoundError('No registered user profile found with that email.');
  }
  linkLocalUserToSchoolForAdmin({
    schoolId,
    userId: matched.userId,
    fullName: matched.fullName,
    email: matched.email,
    memberRole: input.memberRole,
    active: input.active,
  });
  updateLocalDevAccountRole(matched.userId, input.memberRole, 'grant');

  const audit = await persistAuditEntry({
    actorUserId: session.userId,
    actorEmail: session.email,
    action: 'admin.school.member_linked',
    resourceType: 'school',
    resourceId: schoolId,
    reason: input.reason,
    extraMetadata: {
      targetUserId: matched.userId,
      email: normalizedEmail,
      memberRole: input.memberRole,
    },
  });
  logServerEvent('info', audit.action, {
    requestId,
    actorUserId: session.userId,
    schoolId,
    targetUserId: matched.userId,
    memberRole: input.memberRole,
  });
  return {
    schoolId,
    userId: matched.userId,
    email: normalizedEmail,
    memberRole: input.memberRole,
    audit,
  };
}

export function resetLocalAdminState(): void {
  adminQueue.length = 0;
  adminAuditLogs.length = 0;
  lastAiConfigSyncAt = 0;
  aiConfig = {
    defaultModel: 'gemini-3.8-flash',
    maxTokensPerTurn: 700,
    dailyFreeQuota: 30,
    strictGroundingRequired: true,
  };
}
