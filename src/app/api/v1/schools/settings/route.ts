import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { schoolSettingsSchema } from '@/lib/validation/schemas';
import { updateSchoolSettings } from '@/modules/schools/school-service';

export const PATCH = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'school:manage_members');
  const body = await parseJsonBody(request, schoolSettingsSchema);
  const settings = await updateSchoolSettings(session, body, requestId);
  return jsonSuccess({ settings }, { status: 200, requestId });
});
