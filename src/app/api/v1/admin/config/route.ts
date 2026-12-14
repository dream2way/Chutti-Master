import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { adminAiConfigSchema } from '@/lib/validation/schemas';
import { updatePlatformAiConfig } from '@/modules/admin/admin-service';

export const PATCH = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'admin:manage_platform');
  assertPermission(session, 'admin:read_audit_logs');
  const body = await parseJsonBody(request, adminAiConfigSchema);

  const result = await updatePlatformAiConfig(session, body, requestId);
  return jsonSuccess(result, { status: 200, requestId });
});
