import { randomUUID } from 'crypto';
import type { SessionPayload } from '@/lib/auth/session';
import { isSupabaseAdminConfigured } from '@/config/env';
import {
  assertLocalDevDatabaseFallback,
  supabaseRestFetch,
} from '@/lib/database/supabase';
import { ForbiddenError, NotFoundError } from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';
import { INITIAL_NOTIFICATIONS } from '@/modules/users/student';

export interface NotificationRecord {
  id: string;
  userId: string;
  channel: 'in_app' | 'email' | 'whatsapp' | 'push';
  title: string;
  detail: string;
  timeLabel: string;
  unread: boolean;
  href?: string;
  deliveryStatus: 'queued' | 'sent' | 'blocked_no_consent';
}

export interface NotificationPrefs {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  whatsappConsented: boolean;
  pushEnabled: boolean;
}

export type NotificationTemplateCode =
  | 'exam_reminder'
  | 'homework_reminder'
  | 'parent_weekly_alert'
  | 'principal_alert';

export interface QueuedNotificationJob {
  id: string;
  targetUserId: string;
  templateCode: NotificationTemplateCode;
  channel: 'in_app' | 'email' | 'whatsapp' | 'push';
  title: string;
  detail: string;
  attempts: number;
  status: 'queued' | 'dispatched' | 'blocked_no_consent';
  createdAt: string;
}

export const NOTIFICATION_TEMPLATES: Record<
  NotificationTemplateCode,
  {
    titleTemplate: string;
    detailTemplate: string;
    defaultHref: string;
  }
> = {
  exam_reminder: {
    titleTemplate: 'Upcoming {{subject}} exam reminder',
    detailTemplate: 'Your {{subject}} assessment is scheduled for {{when}}. Review key hints first.',
    defaultHref: '/student/exams',
  },
  homework_reminder: {
    titleTemplate: 'Homework practice: {{title}}',
    detailTemplate: 'Please complete "{{title}}" before {{dueDate}}.',
    defaultHref: '/student/learning',
  },
  parent_weekly_alert: {
    titleTemplate: 'Weekly progress update for {{studentName}}',
    detailTemplate: '{{studentName}} completed {{summary}} this week.',
    defaultHref: '/parent',
  },
  principal_alert: {
    titleTemplate: 'Principal action needed: {{topic}}',
    detailTemplate: '{{detail}}',
    defaultHref: '/principal',
  },
};

const userNotifications = new Map<string, NotificationRecord[]>();
const userNotificationPrefs = new Map<string, NotificationPrefs>();
const notificationQueue: QueuedNotificationJob[] = [];

function ensureSeeded(userId: string): NotificationRecord[] {
  const existing = userNotifications.get(userId);
  if (existing) return existing;

  const seeded: NotificationRecord[] = INITIAL_NOTIFICATIONS.map((n) => ({
    id: `${n.id}-${userId.slice(-4)}`,
    userId,
    channel: 'in_app',
    title: n.title,
    detail: n.detail,
    timeLabel: n.timeLabel,
    unread: n.unread,
    href: n.href,
    deliveryStatus: 'sent',
  }));
  userNotifications.set(userId, seeded);
  return seeded;
}

export async function getUserNotifications(session: SessionPayload) {
  if (isSupabaseAdminConfigured()) {
    const [itemsRes, prefsRes] = await Promise.all([
      supabaseRestFetch<
        Array<{
          id: string;
          user_id: string;
          channel: NotificationRecord['channel'];
          title: string;
          body: string;
          href?: string | null;
          read_at?: string | null;
          delivery_status: string;
          created_at: string;
        }>
      >(
        `notifications?select=*&user_id=eq.${encodeURIComponent(session.userId)}&order=created_at.desc&limit=25`,
        { method: 'GET', useServiceRole: true },
      ),
      supabaseRestFetch<
        Array<{
          in_app_enabled: boolean;
          email_enabled: boolean;
          whatsapp_consented: boolean;
          push_enabled: boolean;
        }>
      >(
        `notification_preferences?select=*&user_id=eq.${encodeURIComponent(session.userId)}`,
        { method: 'GET', useServiceRole: true },
      ),
    ]);

    const prefRow = prefsRes.data?.[0];
    return {
      items: (itemsRes.data ?? []).map((row) => ({
        id: row.id,
        userId: row.user_id,
        channel: row.channel,
        title: row.title,
        detail: row.body,
        timeLabel: row.created_at.slice(0, 10),
        unread: !row.read_at,
        href: row.href ?? undefined,
        deliveryStatus: (row.delivery_status === 'sent'
          ? 'sent'
          : row.delivery_status === 'cancelled' || row.delivery_status === 'failed'
            ? 'blocked_no_consent'
            : 'queued') as NotificationRecord['deliveryStatus'],
      })),
      preferences: prefRow
        ? {
            inAppEnabled: prefRow.in_app_enabled,
            emailEnabled: prefRow.email_enabled,
            whatsappConsented: prefRow.whatsapp_consented,
            pushEnabled: prefRow.push_enabled,
          }
        : {
            inAppEnabled: true,
            emailEnabled: true,
            whatsappConsented: false,
            pushEnabled: false,
          },
    };
  }

  assertLocalDevDatabaseFallback('Notifications');
  const items = ensureSeeded(session.userId);
  const preferences = userNotificationPrefs.get(session.userId) ?? {
    inAppEnabled: true,
    emailEnabled: true,
    whatsappConsented: false,
    pushEnabled: false,
  };
  return { items, preferences };
}

