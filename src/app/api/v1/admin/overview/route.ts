import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { getAdminOverview } from '@/modules/admin/admin-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'admin:manage_platform');
  assertPermission(session, 'admin:read_audit_logs');
  const overview = await getAdminOverview(session, requestId);
  return jsonSuccess(overview, { status: 200, requestId });
});
