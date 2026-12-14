import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { getSchoolDetailedReports } from '@/modules/schools/school-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'school:read_reports');
  const reports = await getSchoolDetailedReports(session, requestId);
  return jsonSuccess(reports, { status: 200, requestId });
});
