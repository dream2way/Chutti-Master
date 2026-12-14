import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { BadRequestError, jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { getParentChildReport } from '@/modules/reports/reports-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'parent:read_linked_children');

  const studentId = request.nextUrl.searchParams.get('studentId')?.trim();
  const periodParam = request.nextUrl.searchParams.get('period')?.trim() || 'weekly';
  if (!studentId) {
    throw new BadRequestError('studentId query parameter is required.');
  }
  const period = periodParam === 'monthly' ? 'monthly' : 'weekly';
  const report = await getParentChildReport(session, studentId, period, requestId);
  return jsonSuccess({ report }, { status: 200, requestId });
});
