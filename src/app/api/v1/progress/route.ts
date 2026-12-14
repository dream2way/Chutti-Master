import { z } from 'zod';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import {
  getStudentProgressSnapshot,
  toggleLessonCompletion,
} from '@/modules/learning/progress-service';

const toggleChapterSchema = z.object({
  chapterId: z.string().trim().min(1).max(80),
  completed: z.boolean(),
});

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:read_own');
  const snapshot = await getStudentProgressSnapshot(session.userId, session, requestId);
  return jsonSuccess(snapshot, { status: 200, requestId });
});

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:read_own');
  const body = await parseJsonBody(request, toggleChapterSchema);
  const snapshot = await toggleLessonCompletion(session, body, requestId);
  return jsonSuccess(snapshot, { status: 200, requestId });
});
