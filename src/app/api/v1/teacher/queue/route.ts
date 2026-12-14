import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { getTeacherWorkspaceQueue } from '@/modules/assessments/exam-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'teacher:read_assigned_classes');
  const queue = await getTeacherWorkspaceQueue(session);
  return jsonSuccess(queue, { status: 200, requestId });
});
