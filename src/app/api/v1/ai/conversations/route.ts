import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import {
  DEFAULT_CHAT_RETENTION_DAYS,
  listStudentConversationHistory,
  purgeStudentConversationHistory,
} from '@/modules/ai-teacher/service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:use_ai_teacher');
  const turns = await listStudentConversationHistory(session.userId);
  return jsonSuccess(
    { turns, retentionDays: DEFAULT_CHAT_RETENTION_DAYS },
    { status: 200, requestId },
  );
});

export const DELETE = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:use_ai_teacher');
  const result = await purgeStudentConversationHistory(session.userId, requestId);
  return jsonSuccess(result, { status: 200, requestId });
});
