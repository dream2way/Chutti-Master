import { z } from 'zod';
import { requireRequestSession } from '@/lib/auth/session';
import { BadRequestError, jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';
import { deleteStudentMedia, listStudentMedia } from '@/lib/storage/media';
import {
  listStudentConversationHistory,
  purgeStudentConversationHistory,
} from '@/modules/ai-teacher/service';
import { getUserBillingSummary } from '@/modules/billing/billing-service';
import { getUserNotifications } from '@/modules/notifications/notification-service';
import { getStudentProfileForViewer } from '@/modules/users/profile-service';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const accountDeleteSchema = z.object({
  confirmed: z.literal(true, {
    error: 'Explicit confirmation is required to delete account learning history.',
  }),
  reason: z.string().trim().max(240).optional(),
});

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const requestedStudentId = request.nextUrl.searchParams.get('studentId')?.trim();
  if (requestedStudentId && !UUID_REGEX.test(requestedStudentId)) {
    throw new BadRequestError('Invalid studentId format.');
  }
  const targetUserId = requestedStudentId || session.userId;

  const isStudentTarget =
    Boolean(requestedStudentId) ||
    session.roles.includes('student') ||
    session.roles.includes('super_admin');
  const profileData = isStudentTarget
    ? await getStudentProfileForViewer(targetUserId, session, requestId)
    : null;
  const conversations = await listStudentConversationHistory(targetUserId);
  const media = await listStudentMedia(targetUserId, { limit: 200 });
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
      profile: profileData?.profile,
      profileHistory: profileData?.history ?? [],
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
  let deletedMediaCount = 0;
  for (let pass = 0; pass < 20; pass += 1) {
    const mediaList = await listStudentMedia(session.userId, { limit: 200 });
    if (mediaList.length === 0) break;
    let deletedThisPass = 0;
    for (const media of mediaList) {
      await deleteStudentMedia(media.id, session.userId, requestId);
      deletedMediaCount += 1;
      deletedThisPass += 1;
    }
    if (deletedThisPass === 0) break;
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
