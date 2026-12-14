import { requireRequestSession } from '@/lib/auth/session';
import { ForbiddenError, jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { hasPermission } from '@/lib/security/rbac';
import { notificationTemplateDispatchSchema } from '@/lib/validation/schemas';
import {
  enqueueTemplatedNotification,
  processNotificationQueue,
} from '@/modules/notifications/notification-service';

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
    const processed = await processNotificationQueue(requestId);
    return jsonSuccess(processed, { status: 200, requestId });
  }

  const body = await parseJsonBody(request, notificationTemplateDispatchSchema);
  const job = enqueueTemplatedNotification(body, requestId);
  const processed = await processNotificationQueue(requestId);
  return jsonSuccess({ job, processed }, { status: 201, requestId });
});
