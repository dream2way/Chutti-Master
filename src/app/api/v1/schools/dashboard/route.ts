import { assertPortalAccess, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { getSchoolDashboard } from '@/modules/schools/school-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPortalAccess(session, 'principal');
  const dashboard = await getSchoolDashboard(session, requestId);
  return jsonSuccess(dashboard, { status: 200, requestId });
});
