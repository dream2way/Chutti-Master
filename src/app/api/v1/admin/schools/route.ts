import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { adminSchoolCreateSchema } from '@/lib/validation/schemas';
import { createAdminSchool } from '@/modules/admin/admin-service';

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'admin:manage_platform');
  assertPermission(session, 'admin:read_audit_logs');
  const body = await parseJsonBody(request, adminSchoolCreateSchema);
  const result = await createAdminSchool(session, body, requestId);
  return jsonSuccess(result, { status: 201, requestId });
});
