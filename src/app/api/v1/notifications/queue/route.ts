import { isSupabaseAdminConfigured } from '@/config/env';
import { requireRequestSession } from '@/lib/auth/session';
import { supabaseRestFetch } from '@/lib/database/supabase';
import { ForbiddenError, jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { hasPermission } from '@/lib/security/rbac';
import { notificationTemplateDispatchSchema } from '@/lib/validation/schemas';
import {
  enqueueTemplatedNotification,
  processNotificationQueue,
} from '@/modules/notifications/notification-service';

async function assertTargetUserWithinSenderTenant(
  senderUserId: string,
  senderRoles: string[],
  targetUserId: string,
): Promise<void> {
  if (senderRoles.includes('super_admin') || senderUserId === targetUserId) {
    return;
  }
  if (!isSupabaseAdminConfigured()) {
    return;
  }
  const senderSchoolRes = await supabaseRestFetch<Array<{ school_id: string }>>(
    `school_members?select=school_id&user_id=eq.${encodeURIComponent(senderUserId)}&active=eq.true&limit=1`,
    { method: 'GET', useServiceRole: true },
  );
  const senderSchoolId = senderSchoolRes.data?.[0]?.school_id;
  if (!senderSchoolId) {
    throw new ForbiddenError('Your account is not linked to an active school tenant.');
  }

  const [targetMemberRes, targetEnrollRes] = await Promise.all([
    supabaseRestFetch<Array<{ id: string }>>(
      `school_members?select=id&school_id=eq.${encodeURIComponent(senderSchoolId)}&user_id=eq.${encodeURIComponent(targetUserId)}&limit=1`,
      { method: 'GET', useServiceRole: true },
    ),
    supabaseRestFetch<Array<{ id: string }>>(
      `student_enrollments?select=id&school_id=eq.${encodeURIComponent(senderSchoolId)}&student_user_id=eq.${encodeURIComponent(targetUserId)}&limit=1`,
      { method: 'GET', useServiceRole: true },
    ),
  ]);
  const inSchool =
    (targetMemberRes.data?.length ?? 0) > 0 || (targetEnrollRes.data?.length ?? 0) > 0;
  if (!inSchool) {
    throw new ForbiddenError('Cannot dispatch notifications to users outside your school tenant.');
  }
}

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const canDispatch =
    hasPermission(session.roles, 'admin:manage_platform') ||
    hasPermission(session.roles, 'school:manage_members') ||
    hasPermission(session.roles, 'teacher:manage_assignments');

  if (!canDispatch) {
    throw new ForbiddenError('Only authorized educators, school leaders, or admins can queue templated alerts.');
  }

  const flushOnly = request.nextUrl.searchParams.get('flush') === 'true';
  if (flushOnly) {
    if (!hasPermission(session.roles, 'admin:manage_platform')) {
      throw new ForbiddenError('Only Super Admin can flush the global notification queue.');
    }
    const processed = await processNotificationQueue(requestId);
    return jsonSuccess(processed, { status: 200, requestId });
  }

  const body = await parseJsonBody(request, notificationTemplateDispatchSchema);
  await assertTargetUserWithinSenderTenant(session.userId, session.roles, body.targetUserId);
  const job = enqueueTemplatedNotification(body, requestId);
  const processed = await processNotificationQueue(requestId);
  return jsonSuccess({ job, processed }, { status: 201, requestId });
});
