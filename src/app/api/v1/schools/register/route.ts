import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { schoolRegistrationSchema } from '@/lib/validation/schemas';
import { registerSchoolTenant } from '@/modules/schools/school-service';

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'school:manage_members');
  const body = await parseJsonBody(request, schoolRegistrationSchema);
  const school = await registerSchoolTenant(session, body, requestId);
  return jsonSuccess({ school }, { status: 201, requestId });
});
