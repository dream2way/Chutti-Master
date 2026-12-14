import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { generateSmartStudyPlan } from '@/modules/reports/reports-service';

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:read_own');
  const result = await generateSmartStudyPlan(session, requestId);
  return jsonSuccess(result, { status: 201, requestId });
});