export async function updateNotificationPreferences(
  session: SessionPayload,
  prefs: NotificationPrefs,
  requestId: string,
): Promise<NotificationPrefs> {
  if (isSupabaseAdminConfigured()) {
    await supabaseRestFetch('notification_preferences', {
      method: 'POST',
      useServiceRole: true,
      prefer: 'resolution=merge-duplicates',
      body: {
        user_id: session.userId,
        in_app_enabled: prefs.inAppEnabled,
        email_enabled: prefs.emailEnabled,
        whatsapp_consented: prefs.whatsappConsented,
        push_enabled: prefs.pushEnabled,
        updated_at: new Date().toISOString(),
      },
    });
  } else {
    assertLocalDevDatabaseFallback('Notifications');
    userNotificationPrefs.set(session.userId, prefs);
  }

  logServerEvent('info', 'notifications.preferences_updated', {
    requestId,
    userId: session.userId,
    whatsappConsented: prefs.whatsappConsented,
  });
  return prefs;
}

export async function markAllUserNotificationsRead(
  session: SessionPayload,
): Promise<NotificationRecord[]> {
  if (isSupabaseAdminConfigured()) {
    await supabaseRestFetch(
      `notifications?user_id=eq.${encodeURIComponent(session.userId)}&read_at=is.null`,
      {
        method: 'PATCH',
        useServiceRole: true,
        body: { read_at: new Date().toISOString() },
      },
    );
    const data = await getUserNotifications(session);
    return data.items;
  }

  assertLocalDevDatabaseFallback('Notifications');
  const list = ensureSeeded(session.userId);
  for (const item of list) {
    item.unread = false;
  }
  return list;
}

export async function markNotificationRead(
  session: SessionPayload,
  notificationId: string,
): Promise<NotificationRecord> {
  if (isSupabaseAdminConfigured()) {
    const patchRes = await supabaseRestFetch<
      Array<{
        id: string;
        user_id: string;
        channel: 'in_app' | 'email' | 'whatsapp' | 'push';
        title: string;
        body: string;
        href?: string | null;
        delivery_status: string;
        created_at: string;
      }>
    >(
      `notifications?id=eq.${encodeURIComponent(notificationId)}&user_id=eq.${encodeURIComponent(session.userId)}`,
      {
        method: 'PATCH',
        useServiceRole: true,
        prefer: 'return=representation',
        body: { read_at: new Date().toISOString() },
      },
    );
    const row = patchRes.data?.[0];
    if (!row) {
      throw new NotFoundError('Notification not found.');
    }
    return {
      id: row.id,
      userId: row.user_id,
      channel: row.channel,
      title: row.title,
      detail: row.body,
      timeLabel: row.created_at.slice(0, 10),
      unread: false,
      href: row.href ?? undefined,
      deliveryStatus: row.delivery_status === 'sent' ? 'sent' : 'blocked_no_consent',
    };
  }

  assertLocalDevDatabaseFallback('Notifications');
  const list = ensureSeeded(session.userId);
  const target = list.find((n) => n.id === notificationId);
  if (!target) throw new NotFoundError('Notification not found.');
  if (target.userId !== session.userId) throw new ForbiddenError('Access denied.');
  target.unread = false;
  return target;
}

/**
 * Enforces explicit consent before dispatching channel messages (especially WhatsApp).
 */
