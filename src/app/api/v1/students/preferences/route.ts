import { studentPreferencesSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { updateStudentPreferences } from '@/modules/users/profile-service';

export const PATCH = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:read_own');
  const body = await parseJsonBody(request, studentPreferencesSchema);
  const updated = await updateStudentPreferences(session.userId, body, session, requestId);
  return jsonSuccess({ preferences: updated }, { status: 200, requestId });
});
