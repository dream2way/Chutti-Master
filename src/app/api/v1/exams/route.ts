import { requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { listExamsForViewer } from '@/modules/assessments/exam-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const exams = await listExamsForViewer(session, requestId);
  return jsonSuccess({ exams }, { status: 200, requestId });
});