export async function dispatchConsentCheckedNotification(
  targetUserId: string,
  input: {
    channel: 'in_app' | 'email' | 'whatsapp' | 'push';
    title: string;
    detail: string;
    href?: string;
  },
  requestId: string,
): Promise<NotificationRecord> {
  let prefs: NotificationPrefs = {
    inAppEnabled: true,
    emailEnabled: true,
    whatsappConsented: false,
    pushEnabled: false,
  };

  if (isSupabaseAdminConfigured()) {
    const prefsRes = await supabaseRestFetch<
      Array<{
        in_app_enabled: boolean;
        email_enabled: boolean;
        whatsapp_consented: boolean;
        push_enabled: boolean;
      }>
    >(
      `notification_preferences?select=*&user_id=eq.${encodeURIComponent(targetUserId)}`,
      { method: 'GET', useServiceRole: true },
    );
    const row = prefsRes.data?.[0];
    if (row) {
      prefs = {
        inAppEnabled: row.in_app_enabled,
        emailEnabled: row.email_enabled,
        whatsappConsented: row.whatsapp_consented,
        pushEnabled: row.push_enabled,
      };
    }
  } else {
    assertLocalDevDatabaseFallback('Notifications');
    prefs = userNotificationPrefs.get(targetUserId) ?? prefs;
  }

  let deliveryStatus: NotificationRecord['deliveryStatus'] = 'sent';
  if (input.channel === 'in_app' && !prefs.inAppEnabled) {
    deliveryStatus = 'blocked_no_consent';
  } else if (input.channel === 'whatsapp' && !prefs.whatsappConsented) {
    deliveryStatus = 'blocked_no_consent';
  } else if (input.channel === 'email' && !prefs.emailEnabled) {
    deliveryStatus = 'blocked_no_consent';
  } else if (input.channel === 'push' && !prefs.pushEnabled) {
    deliveryStatus = 'blocked_no_consent';
  }

  const record: NotificationRecord = {
    id: `notif-${randomUUID().slice(0, 8)}`,
    userId: targetUserId,
    channel: input.channel,
    title: input.title,
    detail: input.detail,
    timeLabel: 'Just now',
    unread: deliveryStatus === 'sent',
    href: input.href,
    deliveryStatus,
  };

  if (isSupabaseAdminConfigured()) {
    await supabaseRestFetch('notifications', {
      method: 'POST',
      useServiceRole: true,
      body: {
        user_id: targetUserId,
        channel: input.channel,
        title: input.title,
        body: input.detail,
        href: input.href ?? null,
        delivery_status: deliveryStatus === 'sent' ? 'sent' : 'cancelled',
      },
    });
  } else {
    const list = ensureSeeded(targetUserId);
    list.unshift(record);
  }

  logServerEvent('info', 'notifications.dispatched', {
    requestId,
    targetUserId,
    channel: input.channel,
    deliveryStatus,
  });

  return record;
}

function renderTemplate(template: string, variables: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => variables[key] ?? key);
}

export function enqueueTemplatedNotification(
  input: {
    templateCode: NotificationTemplateCode;
    channel: 'in_app' | 'email' | 'whatsapp' | 'push';
    targetUserId: string;
    variables: Record<string, string>;
  },
  requestId: string,
): QueuedNotificationJob {
  const tpl = NOTIFICATION_TEMPLATES[input.templateCode];
  const job: QueuedNotificationJob = {
    id: `njob-${randomUUID().slice(0, 8)}`,
    targetUserId: input.targetUserId,
    templateCode: input.templateCode,
    channel: input.channel,
    title: renderTemplate(tpl.titleTemplate, input.variables),
    detail: renderTemplate(tpl.detailTemplate, input.variables),
    attempts: 0,
    status: 'queued',
    createdAt: new Date().toISOString(),
  };
  notificationQueue.push(job);
  logServerEvent('info', 'notifications.job_queued', {
    requestId,
    jobId: job.id,
    templateCode: input.templateCode,
    channel: input.channel,
  });
  return job;
}

export async function processNotificationQueue(requestId: string): Promise<{
  processedCount: number;
  sentCount: number;
  blockedCount: number;
  jobs: QueuedNotificationJob[];
}> {
  let sentCount = 0;
  let blockedCount = 0;
  let processedCount = 0;

  for (const job of notificationQueue) {
    if (job.status !== 'queued') continue;
    processedCount += 1;
    job.attempts += 1;

    const record = await dispatchConsentCheckedNotification(
      job.targetUserId,
      {
        channel: job.channel,
        title: job.title,
        detail: job.detail,
        href: NOTIFICATION_TEMPLATES[job.templateCode].defaultHref,
      },
      requestId,
    );

    if (record.deliveryStatus === 'sent') {
      job.status = 'dispatched';
      sentCount += 1;
    } else {
      job.status = 'blocked_no_consent';
      blockedCount += 1;
    }
  }

  return {
    processedCount,
    sentCount,
    blockedCount,
    jobs: [...notificationQueue],
  };
}

export function resetLocalNotificationState(): void {
  userNotifications.clear();
  userNotificationPrefs.clear();
  notificationQueue.length = 0;
}
