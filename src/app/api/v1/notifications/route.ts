import { requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import {
  getUserNotifications,
  markAllUserNotificationsRead,
} from '@/modules/notifications/notification-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const data = await getUserNotifications(session);
  return jsonSuccess(data, { status: 200, requestId });
});

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const items = await markAllUserNotificationsRead(session);
  return jsonSuccess({ items }, { status: 200, requestId });
});
