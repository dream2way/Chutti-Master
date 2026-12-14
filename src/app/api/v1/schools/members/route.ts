import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { schoolMemberActionSchema } from '@/lib/validation/schemas';
import {
  getSchoolDashboard,
  manageSchoolMember,
} from '@/modules/schools/school-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'school:manage_members');
  const dash = await getSchoolDashboard(session, requestId);
  return jsonSuccess({ members: dash.members }, { status: 200, requestId });
});

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'school:manage_members');
  const body = await parseJsonBody(request, schoolMemberActionSchema);
  const member = await manageSchoolMember(session, body, requestId);
  return jsonSuccess({ member }, { status: 200, requestId });
});
