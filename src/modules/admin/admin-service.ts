import { randomUUID } from 'crypto';
import type { SessionPayload } from '@/lib/auth/session';
import { isSupabaseAdminConfigured } from '@/config/env';
import {
  assertLocalDevDatabaseFallback,
  supabaseRestFetch,
} from '@/lib/database/supabase';
import { NotFoundError, ServiceUnavailableError } from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';
import { listBillingOverviewForAdmin } from '@/modules/billing/billing-service';
import { getAllBundledClass10Records } from '@/modules/curriculum/knowledge-bank';
import { DEMO_ADMIN_QUEUE, type AdminApprovalItem } from '@/modules/reports/portals';

export type AdminDefaultAiModel =
  | 'gemini-3.8-flash'
  | 'gemini-3.5-flash'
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

const adminQueue: AdminManagedItem[] = [];
const adminAuditLogs: ImmutableAuditRecord[] = [];
let aiConfig: PlatformAiConfig = {
  defaultModel: 'gemini-3.8-flash',
  maxTokensPerTurn: 700,
  dailyFreeQuota: 30,
  strictGroundingRequired: true,
};

export function getPlatformAiConfig(): PlatformAiConfig {
  return { ...aiConfig };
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

export async function getAdminOverview(session: SessionPayload, requestId: string) {
  if (isSupabaseAdminConfigured()) {
    const emptyList = <T,>() => ({ status: 200, data: [] as T[] });
    const [
      schoolsRes,
      docsRes,
      conceptsRes,
      profilesRes,
      examsRes,
      auditsRes,
      aiReqRes,
      usageRes,
      aiConfigAuditRes,
      billingOverview,
    ] = await Promise.all([
      supabaseRestFetch<Array<{ id: string; name: string; code: string; verified: boolean }>>(
        'schools?select=id,name,code,verified&order=created_at.desc&limit=200',
        { method: 'GET', useServiceRole: true },
      ).catch(() => emptyList<{ id: string; name: string; code: string; verified: boolean }>()),
      supabaseRestFetch<Array<{ id: string }>>('source_documents?select=id', {
        method: 'GET',
        useServiceRole: true,
      }).catch(() => emptyList<{ id: string }>()),
      supabaseRestFetch<Array<{ id: string }>>(
        'curriculum_concepts?select=id&workflow_status=eq.published&licence_status=eq.cleared&limit=500',
        {
          method: 'GET',
          useServiceRole: true,
        },
      ).catch(() => emptyList<{ id: string }>()),
      supabaseRestFetch<Array<{ id: string }>>('profiles?select=id', {
        method: 'GET',
        useServiceRole: true,
      }).catch(() => emptyList<{ id: string }>()),
      supabaseRestFetch<Array<{ id: string }>>('exams?select=id&status=eq.published&limit=500', {
        method: 'GET',
        useServiceRole: true,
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
      >('audit_logs?select=*&order=created_at.desc&limit=30', {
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
      supabaseRestFetch<Array<{ id: string }>>('ai_requests?select=id', {
        method: 'GET',
        useServiceRole: true,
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
    ]);

    const persistedAiConfig = aiConfigAuditRes.data?.[0]?.metadata?.aiConfig;
    if (persistedAiConfig && typeof persistedAiConfig.defaultModel === 'string') {
      aiConfig = {
        defaultModel: persistedAiConfig.defaultModel,
        maxTokensPerTurn: Number(persistedAiConfig.maxTokensPerTurn) || aiConfig.maxTokensPerTurn,
        dailyFreeQuota: Number(persistedAiConfig.dailyFreeQuota) || aiConfig.dailyFreeQuota,
        strictGroundingRequired: Boolean(persistedAiConfig.strictGroundingRequired),
      };
    }

    const latestSchoolQueueDecision = new Map<string, string>();
    for (const a of auditsRes.data ?? []) {
      if (a.resource_id && a.action.startsWith('admin.queue.') && !latestSchoolQueueDecision.has(a.resource_id)) {
        latestSchoolQueueDecision.set(a.resource_id, a.action);
      }
    }

    const liveQueue: AdminManagedItem[] = (schoolsRes.data ?? []).map((s) => {
      const lastAction = latestSchoolQueueDecision.get(s.id);
      const isSuspended = !s.verified && lastAction === 'admin.queue.suspend';
      return {
        id: s.id,
        category: 'School Verification',
        title: s.name,
        details: `School code: ${s.code}`,
        status: s.verified ? 'Approved' : 'Pending',
        suspended: isSuspended,
      };
    });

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
    const knowledgeBankUnits =
      Array.isArray(conceptsRes.data) && conceptsRes.data.length > 0
        ? conceptsRes.data.length
        : getAllBundledClass10Records().length;

    logServerEvent('info', 'admin.overview_read', {
      requestId,
      actorUserId: session.userId,
      provider: 'supabase',
    });

    return {
      stats: {
        users: String(profilesRes.data?.length ?? 0),
        schools: String(schoolsRes.data?.length ?? 0),
        curriculumItems: String((docsRes.data?.length ?? 0) + knowledgeBankUnits),
        aiRequests: String(aiReqRes.data?.length ?? 0),
        estimatedAiCostInr: `₹${totalCostInr.toFixed(2)}`,
      },
      telemetrySummary: {
        knowledgeBankUnits,
        examsPublished: examsRes.data?.length ?? 0,
        totalTokensUsed,
        activeAiProvider: aiConfig.defaultModel,
      } satisfies AdminTelemetrySummary,
      queue: liveQueue,
      auditLogs: liveAudits,
      aiConfig: { ...aiConfig },
      billingOverview,
    };
  }

  assertLocalDevDatabaseFallback('Admin');
  seedAdminState();
  const bundledUnits = getAllBundledClass10Records().length;
  logServerEvent('info', 'admin.overview_read', {
    requestId,
    actorUserId: session.userId,
  });

  return {
    stats: {
      users: '12.8K',
      schools: '42',
      curriculumItems: String(bundledUnits),
      aiRequests: '86K',
      estimatedAiCostInr: '₹4,210',
    },
    telemetrySummary: {
      knowledgeBankUnits: bundledUnits,
      examsPublished: 9,
      totalTokensUsed: 0,
      activeAiProvider: aiConfig.defaultModel,
    } satisfies AdminTelemetrySummary,
    queue: [...adminQueue],
    auditLogs: [...adminAuditLogs],
    aiConfig: { ...aiConfig },
    billingOverview: await listBillingOverviewForAdmin(),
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

  const audit: ImmutableAuditRecord = {
    id: `aud-${randomUUID().slice(0, 8)}`,
    actorUserId: session.userId,
    actorEmail: session.email,
    action: 'admin.ai_config.updated',
    resourceId: 'platform-ai-config',
    reason: input.reason,
    createdAt: new Date().toISOString(),
  };

  if (isSupabaseAdminConfigured()) {
    const auditRes = await supabaseRestFetch('audit_logs', {
      method: 'POST',
      useServiceRole: true,
      body: {
        actor_user_id: session.userId,
        action: audit.action,
        resource_type: 'platform_config',
        resource_id: audit.resourceId,
        metadata: { actorEmail: session.email, reason: input.reason, aiConfig },
      },
    });
    if (auditRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to persist AI configuration audit entry.');
    }
  } else {
    assertLocalDevDatabaseFallback('Admin');
    seedAdminState();
    adminAuditLogs.unshift(audit);
  }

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
  const audit: ImmutableAuditRecord = {
    id: `aud-${randomUUID().slice(0, 8)}`,
    actorUserId: session.userId,
    actorEmail: session.email,
    action: `admin.queue.${input.action}`,
    resourceId: itemId,
    reason: input.reason,
    createdAt: new Date().toISOString(),
  };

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
    const auditRes = await supabaseRestFetch('audit_logs', {
      method: 'POST',
      useServiceRole: true,
      body: {
        actor_user_id: session.userId,
        action: audit.action,
        resource_type: 'school',
        resource_id: itemId,
        metadata: { actorEmail: session.email, reason: input.reason },
      },
    });
    if (auditRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to record admin decision in audit logs.');
    }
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
  } else if (input.action === 'suspend') {
    item.status = 'Pending';
    item.suspended = true;
  } else {
    item.status = 'Approved';
    item.suspended = false;
  }

  adminAuditLogs.unshift(audit);

  logServerEvent('info', audit.action, {
    requestId,
    actorUserId: session.userId,
    resourceId: itemId,
    reason: input.reason,
  });

  return { item, audit };
}

export function resetLocalAdminState(): void {
  adminQueue.length = 0;
  adminAuditLogs.length = 0;
  aiConfig = {
    defaultModel: 'gemini-3.8-flash',
    maxTokensPerTurn: 700,
    dailyFreeQuota: 30,
    strictGroundingRequired: true,
  };
}
