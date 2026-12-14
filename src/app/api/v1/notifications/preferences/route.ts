import { notificationPreferencesSchema } from '@/lib/validation/schemas';
import { requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { updateNotificationPreferences } from '@/modules/notifications/notification-service';

export const PATCH = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const body = await parseJsonBody(request, notificationPreferencesSchema);
  const preferences = await updateNotificationPreferences(session, body, requestId);
  return jsonSuccess({ preferences }, { status: 200, requestId });
});
