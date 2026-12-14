import { profileChangeRequestSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { submitProfileChangeRequest } from '@/modules/users/profile-service';

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:read_own');
  const body = await parseJsonBody(request, profileChangeRequestSchema);
  const created = await submitProfileChangeRequest(session, body, requestId);
  return jsonSuccess({ request: created }, { status: 201, requestId });
});
