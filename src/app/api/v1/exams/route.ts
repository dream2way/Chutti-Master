import { requireRequestSession } from '@/lib/auth/session';
import { ForbiddenError, jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { listExamsForViewer } from '@/modules/assessments/exam-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  if (
    !session.roles.includes('student') &&
    !session.roles.includes('teacher') &&
    !session.roles.includes('super_admin')
  ) {
    throw new ForbiddenError('Only students, teachers, and admins can access exams.');
  }
  const exams = await listExamsForViewer(session, requestId);
  return jsonSuccess({ exams }, { status: 200, requestId });
});
