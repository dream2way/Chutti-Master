import { z } from 'zod';
import { requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';
import { deleteStudentMedia, listStudentMedia } from '@/lib/storage/media';
import {
  listStudentConversationHistory,
  purgeStudentConversationHistory,
} from '@/modules/ai-teacher/service';
import { getUserBillingSummary } from '@/modules/billing/billing-service';
import { getUserNotifications } from '@/modules/notifications/notification-service';
import { getStudentProfileForViewer } from '@/modules/users/profile-service';

const accountDeleteSchema = z.object({
  confirmed: z.literal(true, {
    error: 'Explicit confirmation is required to delete account learning history.',
  }),
  reason: z.string().trim().max(240).optional(),
});

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const requestedStudentId = request.nextUrl.searchParams.get('studentId')?.trim();
  const targetUserId = requestedStudentId || session.userId;

  const profileData = await getStudentProfileForViewer(targetUserId, session, requestId);
  const conversations = await listStudentConversationHistory(targetUserId);
  const media = await listStudentMedia(targetUserId);
  const notifications =
    targetUserId === session.userId ? await getUserNotifications(session) : undefined;
  const billing = targetUserId === session.userId ? await getUserBillingSummary(session) : undefined;

  logServerEvent('info', 'account.data_exported', {
    requestId,
    actorUserId: session.userId,
    targetUserId,
  });

  return jsonSuccess(
    {
      exportedAt: new Date().toISOString(),
      targetUserId,
      profile: profileData.profile,
      profileHistory: profileData.history,
      conversationTurnsCount: conversations.length,
      conversations,
      uploadedMediaMetadata: media,
      notifications,
      billing,
    },
    { status: 200, requestId },
  );
});

export const DELETE = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const body = await parseJsonBody(request, accountDeleteSchema);

  const purgedChats = await purgeStudentConversationHistory(session.userId, requestId);
  const mediaList = await listStudentMedia(session.userId);
  let deletedMediaCount = 0;
  for (const media of mediaList) {
    await deleteStudentMedia(media.id, session.userId, requestId);
    deletedMediaCount += 1;
  }

  logServerEvent('info', 'account.learning_data_deleted', {
    requestId,
    actorUserId: session.userId,
    deletedChats: purgedChats.deletedCount,
    deletedMediaCount,
    reason: body.reason ?? 'user_requested',
  });

  return jsonSuccess(
    {
      deleted: true,
      deletedChatTurns: purgedChats.deletedCount,
      deletedMediaCount,
    },
    { status: 200, requestId },
  );
});
